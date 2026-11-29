"""Research assistant features built on OpenAlex: related work + overlap, topic landscape, reference health.

Nothing here calls an LLM or invents a paper: every work shown comes from an OpenAlex record, and
every score is a transparent count or a lexical similarity whose shared terms are returned with it.
Each feature makes a fixed, small number of OpenAlex requests (see the ``*_MAX_REQUESTS`` notes).
"""

from __future__ import annotations

import asyncio
import datetime as dt
import math
import re
import statistics
from collections import Counter
from dataclasses import dataclass, field
from typing import Any

import httpx

from src.services.citations.formatter import latex_to_text
from src.services.citations.lookup import parse_identifier
from src.services.citations.openalex import http_client
from src.services.citations.title_match import normalize_title, titles_match
from src.services.research.manuscript import Manuscript
from src.services.research.openalex_api import (
    MAX_FILTER_VALUES,
    TIMEOUT_SEC,
    WORK_FIELDS,
    parse_source,
    parse_work,
    plain_query,
    query_sources,
    query_works,
    quote_phrase,
)
from src.services.research.text_similarity import claim_terms, compare, key_terms, profile

# Overlap levels on the TF-IDF cosine of title+abstract. The IDF is taken over the retrieved
# neighbourhood, where every paper shares the topic words, so scores are compressed. Calibrated on
# live OpenAlex results: a paper with the same title and task as the manuscript scored ~0.28, papers on the
# same task with another angle 0.15-0.18, and the broader field below 0.12.
OVERLAP_HIGH = 0.27
OVERLAP_MODERATE = 0.15

RELATED_LIMIT_MAX = 50
LANDSCAPE_MAX_TERMS = 4  # 4 terms → 4 + 6 = 10 requests
REFERENCE_MAX_ENTRIES = 150  # 3 DOI batches
TITLE_LOOKUP_MAX = 5  # entries without a DOI / arXiv ID looked up by title, one request each
SUGGESTION_LIMIT = 8

_ARXIV_IN_TEXT_RE = re.compile(r"arxiv[:\s/]{1,6}(\d{4}\.\d{4,5})", re.IGNORECASE)


# --- the user's .bib -----------------------------------------------------------------------------


@dataclass
class BibEntryIds:
    key: str
    title: str
    year: int | None
    doi: str = ""  # a non-arXiv DOI
    arxiv_id: str = ""

    @property
    def is_preprint(self) -> bool:
        return bool(self.arxiv_id) and not self.doi

    @property
    def lookup_doi(self) -> str:
        if self.doi:
            return self.doi
        return f"10.48550/arxiv.{self.arxiv_id}".lower() if self.arxiv_id else ""


def _year(value: str) -> int | None:
    match = re.search(r"(1[5-9]\d\d|20\d\d)", value or "")
    return int(match.group(1)) if match else None


def bib_entry_ids(record: dict[str, Any]) -> BibEntryIds:
    fields = record.get("fields") or {}
    entry = BibEntryIds(
        key=str(record.get("key") or ""),
        title=latex_to_text(str(fields.get("title") or ""))[:400],
        year=_year(str(fields.get("year") or fields.get("date") or "")),
    )
    for name in ("doi", "eprint", "url", "arxiv"):
        parsed = parse_identifier(str(fields.get(name) or ""))
        if not parsed:
            continue
        kind, value = parsed
        if kind == "doi":
            if value.lower().startswith("10.48550/arxiv."):
                entry.arxiv_id = entry.arxiv_id or value[len("10.48550/arxiv.") :]
            elif not entry.doi:
                entry.doi = value.lower()
        elif kind == "arxiv" and not entry.arxiv_id:
            entry.arxiv_id = value
    if not entry.arxiv_id:
        for name in ("journal", "note", "howpublished"):
            match = _ARXIV_IN_TEXT_RE.search(str(fields.get(name) or ""))
            if match:
                entry.arxiv_id = match.group(1)
                break
    return entry


