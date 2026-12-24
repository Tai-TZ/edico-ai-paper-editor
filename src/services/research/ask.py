"""``/ask``: answer a question from paper abstracts, with every statement tied to a numbered source.

Three steps: a small model turns the question into search queries, OpenAlex (or the project's .bib)
supplies the papers, and the chat model answers from their abstracts alone. Source numbers are
checked while the answer streams, so a number that names no source never reaches the reader.
"""

from __future__ import annotations

import asyncio
import contextlib
import logging
import re
from collections.abc import AsyncIterator, Awaitable, Callable, Iterable
from dataclasses import dataclass, field
from typing import Any, TypeVar

from langchain_core.messages import HumanMessage, SystemMessage

from src.config import LLMProvider, get_settings
from src.services.chat_context import format_conversation_history_block
from src.services.citations.title_match import normalize_title
from src.services.editor_llm import resolve_editor_aux_llm
from src.services.guardrails.prompt_injection import (
    injection_refusal,
    looks_like_system_prompt_leak,
    wrap_untrusted_user_text,
)
from src.services.llm import extract_llm_stream_deltas, extract_llm_text, get_llm, usage_from_message
from src.services.llm_errors import looks_like_provider_error
from src.services.llm_json import extract_llm_json
from src.services.parser.latex import parse_bib_records
from src.services.prompts import get_prompt, render_user_prompt
from src.services.rate_window import RateLimitedError, SlidingWindow
from src.services.research.doi_search import CROSSREF_BUDGET_SEC, search_dois
from src.services.research.manuscript import Manuscript, extract_manuscript
from src.services.research.openalex_api import (
    MAX_FILTER_VALUES,
    WORK_FIELDS,
    ResearchUnavailableError,
    parse_work,
    plain_query,
    query_works,
)
from src.services.research.service import BibIndex
from src.services.research.text_similarity import compare, profile
from src.services.stream_i18n import UiLocale, state_label
from src.services.usage_tracking import estimate_tokens

logger = logging.getLogger(__name__)

T = TypeVar("T")

MAX_QUERIES = 3  # one OpenAlex search each
MAX_SOURCES = 8
MAX_FOLLOW_UPS = 3
RESULTS_PER_QUERY = 25
LIBRARY_MAX_ENTRIES = 100  # two DOI batches
PLAN_TIMEOUT_SEC = 20.0
SOURCE_ABSTRACT_CHARS = 1800
SNIPPET_CHARS = 280
_RRF_K = 60  # usual constant of reciprocal rank fusion
_PROVIDER_ERROR_SCAN_CHARS = 400

# Every question can cost three searches of a daily budget the whole server shares.
ASK_LIMIT = SlidingWindow(limit=20, window_sec=600.0)


def reset_ask_limits() -> None:
    ASK_LIMIT.reset()


class AskError(Exception):
    """The question could not be answered; the message is already in the reader's language."""


class StoppedError(Exception):
    """The reader left or pressed stop (or the run used up its time) before the work was done."""


async def until_stopped(work: Awaitable[T], stopped: Callable[[], bool], poll_sec: float = 0.2) -> T:
    """``work``'s result, or :class:`StoppedError`: a search or model call nobody waits for is cancelled."""
    task = asyncio.ensure_future(work)
    try:
        while not task.done():
            if stopped():
                raise StoppedError
            await asyncio.wait({task}, timeout=poll_sec)
        return task.result()
    finally:
        if not task.done():
            task.cancel()
            with contextlib.suppress(asyncio.CancelledError, Exception):
                await task


# --- events the chat stream turns into SSE -------------------------------------------------------


@dataclass(frozen=True)
class AskStep:
    step_id: str
    label: str
    done: bool = False
    detail: str = ""


@dataclass(frozen=True)
class AskText:
    delta: str
    reasoning: bool = False


@dataclass(frozen=True)
class AskResult:
    response: str
    sources: list[dict[str, Any]] = field(default_factory=list)
    follow_ups: list[str] = field(default_factory=list)
    tokens: int = 0
    topic: str = ""  # a finished ``/research`` report: what a Related Work draft can be written from


