"""The Related Work draft of a ``/research`` report: plain prose from the model, LaTeX and keys from here.

The model only ever sees papers whose BibTeX entry could be built from a registry record, and it cites
them by number. Turning numbers into ``\\cite{key}`` and escaping everything else happens in code, so a
draft cannot carry a made-up key or a LaTeX command. The client proposes the result as pending edits.
"""

from __future__ import annotations

import asyncio
import re
import time
import uuid
from collections.abc import Callable
from typing import Any

from langchain_core.messages import HumanMessage, SystemMessage

from src.config import get_settings, normalize_llm_provider
from src.models.research_schemas import IntegrityFlag, ResearchDraftRequest, ResearchDraftResponse
from src.services.citations.lookup import LookupResult, find_duplicate, lookup_reference, make_cite_key, to_bibtex
from src.services.document_import.latex_escape import escape_latex
from src.services.guardrails.integrity import check_integrity, has_blocking_flags
from src.services.guardrails.prompt_injection import looks_like_system_prompt_leak, wrap_untrusted_user_text
from src.services.llm_policy import resolve_llm_temperature
from src.services.parser.latex import parse_bib_records
from src.services.prompts import get_prompt, render_user_prompt
from src.services.quota_policy import enforce_llm_quota_for_paper
from src.services.rate_window import RateLimitedError, SlidingWindow
from src.services.research.ask import (
    StoppedError,
    Written,
    chat_llm,
    numbered_sources,
    until_stopped,
    works_by_id,
    write_from_sources,
)
from src.services.research.manuscript import extract_manuscript
from src.services.research.service import BibIndex
from src.services.sessions import session_store
from src.services.usage_tracking import record_ai_usage

SECTION = "Related Work"
TIME_LIMIT_SEC = 150.0
# Lookups run one at a time: Crossref answers 429 to parallel calls from anonymous callers.
LOOKUP_BUDGET_SEC = 45.0
LOOKUP_RETRY_SEC = 1.0
DRAFT_LIMIT = SlidingWindow(limit=10, window_sec=3600.0)

_REPORT_NUMBER_RE = re.compile(r"\[(\d{1,2})\]")
_MARKERS_RE = re.compile(r"\s{0,3}\[\d{1,3}\](?:\s{0,2}\[\d{1,3}\]){0,14}")
_NUMBER_RE = re.compile(r"\d{1,3}")
_QUOTED_RE = re.compile(r'"([^"]{1,300})"')
# In the classic font encoding (no T1 fonts) these print as other characters.
_SPELLED_OUT = str.maketrans({"<": r"\textless{}", ">": r"\textgreater{}", "|": r"\textbar{}"})
_HEADING_RE = re.compile(r"^#{1,6}\s{1,5}[^\n]{0,300}$")


def reset_draft_limits() -> None:
    DRAFT_LIMIT.reset()


class DraftError(Exception):
    """No draft; ``code`` is what the client turns into text."""

    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


def _prose(text: str) -> str:
    return escape_latex(text).translate(_SPELLED_OUT)


def to_latex(text: str, keys: dict[int, str], command: str = "cite") -> str:
    """Prose with ``[n]`` markers as LaTeX paragraphs: numbers become keys, the rest is escaped."""

    def paragraph(lines: list[str]) -> str:
        plain = " ".join(" ".join(lines).replace("**", "").split())
        plain = _QUOTED_RE.sub(r"``\1''", plain)
        out: list[str] = []
        end = 0
        for match in _MARKERS_RE.finditer(plain):
            cited = dict.fromkeys(keys[n] for n in map(int, _NUMBER_RE.findall(match.group(0))) if n in keys)
            if not cited:
                continue  # an interval such as [0]: it stays as text
            before = plain[end : match.start()]
            tie = "~" if before and not before.endswith("(") else ""
            out += [_prose(before), tie, f"\\{command}{{{','.join(cited)}}}"]
            end = match.end()
        return "".join([*out, _prose(plain[end:])])

    blocks: list[list[str]] = [[]]
    for line in text.splitlines():
        if not line.strip():
            blocks.append([])
        elif not _HEADING_RE.match(line.strip()):
            blocks[-1].append(line)
    return "\n\n".join(paragraph(block) for block in blocks if block)


async def _registry_records(works: list[dict[str, Any]]) -> list[LookupResult]:
    contact = (get_settings().openalex_mailto or "").strip()
    deadline = time.monotonic() + LOOKUP_BUDGET_SEC
    records: list[LookupResult] = []
    for work in works:
        record = LookupResult(False, reason="unavailable")
        for attempt in range(2):
            if time.monotonic() >= deadline:
                break
            if attempt:
                await asyncio.sleep(LOOKUP_RETRY_SEC)
            record = await lookup_reference(work["doi"] or work["arxiv_id"], mailto=contact)
            if record.reason != "unavailable":
                break
        records.append(record)
    return records