@dataclass
class BibIndex:
    entries: list[BibEntryIds] = field(default_factory=list)
    by_doi: dict[str, str] = field(default_factory=dict)
    by_arxiv: dict[str, str] = field(default_factory=dict)
    titles: list[tuple[str, str]] = field(default_factory=list)  # (normalized title, key)

    @classmethod
    def build(cls, records: list[dict[str, Any]]) -> BibIndex:
        index = cls()
        for record in records:
            entry = bib_entry_ids(record)
            if not entry.key:
                continue
            index.entries.append(entry)
            if entry.doi:
                index.by_doi.setdefault(entry.doi, entry.key)
            if entry.arxiv_id:
                index.by_arxiv.setdefault(entry.arxiv_id.lower(), entry.key)
            if entry.title:
                index.titles.append((normalize_title(entry.title), entry.key))
        return index

    def match(self, work: dict[str, Any]) -> str:
        """The cite key of ``work`` in the .bib (DOI, then arXiv ID, then title), or ""."""
        if work.get("doi") and work["doi"] in self.by_doi:
            return self.by_doi[work["doi"]]
        if work.get("arxiv_id") and work["arxiv_id"].lower() in self.by_arxiv:
            return self.by_arxiv[work["arxiv_id"].lower()]
        title = normalize_title(work.get("title") or "")
        if title:
            for known, key in self.titles:
                if known == title or titles_match(known, title):
                    return key
        return ""


def _public(work: dict[str, Any], **extra: Any) -> dict[str, Any]:
    """A parsed work without the internal fields (full abstract, reference list)."""
    out = {k: v for k, v in work.items() if k not in ("abstract", "referenced_works")}
    abstract = work.get("abstract") or ""
    out["abstract_snippet"] = abstract[:320] + ("…" if len(abstract) > 320 else "")
    out.update(extra)
    return out


def _from_date(from_year: int | None) -> str:
    return f",from_publication_date:{from_year}-01-01" if from_year else ""


# --- 1. related work and overlap -----------------------------------------------------------------


def overlap_level(score: float) -> str:
    if score >= OVERLAP_HIGH:
        return "high"
    if score >= OVERLAP_MODERATE:
        return "moderate"
    return "low"


def related_query(manuscript: Manuscript, override: str = "") -> str:
    """The search text: the user's own query, else the title plus author keywords."""
    custom = plain_query(override)
    if custom:
        return custom
    parts = [manuscript.title, *manuscript.keywords[:4]]
    query = plain_query(" ".join(p for p in parts if p))
    if query:
        return query
    return plain_query(" ".join(key_terms("", manuscript.abstract, [], limit=5)))


def rank_against_manuscript(
    manuscript: Manuscript, works: list[dict[str, Any]], records: list[dict[str, Any]]
) -> list[dict[str, Any]]:
    """``works`` as public dicts with overlap against the manuscript, best first (same title on top)."""
    mine = profile(manuscript.title, weight=2)
    profile(manuscript.abstract, into=mine)
    profile(" ".join(manuscript.keywords), into=mine)
    candidates = []
    for work in works:
        prof = profile(work["title"], weight=2)
        profile(work.get("abstract") or "", into=prof)
        candidates.append(prof)
    similarities = compare(mine, candidates) if works else []
    bib = BibIndex.build(records)
    ranked: list[dict[str, Any]] = []
    for work, sim in zip(works, similarities, strict=True):
        same_title = bool(manuscript.title) and titles_match(manuscript.title, work["title"])
        ranked.append(
            _public(
                work,
                similarity=sim.score,
                overlap=overlap_level(sim.score),
                shared_terms=sim.shared,
                has_abstract=bool(work.get("abstract")),
                in_bib_key=bib.match(work),
                same_title=same_title,
            )
        )
    ranked.sort(key=lambda w: (w["same_title"], w["similarity"]), reverse=True)
    return ranked


async def find_related(
    manuscript: Manuscript,
    records: list[dict[str, Any]],
    *,
    query: str = "",
    from_year: int | None = None,
    limit: int = 25,
    client: httpx.AsyncClient | None = None,
) -> dict[str, Any]:
    """Closest published work to the manuscript, ranked by title+abstract overlap. One request."""
    search = related_query(manuscript, query)
    terms = key_terms(manuscript.title, manuscript.abstract, manuscript.keywords)
    if not search:
        return {"query": "", "total": 0, "works": [], "venues": [], "years": [], "key_terms": terms}
    params = {
        "search": search,
        "per-page": str(max(5, min(limit, RELATED_LIMIT_MAX))),
        "select": WORK_FIELDS,
    }
    if from_year:
        params["filter"] = _from_date(from_year).lstrip(",")
    page = await query_works(params, client=client)
    works = [w for w in (parse_work(item) for item in page.results) if w]

    ranked = rank_against_manuscript(manuscript, works, records)

    venues: dict[str, dict[str, Any]] = {}
    for work in works:
        if not work["venue_id"] or work["venue_type"] not in ("journal", "conference", "book series"):
            continue
        slot = venues.setdefault(
            work["venue_id"],
            {"name": work["venue"], "count": 0, "is_oa": work["venue_is_oa"], "in_doaj": work["venue_in_doaj"]},
        )
        slot["count"] += 1
    years = Counter(w["year"] for w in works if w["year"])
    return {
        "query": search,
        "total": page.count,
        "works": ranked,
        "venues": sorted(venues.values(), key=lambda v: (-v["count"], v["name"]))[:8],
        "years": [{"year": y, "count": n} for y, n in sorted(years.items())],
        "key_terms": terms,
    }