AskEvent = AskStep | AskText | AskResult


# --- citation checking ---------------------------------------------------------------------------

_FOLLOW_UPS_TAG = "<followups>"
_CITE_RE = re.compile(r"\s{0,3}\[(\d{1,3}(?:\s{0,2}[,;–-]\s{0,2}\d{1,3}){0,11})\]")
_CITE_PART_RE = re.compile(r"(\d{1,3})(?:\s{0,2}[–-]\s{0,2}(\d{1,3}))?")
_MAX_MARKER_CHARS = 80  # longer than any citation group _CITE_RE accepts
_LIST_MARK_RE = re.compile(r"^\s{0,8}(?:[-*•]|\d{1,2}[.)])\s{0,8}")


class AnswerFilter:
    """Lets the answer through while it streams, minus unknown source numbers and the follow-ups block.

    Text that could still turn out to be a citation or the block's opening tag is held back until
    enough of it has arrived to tell.
    """

    def __init__(self, source_count: int) -> None:
        self.cited: set[int] = set()
        self._count = source_count
        self._held = ""
        self._follow_ups: list[str] | None = None

    def feed(self, delta: str) -> str:
        if self._follow_ups is not None:
            self._follow_ups.append(delta)
            return ""
        text = self._held + delta
        tag = text.lower().find(_FOLLOW_UPS_TAG)
        if tag >= 0:
            self._held = ""
            self._follow_ups = [text[tag + len(_FOLLOW_UPS_TAG) :]]
            return self._checked(text[:tag])
        cut = self._safe_length(text)
        self._held = text[cut:]
        return self._checked(text[:cut])

    def flush(self) -> str:
        held, self._held = self._held, ""
        return self._checked(held)

    @staticmethod
    def _safe_length(text: str) -> int:
        cut = len(text)
        tail_from = max(0, cut - _MAX_MARKER_CHARS)
        bracket = text.rfind("[", tail_from)
        if bracket >= 0 and "]" not in text[bracket:]:
            cut = bracket
        angle = text.rfind("<", tail_from)
        if angle >= 0 and _FOLLOW_UPS_TAG.startswith(text[angle:].lower()):
            cut = min(cut, angle)
        # The space before a citation goes with it if the citation is dropped.
        for _ in range(3):
            if cut > 0 and text[cut - 1].isspace():
                cut -= 1
        return cut

    def _checked(self, text: str) -> str:
        return _CITE_RE.sub(self._check, text)

    def _check(self, match: re.Match[str]) -> str:
        numbers: list[int] = []
        for part in _CITE_PART_RE.finditer(match.group(1)):
            first, last = int(part.group(1)), int(part.group(2) or part.group(1))
            if first == 0:
                return match.group(0)  # an interval such as [0, 1], not a citation
            numbers.extend(range(first, min(last, self._count) + 1))
        known = [n for n in dict.fromkeys(numbers) if n <= self._count]
        self.cited.update(known)
        if not known:
            return ""
        lead = match.group(0)[: match.group(0).index("[")]
        return lead + "".join(f"[{n}]" for n in known)

    @property
    def follow_ups(self) -> list[str]:
        block = "".join(self._follow_ups or [])[:2000].split("</", 1)[0]
        found: dict[str, str] = {}
        for line in block.splitlines():
            question = " ".join(_CITE_RE.sub("", _LIST_MARK_RE.sub("", line)).split())
            if 3 < len(question) <= 200:
                found.setdefault(question.casefold(), question)
        return list(found.values())[:MAX_FOLLOW_UPS]


# --- 1. what to search for -----------------------------------------------------------------------


@dataclass(frozen=True)
class AskPlan:
    question: str  # the question on its own, without needing the conversation
    queries: list[str]
    tokens: int = 0


def clean_queries(values: Iterable[Any], limit: int = MAX_QUERIES) -> list[str]:
    out: dict[str, str] = {}
    for value in values:
        # OpenAlex reads "?" as a wildcard.
        query = plain_query(value.replace("?", " ")) if isinstance(value, str) else ""
        if query:
            out.setdefault(query.casefold(), query)
    return list(out.values())[:limit]


