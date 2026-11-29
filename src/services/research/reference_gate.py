"""Reference safety gate: is every cited reference real, and is none of them retracted?

Conferences now screen submissions for fabricated references (EMNLP desk-rejects a paper with an
unverifiable one), and LLM-based checkers flag many genuine citations as fake. This gate stays
deterministic: existence comes from the registry lookups of ``citations/verifier.py`` (arXiv →
CrossRef → DataCite → Semantic Scholar → OpenAlex), retraction from OpenAlex's ``is_retracted``
(sourced from Retraction Watch). Nothing is guessed; an item is "ok" only with a registry record.

Severities: a *blocker* makes the Export dialog ask the author to confirm they checked it:
- ``retracted``: OpenAlex marks the work retracted;
- ``missing_entry``: cited, but no .bib entry;
- ``not_found``: no registry has it. For an entry without a DOI / arXiv ID, a title search that only
  returns some other paper counts as not found (the closest title is still shown);
- ``id_mismatch``: the DOI / arXiv ID exists but belongs to a different paper, the signature of an
  invented reference that borrowed a real identifier.
A *warning* is shown but not gated: ``title_differs`` (the identifier's record has a similar but not
equal title, e.g. a missing subtitle) and ``unverified`` (a lookup timed out).
"""

from __future__ import annotations

from typing import Any, Literal

from src.config import get_settings
from src.services.citations.openalex import normalize_doi
from src.services.citations.title_match import normalize_title
from src.services.citations.verifier import verify_citations
from src.services.parser.latex import extract_cite_keys, parse_bib_entries, parse_bib_records
from src.services.research.openalex_api import (
    MAX_FILTER_VALUES,
    ResearchUnavailableError,
    parse_work,
    query_works,
)
from src.services.research.service import bib_entry_ids

GATE_MAX_KEYS = 150  # 3 OpenAlex DOI batches; the verifier has its own deadline

GateStatus = Literal["ok", "retracted", "missing_entry", "not_found", "id_mismatch", "title_differs", "unverified"]
SEVERITY: dict[str, Literal["blocker", "warning", "ok"]] = {
    "retracted": "blocker",
    "missing_entry": "blocker",
    "not_found": "blocker",
    "id_mismatch": "blocker",
    "title_differs": "warning",
    "unverified": "warning",
    "ok": "ok",
}
# Two titles of comparable length (word count ratio) sharing this share of their words are the same
# paper written differently (punctuation, word order, a typo). Containment alone is not enough: the
# generic "A Benchmark Dataset for Parsing" is fully contained in another paper's longer title.
SIMILAR_TITLE_CONTAINMENT = 0.8
SIMILAR_TITLE_LENGTH_RATIO = 0.75
_ORDER = {"blocker": 0, "warning": 1, "ok": 2}


async def retracted_dois(dois: list[str]) -> set[str] | None:
    """The subset of ``dois`` OpenAlex marks as retracted; ``None`` when OpenAlex is unavailable.

    An arXiv DOI (10.48550/arxiv.*) resolves to the merged work, so a retracted journal version
    of a cited preprint is reported under the preprint's DOI too.
    """
    wanted = list(dict.fromkeys(d for d in (normalize_doi(x) for x in dois) if d))
    if not wanted:
        return set()
    retracted: set[str] = set()
    try:
        for start in range(0, len(wanted), MAX_FILTER_VALUES):
            batch = wanted[start : start + MAX_FILTER_VALUES]
            page = await query_works(
                {
                    "filter": "doi:" + "|".join(batch),
                    "per-page": str(MAX_FILTER_VALUES),
                    "select": "id,doi,display_name,ids,is_retracted",
                }
            )
            for work in (parse_work(item) for item in page.results):
                if not work or not work["is_retracted"]:
                    continue
                arxiv_doi = f"10.48550/arxiv.{work['arxiv_id']}".lower() if work["arxiv_id"] else ""
                retracted.update(d for d in (work["doi"], arxiv_doi) if d and d in batch)
    except ResearchUnavailableError:
        return None
    return retracted