async def _citable(
    works: list[dict[str, Any]], records: list[dict[str, Any]]
) -> tuple[list[tuple[dict[str, Any], str]], dict[str, str], list[str]]:
    """The works with a cite key, the new BibTeX entry of each new key, and the titles left out."""
    index = BibIndex.build(records)
    known = {work["id"]: key for work in works if (key := index.match(work))}
    missing = [work for work in works if work["id"] not in known]
    found = dict(zip((w["id"] for w in missing), await _registry_records(missing), strict=True))
    taken = {record["key"] for record in records}
    citable: list[tuple[dict[str, Any], str]] = []
    entries: dict[str, str] = {}
    skipped: list[str] = []
    for work in works:
        key = known.get(work["id"], "")
        if not key:
            record = found[work["id"]]
            if not record.found:
                skipped.append(work["title"])
                continue
            key = find_duplicate(record, records)
            if not key:
                key = make_cite_key(record, taken)
                taken.add(key)
                entries[key] = to_bibtex(record, key)
        citable.append((work, key))
    return citable, entries, skipped


def _messages(request: ResearchDraftRequest, works: list[dict[str, Any]]) -> list:
    manuscript = extract_manuscript(request.latex_content)
    asked_for = {source.id: source.n for source in request.sources}
    renumbered = {asked_for[work["id"]]: n for n, work in enumerate(works, start=1)}

    def number(match: re.Match[str]) -> str:
        n = renumbered.get(int(match.group(1)))
        return f"[{n}]" if n else ""

    user = render_user_prompt(
        "research_draft",
        title=manuscript.title or "(none)",
        abstract=manuscript.abstract[:1500] or "(none)",
        topic=wrap_untrusted_user_text(request.topic, label="topic"),
        report=wrap_untrusted_user_text(_REPORT_NUMBER_RE.sub(number, request.report) or "(none)", label="report"),
        sources=numbered_sources(works),
    )
    return [SystemMessage(content=get_prompt("research_draft", "system")), HumanMessage(content=user)]


def _new_numbers(draft: str, works: list[dict[str, Any]], strictness: str) -> list[dict]:
    """Integrity Monitor flags for figures that no abstract contains; the message is the figures alone."""
    read = "\n".join(f"{w['title']} {w['year'] or ''} {w['abstract']}" for w in works)
    flags = check_integrity(read, _MARKERS_RE.sub("", draft), strictness=strictness, scope="selection")
    return [flag | {"message": flag["message"].partition(": ")[2]} for flag in flags if flag["code"] == "numeric_drift"]


async def write_draft(
    request: ResearchDraftRequest, *, user_id: uuid.UUID | None, cancelled: Callable[[], bool] = lambda: False
) -> ResearchDraftResponse:
    """Raises ``DraftError``, ``QuotaExceededError``, ``ResearchUnavailableError`` or ``StoppedError``."""
    enforce_llm_quota_for_paper(request.session_id, user_id=user_id)
    try:
        DRAFT_LIMIT.check(str(user_id or request.session_id))
    except RateLimitedError as exc:
        raise DraftError("draft_rate_limited") from exc

    deadline = time.monotonic() + TIME_LIMIT_SEC

    def stopped() -> bool:
        return cancelled() or time.monotonic() > deadline

    records = parse_bib_records(request.bib_content)
    provider = (
        normalize_llm_provider(request.llm_provider or get_settings().llm_provider) or get_settings().llm_provider
    )
    try:
        works = await until_stopped(works_by_id([source.id for source in request.sources]), stopped)
        citable, entries, skipped = await until_stopped(_citable(works, records), stopped)
        if not citable:
            raise DraftError("draft_no_sources")
        works = [work for work, _key in citable]
        messages = _messages(request, works)
        written = Written(len(works))
        llm = chat_llm(provider, request.llm_model, resolve_llm_temperature())
        async for _piece in write_from_sources(llm, messages, written, stopped):
            pass
    except StoppedError as exc:
        if cancelled():
            raise
        raise DraftError("draft_timeout") from exc

    keys = {n: key for n, (_work, key) in enumerate(citable, start=1)}
    usable = bool(written.checked.cited) and not looks_like_system_prompt_leak(written.answer)
    latex = to_latex(written.answer, keys, request.cite_command) if usable else ""
    flags = _new_numbers(written.answer, works, request.integrity_strictness) if usable else []
    revision = None
    if usable and not has_blocking_flags(flags):
        revision = await asyncio.to_thread(session_store.add_revision, request.session_id, SECTION, "", latex)
    record_ai_usage(
        paper_id=request.session_id,
        task_type="research",
        user_input=f"[related work draft] {request.topic}",
        ai_output=latex or written.answer,
        tokens_used=written.tokens(messages),
        llm_provider=provider,
        llm_model=request.llm_model or "",
        revision_id=revision.id if revision else None,
    )
    if not usable:
        raise DraftError("draft_uncited")
    new_keys = [key for n, key in keys.items() if n in written.checked.cited and key in entries]
    return ResearchDraftResponse(
        text=latex,
        bib_entries="\n\n".join(entries[key] for key in new_keys),
        new_keys=new_keys,
        papers=len(written.checked.cited),
        skipped=skipped,
        flags=[IntegrityFlag(**flag) for flag in flags],
        revision_id=revision.id if revision else "",
    )