async def small_model_json(system: str, user: str) -> tuple[dict[str, Any], int]:
    """The small model's JSON object and what it cost; an empty one when it is no help."""
    provider, model = resolve_editor_aux_llm()
    try:
        llm = get_llm(provider=provider, model=model, temperature=0.0, json_output=True)
        reply = await asyncio.wait_for(
            llm.ainvoke([SystemMessage(content=system), HumanMessage(content=user)]), timeout=PLAN_TIMEOUT_SEC
        )
    except Exception as exc:  # provider error or timeout: the caller searches for what was asked
        logger.warning("ask: planning failed: %s", type(exc).__name__)
        return {}, 0
    raw = extract_llm_text(reply)
    tokens = usage_from_message(reply) or estimate_tokens(system + user + raw)
    return extract_llm_json(raw, expect=dict) or {}, tokens


async def plan_search(question: str, manuscript: Manuscript, history: list) -> AskPlan:
    """English search queries for ``question``; the question itself when the model is no help."""
    fallback = AskPlan(question=question, queries=clean_queries([question]))
    system = get_prompt("ask_plan", "system")
    user = render_user_prompt(
        "ask_plan",
        history=format_conversation_history_block(history),
        title=manuscript.title or "(none)",
        abstract=manuscript.abstract[:800] or "(none)",
        question=wrap_untrusted_user_text(question, label="question"),
    )
    data, tokens = await small_model_json(system, user)
    queries = data.get("queries")
    cleaned = clean_queries(queries if isinstance(queries, list) else [])
    standalone = data.get("question")
    return AskPlan(
        question=" ".join(standalone.split())[:1000]
        if isinstance(standalone, str) and standalone.strip()
        else question,
        queries=cleaned or fallback.queries,
        tokens=tokens,
    )


# --- 2. the sources ------------------------------------------------------------------------------


def _readable(items: Iterable[Any]) -> list[dict[str, Any]]:
    """Parsed works an answer may rest on: an abstract to read, and not retracted."""
    works = (parse_work(item) for item in items)
    return [w for w in works if w and w["abstract"] and not w["is_retracted"]]


def _fuse(rankings: list[list[dict[str, Any]]], limit: int) -> list[dict[str, Any]]:
    """Merge rankings by reciprocal rank; a preprint and its published version count as one work."""
    scores: dict[str, float] = {}
    works: dict[str, dict[str, Any]] = {}
    for ranking in rankings:
        seen: set[str] = set()
        for rank, work in enumerate(ranking, start=1):
            key = normalize_title(work["title"]) or work["id"]
            if key in seen:
                continue
            seen.add(key)
            works.setdefault(key, work)
            scores[key] = scores.get(key, 0.0) + 1.0 / (_RRF_K + rank)
    best = sorted(scores, key=lambda key: (-scores[key], -works[key]["cited_by_count"]))
    return [works[key] for key in best[:limit]]


async def _search_openalex(
    queries: list[str], from_year: int | None
) -> tuple[list[list[dict[str, Any]]], list[str], ResearchUnavailableError | None]:
    """A ranking per query that was answered, the queries that were not, and why."""
    filters = "is_retracted:false,has_abstract:true"
    if from_year:
        filters += f",from_publication_date:{from_year}-01-01"
    params = {"filter": filters, "per-page": str(RESULTS_PER_QUERY), "select": WORK_FIELDS}
    results = await asyncio.gather(*(query_works({"search": q, **params}) for q in queries), return_exceptions=True)
    rankings: list[list[dict[str, Any]]] = []
    refused: list[str] = []
    failure: ResearchUnavailableError | None = None
    for query, result in zip(queries, results, strict=True):
        if isinstance(result, ResearchUnavailableError):
            failure = result
            refused.append(query)
        elif isinstance(result, BaseException):
            raise result
        else:
            rankings.append(_readable(result.results))
    return rankings, refused, failure