# --- 2. topic landscape (which combinations of your topics are under-explored) -------------------


def _clean_terms(terms: list[str]) -> list[str]:
    out: list[str] = []
    for term in terms:
        cleaned = quote_phrase(term).strip('"')
        if len(cleaned) >= 2 and cleaned.lower() not in (t.lower() for t in out):
            out.append(cleaned)
        if len(out) >= LANDSCAPE_MAX_TERMS:
            break
    return out


def trend(yearly: dict[int, int], current_year: int) -> float | None:
    """Relative change of the last 3 complete years over the 3 before them; ``None`` with too little data."""
    last = current_year - 1
    recent = sum(yearly.get(y, 0) for y in range(last - 2, last + 1))
    before = sum(yearly.get(y, 0) for y in range(last - 5, last - 2))
    if before < 5:
        return None
    return round((recent - before) / before, 3)


def pair_level(pair_count: int, smaller_total: int) -> str:
    """How often two topics are studied together, relative to the smaller of them.

    "rare" (< 1 % of the smaller topic's works, both topics established) is the under-explored
    combination a researcher may want to look into; "emerging" is under 5 %; else "common".
    A topic with fewer than 100 works is too small to call anything rare.
    """
    if smaller_total < 100:
        return "common" if pair_count and pair_count / max(smaller_total, 1) >= 0.05 else "emerging"
    share = pair_count / smaller_total
    if share < 0.01:
        return "rare"
    if share < 0.05:
        return "emerging"
    return "common"


async def topic_landscape(
    terms: list[str],
    *,
    from_year: int | None = None,
    today: dt.date | None = None,
    client: httpx.AsyncClient | None = None,
) -> dict[str, Any]:
    """Per-topic volume and trend, and how many works combine each pair. ``n + n(n-1)/2`` requests."""
    chosen = _clean_terms(terms)
    current_year = (today or dt.date.today()).year
    date_filter = _from_date(from_year)
    if len(chosen) < 2:
        return {"terms": [], "pairs": [], "current_year": current_year}

    async def term_stats(http: httpx.AsyncClient, term: str) -> dict[str, Any]:
        page = await query_works(
            {"filter": f"title_and_abstract.search:{quote_phrase(term)}{date_filter}", "group_by": "publication_year"},
            client=http,
        )
        yearly: dict[int, int] = {}
        for group in page.groups:
            try:
                yearly[int(str(group.get("key")))] = int(group.get("count") or 0)
            except ValueError:
                continue
        series = [{"year": y, "count": yearly.get(y, 0)} for y in range(current_year - 9, current_year + 1)]
        return {"term": term, "total": page.count, "trend": trend(yearly, current_year), "series": series}

    async def pair_stats(http: httpx.AsyncClient, a: str, b: str) -> dict[str, Any]:
        page = await query_works(
            {
                "filter": f"title_and_abstract.search:{quote_phrase(a)} AND {quote_phrase(b)}{date_filter}",
                "per-page": "3",  # most relevant first: the works that really combine both
                "select": "id,doi,display_name,publication_year,cited_by_count",
            },
            client=http,
        )
        examples = [w for w in (parse_work(item) for item in page.results) if w]
        return {
            "a": a,
            "b": b,
            "count": page.count,
            "examples": [
                {"id": w["id"], "title": w["title"], "year": w["year"], "url": w["url"], "doi": w["doi"]}
                for w in examples
            ],
        }

    pairs_wanted = [(a, b) for i, a in enumerate(chosen) for b in chosen[i + 1 :]]
    limiter = asyncio.Semaphore(4)

    async def limited(coro):
        async with limiter:
            return await coro

    async with http_client(client, TIMEOUT_SEC) as http:
        stats = await asyncio.gather(*(limited(term_stats(http, t)) for t in chosen))
        pair_rows = await asyncio.gather(*(limited(pair_stats(http, a, b)) for a, b in pairs_wanted))

    totals = {s["term"]: s["total"] for s in stats}
    for row in pair_rows:
        smaller = min(totals[row["a"]], totals[row["b"]])
        row["share"] = round(row["count"] / smaller, 4) if smaller else 0.0
        row["level"] = pair_level(row["count"], smaller)
    order = {"rare": 0, "emerging": 1, "common": 2}
    pair_rows.sort(key=lambda r: (order[r["level"]], r["share"]))
    return {"terms": stats, "pairs": pair_rows, "current_year": current_year}