def _verified_doi(result: dict[str, Any]) -> str:
    """A DOI the verifier's registry record carries (S2 external IDs, OpenAlex DOI, CrossRef DOI)."""
    meta = result.get("metadata") or {}
    external = meta.get("external_ids") if isinstance(meta.get("external_ids"), dict) else {}
    for value in (
        meta.get("doi"),
        external.get("DOI"),
        external.get("ArXiv") and f"10.48550/arxiv.{external['ArXiv']}",
    ):
        doi = normalize_doi(str(value or ""))
        if doi:
            return doi
    return ""


def titles_similar(a: str, b: str) -> bool:
    """Same paper, written differently: one title is the other without its subtitle, or both have
    comparable length and share almost all their words."""
    na, nb = normalize_title(a), normalize_title(b)
    if not na or not nb:
        return False
    shorter, longer = sorted((na, nb), key=len)
    if longer.startswith(shorter + " ") and len(shorter.split()) >= 2:
        return True  # "Robust Parsing" vs "Robust Parsing: A Study of Edge Cases"
    wa, wb = set(na.split()), set(nb.split())
    ratio = min(len(wa), len(wb)) / max(len(wa), len(wb))
    return ratio >= SIMILAR_TITLE_LENGTH_RATIO and len(wa & wb) / min(len(wa), len(wb)) >= SIMILAR_TITLE_CONTAINMENT


def _status(result: dict[str, Any], entry_title: str, has_identifier: bool) -> GateStatus:
    status = result.get("status")
    if status == "verified":
        return "ok"
    if status == "not_found":
        return "not_found"
    if status == "possible_mismatch":
        if not has_identifier:
            return "not_found"  # a title search returned only some other paper
        found = str((result.get("metadata") or {}).get("title") or "")
        return "title_differs" if titles_similar(entry_title, found) else "id_mismatch"
    return "unverified"


async def reference_gate(latex: str, bib: str) -> dict[str, Any]:
    """Check every cited key: present in the .bib, found in a registry, not retracted."""
    cited = extract_cite_keys(latex)[:GATE_MAX_KEYS]
    entries = parse_bib_entries(bib)
    ids = {r["key"]: bib_entry_ids(r) for r in parse_bib_records(bib)}

    present = [entries[key] for key in cited if key in entries]
    settings = get_settings()
    verified = (
        await verify_citations(
            present,
            semantic_scholar_api_key=settings.semantic_scholar_api_key,
            openalex_mailto=settings.openalex_mailto,
        )
        if present
        else []
    )
    by_key = {r.get("key"): r for r in verified}

    dois: dict[str, str] = {}
    for key in cited:
        entry_ids = ids.get(key)
        doi = (entry_ids.lookup_doi if entry_ids else "") or _verified_doi(by_key.get(key) or {})
        if doi:
            dois[key] = doi
    retracted = await retracted_dois(list(dois.values()))

    items: list[dict[str, Any]] = []
    for key in cited:
        entry = entries.get(key)
        result = by_key.get(key) or {}
        meta = result.get("metadata") or {}
        if entry is None:
            status: GateStatus = "missing_entry"
        elif retracted and dois.get(key) in retracted:
            status = "retracted"
        else:
            entry_ids = ids.get(key)
            status = _status(result, entry_ids.title if entry_ids else "", bool(entry_ids and entry_ids.lookup_doi))
        items.append(
            {
                "key": key,
                "title": ids[key].title if key in ids else "",
                "status": status,
                "severity": SEVERITY[status],
                "doi": dois.get(key, ""),
                # What the registry record is called: for a mismatch, the paper the DOI really is.
                "found_title": str(meta.get("title") or "")[:400] if status != "missing_entry" else "",
                "sources": [str(layer) for layer in result.get("layers") or []],
            }
        )

    items.sort(key=lambda item: _ORDER[item["severity"]])
    return {
        "cited": len(cited),
        "truncated": len(extract_cite_keys(latex)) > GATE_MAX_KEYS,
        "ok": sum(1 for i in items if i["severity"] == "ok"),
        "blockers": sum(1 for i in items if i["severity"] == "blocker"),
        "warnings": sum(1 for i in items if i["severity"] == "warning"),
        "retraction_checked": retracted is not None,
        "items": items,
    }