async def _works_by_doi(dois: list[str]) -> list[dict[str, Any]]:
    """OpenAlex records of ``dois`` (a tenth of the price of a search, and open without a key)."""
    usable = [d for d in dict.fromkeys(dois) if d and not re.search(r"[|,\s]", d)]
    pages = await asyncio.gather(
        *(
            query_works(
                {
                    "filter": "doi:" + "|".join(usable[start : start + MAX_FILTER_VALUES]),
                    "per-page": str(MAX_FILTER_VALUES),
                    "select": WORK_FIELDS,
                }
            )
            for start in range(0, len(usable), MAX_FILTER_VALUES)
        )
    )
    return _readable(item for page in pages for item in page.results)


async def works_by_id(ids: list[str]) -> list[dict[str, Any]]:
    """Readable works for OpenAlex ids, in the order asked for."""
    if not ids:
        return []
    page = await query_works(
        {"filter": "openalex:" + "|".join(ids), "per-page": str(MAX_FILTER_VALUES), "select": WORK_FIELDS}
    )
    found = {work["id"]: work for work in _readable(page.results)}
    return [found[i] for i in ids if i in found]


def _mostly_covers(work: dict[str, Any], features: set[str]) -> bool:
    """Whether the work's title and abstract contain at least two thirds of the single words asked for."""
    words = {f for f in features if " " not in f}
    found = profile(f"{work['title']} . {work['abstract']}").counts
    return sum(w in found for w in words) * 3 >= len(words) * 2


async def _search_registries(
    queries: list[str], from_year: int | None, budget_sec: float
) -> list[list[dict[str, Any]]] | None:
    """The same search through Crossref and arXiv; ``None`` when neither answered."""
    contact = (get_settings().openalex_mailto or "").strip()
    rankings = await search_dois(queries, from_year=from_year, mailto=contact, budget_sec=budget_sec)
    if rankings is None:
        return None
    # Interleaved, so the cut to one DOI batch keeps the top of every ranking.
    longest = max((len(r) for r in rankings), default=0)
    dois = list(dict.fromkeys(r[i] for i in range(longest) for r in rankings if i < len(r)))[:MAX_FILTER_VALUES]
    by_doi: dict[str, dict[str, Any]] = {}
    for work in await _works_by_doi(dois):
        by_doi[work["doi"]] = work
        if work["arxiv_id"]:
            by_doi.setdefault(f"10.48550/arxiv.{work['arxiv_id']}".lower(), work)
    # Crossref matches any word of a query ("grounded" finds "Grounded Theory"); OpenAlex wants them all.
    asked = [set(profile(q).counts) for q in queries]
    on_topic = {d: w for d, w in by_doi.items() if any(_mostly_covers(w, words) for words in asked)}
    return [[on_topic[d] for d in ranking if d in on_topic] for ranking in rankings]


async def find_sources(
    queries: list[str],
    from_year: int | None = None,
    *,
    limit: int = MAX_SOURCES,
    registry_budget_sec: float = CROSSREF_BUDGET_SEC,
) -> list[dict[str, Any]]:
    """The best works over all ``queries``.

    Without a key, OpenAlex refuses some searches when it is busy. Those queries go through Crossref
    and arXiv instead, so the sources do not lean towards whichever query happened to be answered.
    """
    rankings, refused, failure = await _search_openalex(queries, from_year)
    if failure:
        logger.info("ask: OpenAlex refused %d of %d searches (%s)", len(refused), len(queries), failure.reason)
        try:
            found = await _search_registries(refused, from_year, registry_budget_sec)
        except ResearchUnavailableError:
            found = None
        if found is None and not rankings:
            raise failure
        rankings.extend(found or [])
    return _fuse(rankings, limit)


def library_dois(records: list[dict[str, Any]]) -> list[str]:
    """DOIs (or arXiv DOIs) of the .bib entries that have one."""
    return [e.lookup_doi for e in BibIndex.build(records).entries if e.lookup_doi][:LIBRARY_MAX_ENTRIES]