# --- 3. reference health ------------------------------------------------------------------------


def age_profile(entries: list[BibEntryIds], current_year: int) -> dict[str, Any]:
    years = sorted(e.year for e in entries if e.year and e.year <= current_year + 1)
    if not years:
        return {
            "with_year": 0,
            "median_year": None,
            "newest": None,
            "oldest": None,
            "recent_share": 0.0,
            "old_share": 0.0,
        }
    return {
        "with_year": len(years),
        "median_year": int(statistics.median(years)),
        "newest": years[-1],
        "oldest": years[0],
        "recent_share": round(sum(1 for y in years if y >= current_year - 4) / len(years), 3),
        "old_share": round(sum(1 for y in years if y < current_year - 15) / len(years), 3),
    }


async def reference_health(
    records: list[dict[str, Any]],
    *,
    today: dt.date | None = None,
    client: httpx.AsyncClient | None = None,
) -> dict[str, Any]:
    """Retractions, preprints now published, and works your references point to that you do not cite.

    At most 3 DOI batches + 5 title lookups (entries without a DOI / arXiv ID, the DOI found is
    offered back) + 1 lookup of shared references + 1 search of recent citing works.
    """
    current_year = (today or dt.date.today()).year
    bib = BibIndex.build(records)
    checkable = [e for e in bib.entries if e.lookup_doi][:REFERENCE_MAX_ENTRIES]
    checked_keys = {e.key for e in checkable}

    found: dict[str, dict[str, Any]] = {}  # cite key → parsed work
    by_request_doi = {e.lookup_doi: e.key for e in checkable}
    async with http_client(client, TIMEOUT_SEC) as http:
        for start in range(0, len(checkable), MAX_FILTER_VALUES):
            batch = checkable[start : start + MAX_FILTER_VALUES]
            page = await query_works(
                {
                    "filter": "doi:" + "|".join(e.lookup_doi for e in batch),
                    "per-page": str(MAX_FILTER_VALUES),
                    "select": WORK_FIELDS + ",referenced_works",
                },
                client=http,
            )
            for work in (parse_work(item) for item in page.results):
                if not work:
                    continue
                arxiv_doi = f"10.48550/arxiv.{work['arxiv_id']}".lower() if work["arxiv_id"] else ""
                key = by_request_doi.get(work["doi"]) or by_request_doi.get(arxiv_doi)
                if key and key not in found:
                    found[key] = work

        matched_by = dict.fromkeys(found, "doi")
        untitled = [e for e in bib.entries if not e.lookup_doi and len(e.title.split()) >= 3][:TITLE_LOOKUP_MAX]
        limiter = asyncio.Semaphore(4)

        async def by_title(entry: BibEntryIds) -> tuple[str, dict[str, Any] | None]:
            async with limiter:
                return entry.key, await _find_by_title(http, entry)

        for key, work in await asyncio.gather(*(by_title(e) for e in untitled)):
            if work:
                found[key] = work
                matched_by[key] = "title"
        title_checked = {e.key for e in untitled}

        my_ids = {w["id"] for w in found.values()}
        foundational = await _shared_references(http, found, my_ids, bib)
        building_on = await _recent_citing(http, found, my_ids, bib, current_year)

    entries_out: list[dict[str, Any]] = []
    for entry in bib.entries:
        work = found.get(entry.key)
        status = (
            "found"
            if work
            else "not_found"
            if entry.key in checked_keys or entry.key in title_checked
            else "not_checked"
            if entry.lookup_doi
            else "no_identifier"
        )
        row: dict[str, Any] = {
            "key": entry.key,
            "title": entry.title,
            "year": entry.year,
            "status": status,
            "is_retracted": bool(work and work["is_retracted"]),
            "cited_by_count": work["cited_by_count"] if work else None,
            "openalex_id": work["id"] if work else "",
            "oa_url": work["oa_url"] if work else "",
            "published_version": None,
            "matched_by": matched_by.get(entry.key, ""),
            # A DOI OpenAlex has for an entry that was matched by its title (the .bib has none).
            "doi_suggestion": work["doi"]
            if work and matched_by.get(entry.key) == "title" and not work["doi"].startswith("10.48550/")
            else "",
        }
        if work and entry.is_preprint and work["type"] != "preprint" and work["venue_type"] != "repository":
            # OpenAlex merges an arXiv preprint with its journal/proceedings version.
            doi = work["doi"] if not work["doi"].startswith("10.48550/") else ""
            if doi or work["venue"]:
                row["published_version"] = {"doi": doi, "venue": work["venue"], "year": work["year"]}
        entries_out.append(row)

    severity = {"found": 2, "not_found": 1, "no_identifier": 0, "not_checked": 0}
    entries_out.sort(
        key=lambda r: (not r["is_retracted"], r["published_version"] is None, -severity[r["status"]], r["key"])
    )
    return {
        "total": len(bib.entries),
        "checked": len(checkable) + len(title_checked),
        "found": len(found),
        "retracted": sum(1 for r in entries_out if r["is_retracted"]),
        "published_versions": sum(1 for r in entries_out if r["published_version"]),
        "age": age_profile(bib.entries, current_year),
        "entries": entries_out,
        "foundational": foundational,
        "building_on": building_on,
    }