async def search_library(
    question: str, queries: list[str], records: list[dict[str, Any]], limit: int = MAX_SOURCES
) -> list[dict[str, Any]]:
    """The .bib entries closest to the question, by the words of their title and abstract."""
    works = await _works_by_doi(library_dois(records))
    asked = profile(" . ".join([question, *queries]))
    candidates = [profile(w["abstract"], into=profile(w["title"], weight=2)) for w in works]
    scored = zip(works, compare(asked, candidates) if works else [], strict=True)
    ranked = sorted(((s.score, w) for w, s in scored if s.score > 0), key=lambda pair: -pair[0])
    return [work for _score, work in ranked[:limit]]


def _source_card(number: int, work: dict[str, Any], bib: BibIndex, cited: bool) -> dict[str, Any]:
    """What the page shows and the chat history stores for one source."""
    abstract = work["abstract"]
    return {
        "n": number,
        "cited": cited,
        **{
            k: work[k]
            for k in (
                "id",
                "title",
                "year",
                "author_count",
                "venue",
                "doi",
                "arxiv_id",
                "cited_by_count",
                "is_retracted",
            )
        },
        "authors": work["authors"][:3],
        "oa_url": work["oa_url"],
        "url": work["url"],
        "abstract_snippet": abstract[:SNIPPET_CHARS] + ("…" if len(abstract) > SNIPPET_CHARS else ""),
        "in_bib_key": bib.match(work),
    }


# --- 3. the answer -------------------------------------------------------------------------------


def numbered_sources(works: list[dict[str, Any]]) -> str:
    """The abstracts a prompt may rest on, each wrapped as data under its source number."""
    blocks = []
    for number, work in enumerate(works, start=1):
        text = f"Title: {work['title']}\nYear: {work['year'] or 'unknown'}\n"
        text += f"Abstract: {work['abstract'][:SOURCE_ABSTRACT_CHARS]}"
        blocks.append(f"[{number}]\n" + wrap_untrusted_user_text(text, label=f"source_{number}"))
    return "\n\n".join(blocks)


def _answer_messages(asked: str, plan: AskPlan, works: list[dict[str, Any]]) -> list:
    user = render_user_prompt(
        "ask_answer",
        question=wrap_untrusted_user_text(asked, label="question"),
        standalone=plan.question,
        count=len(works),
        sources=numbered_sources(works),
    )
    return [SystemMessage(content=get_prompt("ask_answer", "system")), HumanMessage(content=user)]


class Written:
    """What the model has written so far, with only real source numbers left in."""

    def __init__(self, source_count: int) -> None:
        self.checked = AnswerFilter(source_count)
        self.raw = ""
        self._shown: list[str] = []
        self._reported: int | None = None

    @property
    def answer(self) -> str:
        return "".join(self._shown).strip()

    def tokens(self, messages: list) -> int:
        return self._reported or estimate_tokens("".join(str(m.content) for m in messages) + self.raw)

    def show(self, piece: str) -> str:
        if piece:
            self._shown.append(piece)
        return piece

    def report(self, usage: int | None) -> None:
        self._reported = usage or self._reported


async def _chunks(stream: AsyncIterator[Any], stopped: Callable[[], bool]) -> AsyncIterator[Any]:
    """``stream``, given up as soon as ``stopped`` says so, even while the model is silent."""
    queue: asyncio.Queue[Any] = asyncio.Queue()
    end = object()

    async def pump() -> None:  # one task for the whole stream: clients tie their state to it
        try:
            async for chunk in stream:
                queue.put_nowait(chunk)
        finally:
            queue.put_nowait(end)

    task = asyncio.create_task(pump())
    try:
        while (chunk := await until_stopped(queue.get(), stopped)) is not end:
            yield chunk
        await task  # raises what the provider raised
    finally:
        task.cancel()
        with contextlib.suppress(asyncio.CancelledError, Exception):
            await task


def chat_llm(provider: LLMProvider, model: str | None, temperature: float) -> Any:
    """The model the reader chose, set up to write from sources."""
    return get_llm(
        provider=provider, model=model, thinking=False if provider == "zai" else None, temperature=temperature
    )


async def write_from_sources(
    llm: Any, messages: list, written: Written, stopped: Callable[[], bool]
) -> AsyncIterator[AskText]:
    """Streams the reply into ``written``. Raises :class:`StoppedError`; ``written`` keeps what came before."""
    async with contextlib.aclosing(_chunks(llm.astream(messages), stopped)) as chunks:
        async for chunk in chunks:
            written.report(usage_from_message(chunk))
            content, reasoning = extract_llm_stream_deltas(chunk)
            if reasoning:
                yield AskText(reasoning, reasoning=True)
            if not content:
                continue
            scan = len(written.raw) < _PROVIDER_ERROR_SCAN_CHARS
            written.raw += content
            if scan and looks_like_provider_error(written.raw[:_PROVIDER_ERROR_SCAN_CHARS]):
                raise ValueError(written.raw[:_PROVIDER_ERROR_SCAN_CHARS])
            if piece := written.show(written.checked.feed(content)):
                yield AskText(piece)
    if piece := written.show(written.checked.flush()):
        yield AskText(piece)


def sourced_result(
    written: Written, works: list[dict[str, Any]], records: list[dict[str, Any]], *, locale: UiLocale, tokens: int
) -> AskResult:
    """The finished reply with its source cards."""
    if looks_like_system_prompt_leak(written.answer):
        return AskResult(injection_refusal(locale), tokens=tokens)
    index = BibIndex.build(records)
    cited = written.checked.cited
    return AskResult(
        response=written.answer,
        sources=[_source_card(n, w, index, n in cited) for n, w in enumerate(works, start=1)],
        follow_ups=written.checked.follow_ups,
        tokens=tokens,
    )


async def answer_question(
    question: str,
    *,
    latex: str,
    bib: str,
    library_only: bool,
    from_year: int | None,
    history: list,
    locale: UiLocale,
    provider: LLMProvider,
    model: str | None,
    temperature: float,
    limit_key: str,
    cancelled: Callable[[], bool] = lambda: False,
) -> AsyncIterator[AskEvent]:
    """Progress, the answer as it is written, then one ``AskResult``. Raises ``AskError``."""

    def text(key: str) -> str:
        return state_label(locale, key)

    try:
        ASK_LIMIT.check(limit_key)
    except RateLimitedError as exc:
        raise AskError(text("ask_too_many")) from exc

    records = parse_bib_records(bib)
    if library_only and not library_dois(records):
        yield AskResult(text("ask_empty_library"))
        return

    yield AskStep("ask-plan", text("ask_plan"))
    plan = await plan_search(question, extract_manuscript(latex), history)
    yield AskStep("ask-plan", text("ask_plan"), done=True, detail=" · ".join(plan.queries))
    if cancelled():
        return

    yield AskStep("ask-search", text("ask_search"))
    try:
        if library_only:
            works = await search_library(plan.question, plan.queries, records)
        else:
            works = await find_sources(plan.queries, from_year)
    except ResearchUnavailableError as exc:
        raise AskError(text("ask_search_busy" if exc.reason == "rate_limited" else "ask_search_down")) from exc
    yield AskStep("ask-search", text("ask_search"), done=True, detail=f"{len(works)} {text('ask_papers')}")
    if cancelled():
        return
    if not works:
        yield AskResult(text("ask_no_sources_library" if library_only else "ask_no_sources"), tokens=plan.tokens)
        return

    yield AskStep("ask-answer", text("ask_answer"))
    messages = _answer_messages(question, plan, works)
    written = Written(len(works))
    llm = chat_llm(provider, model, temperature)
    try:
        async for piece in write_from_sources(llm, messages, written, cancelled):
            yield piece
    except StoppedError:
        return
    yield AskStep("ask-answer", text("ask_answer"), done=True)
    yield sourced_result(written, works, records, locale=locale, tokens=plan.tokens + written.tokens(messages))