async def _find_by_title(http: httpx.AsyncClient, entry: BibEntryIds) -> dict[str, Any] | None:
    """The OpenAlex work whose title matches the entry's (and whose year is within one), or None."""
    page = await query_works(
        {
            "filter": f"title.search:{plain_query(entry.title)[:200]}",
            "per-page": "3",
            "select": WORK_FIELDS + ",referenced_works",
        },
        client=http,
    )
    candidates = [
        w
        for w in (parse_work(item) for item in page.results)
        if w and not (entry.year and w["year"] and abs(entry.year - w["year"]) > 1)
    ]
    # An exact (normalized) title beats a fuzzy one: "Attention is not all you need" is a fuzzy
    # match for "Attention is all you need" and must not win when the real paper is also listed.
    wanted = normalize_title(entry.title)
    exact = [w for w in candidates if normalize_title(w["title"]) == wanted]
    fuzzy = [w for w in candidates if titles_match(entry.title, w["title"])]
    return (exact or fuzzy or [None])[0]


async def _shared_references(
    http: httpx.AsyncClient, found: dict[str, dict[str, Any]], my_ids: set[str], bib: BibIndex
) -> list[dict[str, Any]]:
    """Works cited by at least two of your references that you do not cite yourself (bibliographic coupling)."""
    if len(found) < 2:
        return []
    counts: Counter[str] = Counter()
    for work in found.values():
        counts.update(set(work["referenced_works"]) - my_ids)
    top = [(wid, n) for wid, n in counts.most_common(SUGGESTION_LIMIT * 2) if n >= 2]
    if not top:
        return []
    page = await query_works(
        {"filter": "openalex:" + "|".join(wid for wid, _ in top), "per-page": str(len(top)), "select": WORK_FIELDS},
        client=http,
    )
    shared_by = dict(top)
    out = []
    for work in (parse_work(item) for item in page.results):
        if not work or work["id"] not in shared_by or bib.match(work):
            continue
        out.append(_public(work, shared_by=shared_by[work["id"]]))
    out.sort(key=lambda w: (-w["shared_by"], -w["cited_by_count"]))
    return out[:SUGGESTION_LIMIT]


async def _recent_citing(
    http: httpx.AsyncClient,
    found: dict[str, dict[str, Any]],
    my_ids: set[str],
    bib: BibIndex,
    current_year: int,
) -> list[dict[str, Any]]:
    """Recent works (last 3 years) that cite at least two of your references: the newest related literature.

    Ranked by coupling strength, not raw popularity: the shared references divided by the geometric
    mean of the two reference lists, so a survey citing 300 papers (two of them yours) ranks below a
    focused paper citing 30 (two of them yours). Without this, every list is GPT-4 and Llama.
    """
    if len(found) < 2:
        return []
    ids = sorted(my_ids)[:MAX_FILTER_VALUES]
    page = await query_works(
        {
            "filter": f"cites:{'|'.join(ids)},from_publication_date:{current_year - 3}-01-01",
            "per-page": "100",
            "sort": "cited_by_count:desc",
            "select": WORK_FIELDS + ",referenced_works",
        },
        client=http,
    )
    scored = []
    for work in (parse_work(item) for item in page.results):
        if not work or work["id"] in my_ids or bib.match(work):
            continue
        overlap = len(set(work["referenced_works"]) & my_ids)
        if overlap < 2:
            continue
        strength = overlap / math.sqrt(max(len(work["referenced_works"]), 1) * len(my_ids))
        scored.append((strength, work["cited_by_count"], _public(work, shared_by=overlap)))
    scored.sort(key=lambda item: (-item[0], -item[1]))
    return [work for _s, _c, work in scored[:SUGGESTION_LIMIT]]


# --- 4. citations for one claim ----------------------------------------------------------------

CITE_MIN_WORDS = 4


async def cite_suggestions(
    sentence: str,
    context: str,
    records: list[dict[str, Any]],
    *,
    from_year: int | None = None,
    limit: int = 10,
    client: httpx.AsyncClient | None = None,
) -> dict[str, Any]:
    """Papers that could support ``sentence``, ranked by overlap with it (and lightly its paragraph).

    One OpenAlex request. Retracted works are left out: a claim should not rest on one. Works the
    .bib already has are marked, so the author can cite them without adding anything.
    """
    terms = claim_terms(sentence)
    query = plain_query(" ".join(terms))
    if not query:
        return {"query": "", "terms": [], "total": 0, "works": []}
    params = {"search": query, "per-page": "25", "select": WORK_FIELDS}
    if from_year:
        params["filter"] = _from_date(from_year).lstrip(",")
    page = await query_works(params, client=client)
    works = [w for w in (parse_work(item) for item in page.results) if w and not w["is_retracted"]]

    claim = profile(sentence, weight=3)
    profile(context, into=claim)
    candidates = []
    for work in works:
        prof = profile(work["title"], weight=2)
        profile(work.get("abstract") or "", into=prof)
        candidates.append(prof)
    similarities = compare(claim, candidates)
    bib = BibIndex.build(records)
    ranked = [
        _public(
            work,
            similarity=sim.score,
            shared_terms=sim.shared,
            has_abstract=bool(work.get("abstract")),
            in_bib_key=bib.match(work),
        )
        for work, sim in zip(works, similarities, strict=True)
        if sim.score > 0
    ]
    ranked.sort(key=lambda w: (w["similarity"], w["cited_by_count"]), reverse=True)
    return {"query": query, "terms": terms, "total": page.count, "works": ranked[: max(1, min(limit, 25))]}


# --- 5. where to submit (publisher-neutral journal finder) -------------------------------------

JOURNAL_POOL = 100  # closest works read to rank venues (one request)
JOURNAL_DEFAULT_YEARS = 5
VENUE_TYPES = ("journal", "conference", "book series")
SOURCE_FIELDS = (
    "id,display_name,type,host_organization_name,issn_l,homepage_url,is_oa,is_in_doaj,is_core,"
    "apc_usd,summary_stats,works_count"
)


def _venue_key(name: str) -> str:
    return " ".join(re.sub(r"[^a-z0-9]+", " ", latex_to_text(name).lower()).split())


async def find_journals(
    manuscript: Manuscript,
    records: list[dict[str, Any]],
    *,
    query: str = "",
    from_year: int | None = None,
    limit: int = 12,
    today: dt.date | None = None,
    client: httpx.AsyncClient | None = None,
) -> dict[str, Any]:
    """Journals and conferences that publish work like the manuscript, from every publisher.

    Reads the ``JOURNAL_POOL`` works closest to the manuscript (recent years by default), scores
    each venue by the summed title/abstract overlap of its works there, then fetches the venues'
    facts (APC, DOAJ, h-index, 2-year mean citedness, homepage) in one more request.
    """
    search = related_query(manuscript, query)
    year = from_year or (today or dt.date.today()).year - JOURNAL_DEFAULT_YEARS
    if not search:
        return {"query": "", "from_year": year, "pool": 0, "venues": []}
    page = await query_works(
        {
            "search": search,
            "filter": f"from_publication_date:{year}-01-01",
            "per-page": str(JOURNAL_POOL),
            "select": "id,doi,display_name,publication_year,cited_by_count,primary_location,ids,type,"
            "is_retracted,abstract_inverted_index",
        },
        client=client,
    )
    works = [w for w in (parse_work(item) for item in page.results) if w and w["venue_id"]]
    works = [w for w in works if w["venue_type"] in VENUE_TYPES]

    mine = profile(manuscript.title, weight=2)
    profile(manuscript.abstract, into=mine)
    profile(" ".join(manuscript.keywords), into=mine)
    candidates = []
    for work in works:
        prof = profile(work["title"], weight=2)
        profile(work.get("abstract") or "", into=prof)
        candidates.append(prof)
    similarities = compare(mine, candidates) if works else []

    venues: dict[str, dict[str, Any]] = {}
    for work, sim in zip(works, similarities, strict=True):
        slot = venues.setdefault(work["venue_id"], {"fit": 0.0, "matched": 0, "examples": []})
        # A venue that published nothing like the manuscript still counts a little (it came up).
        slot["fit"] += max(sim.score, 0.01)
        slot["matched"] += 1
        slot["examples"].append(
            {
                "id": work["id"],
                "title": work["title"],
                "year": work["year"],
                "url": work["url"],
                "similarity": sim.score,
            }
        )
    ranked = sorted(venues.items(), key=lambda item: -item[1]["fit"])[: max(1, min(limit, 25))]
    if not ranked:
        return {"query": search, "from_year": year, "pool": len(works), "venues": []}

    sources = await query_sources(
        {"filter": "openalex:" + "|".join(vid for vid, _ in ranked), "per-page": "50", "select": SOURCE_FIELDS},
        client=client,
    )
    facts = {s["id"]: s for s in (parse_source(item) for item in sources.results) if s}
    cited_venues = Counter(
        _venue_key(str((r.get("fields") or {}).get(name) or ""))
        for r in records
        for name in ("journal", "booktitle")
        if (r.get("fields") or {}).get(name)
    )
    top_fit = ranked[0][1]["fit"] or 1.0
    out = []
    for venue_id, slot in ranked:
        fact = facts.get(venue_id)
        if not fact:
            continue
        examples = sorted(slot["examples"], key=lambda e: -e["similarity"])[:3]
        out.append(
            {
                **fact,
                "fit": round(slot["fit"] / top_fit, 3),
                "matched": slot["matched"],
                "cited_in_bib": cited_venues.get(_venue_key(fact["name"]), 0),
                "examples": examples,
            }
        )
    return {"query": search, "from_year": year, "pool": len(works), "venues": out}


# --- 6. new papers since the last check --------------------------------------------------------

WATCH_MAX_SEEN = 500
WATCH_LIMIT = 10


async def watch_related(
    manuscript: Manuscript,
    records: list[dict[str, Any]],
    *,
    since: dt.date,
    seen_ids: list[str],
    query: str = "",
    client: httpx.AsyncClient | None = None,
) -> dict[str, Any]:
    """Papers published since ``since`` that are close to the manuscript and not seen before.

    One request: the same search as related work, limited to the new publication window. Works
    already shown (``seen_ids``), retracted works and works with no overlap are left out.
    """
    search = related_query(manuscript, query)
    if not search:
        return {"query": "", "since": since.isoformat(), "total": 0, "works": []}
    page = await query_works(
        {
            "search": search,
            "filter": f"from_publication_date:{since.isoformat()}",
            "per-page": "50",
            "select": WORK_FIELDS,
        },
        client=client,
    )
    if manuscript.empty:  # only a typed query: rank against it instead of an empty profile
        manuscript = Manuscript(title=search)
    seen = set(seen_ids[:WATCH_MAX_SEEN])
    works = [
        w for w in (parse_work(item) for item in page.results) if w and w["id"] not in seen and not w["is_retracted"]
    ]
    ranked = [w for w in rank_against_manuscript(manuscript, works, records) if w["similarity"] > 0]
    return {"query": search, "since": since.isoformat(), "total": page.count, "works": ranked[:WATCH_LIMIT]}
