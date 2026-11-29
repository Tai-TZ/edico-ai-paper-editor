"""OpenAlex works API for the research assistant: one fixed host, cached, budget-aware.

OpenAlex without an API key shares a small daily budget per IP (about a hundred list requests), so
every request here is cached in-process for a few hours and each feature caps how many it makes.
Set ``OPENALEX_API_KEY`` for a per-key budget. Failures raise ``ResearchUnavailableError``: the caller
reports "the literature service is unavailable" instead of showing an empty, misleading result.
"""

from __future__ import annotations

import re
import threading
import time
from collections import OrderedDict
from dataclasses import dataclass, field
from typing import Any

import httpx

from src.config import get_settings
from src.services.citations.openalex import normalize_doi, reconstruct_abstract

OPENALEX_WORKS_URL = "https://api.openalex.org/works"
OPENALEX_SOURCES_URL = "https://api.openalex.org/sources"
TIMEOUT_SEC = 12.0
CACHE_TTL_SEC = 6 * 3600
CACHE_MAX_ENTRIES = 512
MAX_FILTER_VALUES = 50  # OpenAlex OR-filter limit
MAX_ABSTRACT_CHARS = 4000

WORK_FIELDS = (
    "id,doi,display_name,publication_year,cited_by_count,authorships,primary_location,"
    "open_access,is_retracted,ids,type,topics,abstract_inverted_index"
)

_OPENALEX_ID_RE = re.compile(r"(?:https?://openalex\.org/)?([WS]\d{1,15})$")
_ARXIV_URL_RE = re.compile(r"arxiv\.org/abs/([^\s?#]{4,40})$", re.IGNORECASE)


class ResearchUnavailableError(Exception):
    """OpenAlex could not be reached, refused the request, or rate limited us."""

    def __init__(self, reason: str = "unavailable") -> None:
        super().__init__(reason)
        self.reason = reason  # "unavailable" | "rate_limited"


@dataclass
class WorksPage:
    count: int
    results: list[dict[str, Any]] = field(default_factory=list)
    groups: list[dict[str, Any]] = field(default_factory=list)


_cache: OrderedDict[tuple[tuple[str, str], ...], tuple[float, WorksPage]] = OrderedDict()
_cache_lock = threading.Lock()


def clear_research_cache() -> None:
    with _cache_lock:
        _cache.clear()


def _cache_get(key: tuple[tuple[str, str], ...]) -> WorksPage | None:
    with _cache_lock:
        hit = _cache.get(key)
        if hit is None:
            return None
        stored_at, page = hit
        if time.monotonic() - stored_at > CACHE_TTL_SEC:
            _cache.pop(key, None)
            return None
        _cache.move_to_end(key)
        return page


def _cache_put(key: tuple[tuple[str, str], ...], page: WorksPage) -> None:
    with _cache_lock:
        _cache[key] = (time.monotonic(), page)
        _cache.move_to_end(key)
        while len(_cache) > CACHE_MAX_ENTRIES:
            _cache.popitem(last=False)


def short_id(value: Any) -> str:
    match = _OPENALEX_ID_RE.search(str(value or "").strip())
    return match.group(1) if match else ""


def quote_phrase(text: str) -> str:
    """A search phrase as an OpenAlex quoted term (quotes and boolean syntax stripped from the input)."""
    cleaned = re.sub(r"[\"():|,!*]", " ", text or "")
    cleaned = re.sub(r"\b(?:AND|OR|NOT)\b", " ", cleaned)
    cleaned = " ".join(cleaned.split())[:120]
    return f'"{cleaned}"' if cleaned else ""


def plain_query(text: str) -> str:
    """Free text for ``title_and_abstract.search`` without filter syntax characters."""
    cleaned = re.sub(r"[\"():|,!*\\{}$~]", " ", text or "")
    cleaned = re.sub(r"\b(?:AND|OR|NOT)\b", " ", cleaned)
    return " ".join(cleaned.split())[:300]


async def query_works(params: dict[str, str], *, client: httpx.AsyncClient | None = None) -> WorksPage:
    """GET /works with ``params``; cached. Raises ``ResearchUnavailableError`` on any failure."""
    return await _query(OPENALEX_WORKS_URL, params, client)


async def query_sources(params: dict[str, str], *, client: httpx.AsyncClient | None = None) -> WorksPage:
    """GET /sources (journals, conferences) with ``params``; cached like ``query_works``."""
    return await _query(OPENALEX_SOURCES_URL, params, client)


async def _query(url: str, params: dict[str, str], client: httpx.AsyncClient | None) -> WorksPage:
    key = (("__url", url), *sorted(params.items()))
    cached = _cache_get(key)
    if cached is not None:
        return cached
    settings = get_settings()
    request_params = dict(params)
    contact = (settings.openalex_mailto or "").strip()
    if contact:
        request_params["mailto"] = contact
    api_key = (settings.openalex_api_key or "").strip()
    if api_key:
        request_params["api_key"] = api_key
    headers = {"User-Agent": "Edico/1.0 (research assistant)"}
    try:
        if client is not None:
            resp = await client.get(url, params=request_params, headers=headers, timeout=TIMEOUT_SEC)
        else:
            async with httpx.AsyncClient(timeout=TIMEOUT_SEC) as owned:
                resp = await owned.get(url, params=request_params, headers=headers)
    except httpx.HTTPError as exc:
        raise ResearchUnavailableError() from exc
    if resp.status_code == 429:
        raise ResearchUnavailableError("rate_limited")
    if resp.status_code != 200:
        raise ResearchUnavailableError()
    try:
        body = resp.json()
    except ValueError as exc:
        raise ResearchUnavailableError() from exc
    if not isinstance(body, dict):
        raise ResearchUnavailableError()
    meta = body.get("meta") if isinstance(body.get("meta"), dict) else {}
    count = meta.get("count")
    results = body.get("results") if isinstance(body.get("results"), list) else []
    groups = body.get("group_by") if isinstance(body.get("group_by"), list) else []
    page = WorksPage(
        count=count if isinstance(count, int) and count >= 0 else len(results),
        results=[r for r in results if isinstance(r, dict)],
        groups=[g for g in groups if isinstance(g, dict)],
    )
    _cache_put(key, page)
    return page


def _http_url(value: Any) -> str:
    url = str(value or "").strip()
    return url if url.startswith(("https://", "http://")) and len(url) <= 1000 else ""


def arxiv_id_of(work: dict[str, Any]) -> str:
    ids = work.get("ids") if isinstance(work.get("ids"), dict) else {}
    match = _ARXIV_URL_RE.search(str(ids.get("arxiv") or ""))
    if match:
        return re.sub(r"v\d{1,3}$", "", match.group(1))
    doi = normalize_doi(str(work.get("doi") or ""))
    if doi.startswith("10.48550/arxiv."):
        return doi.removeprefix("10.48550/arxiv.")
    return ""


def parse_work(work: Any) -> dict[str, Any] | None:
    """One OpenAlex work → the flat shape the research endpoints return; ``None`` without a title."""
    if not isinstance(work, dict):
        return None
    title = " ".join(str(work.get("display_name") or work.get("title") or "").split())
    work_id = short_id(work.get("id"))
    if not title or not work_id:
        return None
    authors: list[str] = []
    authorships = work.get("authorships") if isinstance(work.get("authorships"), list) else []
    for authorship in authorships:
        author = authorship.get("author") if isinstance(authorship, dict) else None
        name = str((author or {}).get("display_name") or "").strip()
        if name:
            authors.append(name)
    location = work.get("primary_location") if isinstance(work.get("primary_location"), dict) else {}
    source = location.get("source") if isinstance(location.get("source"), dict) else {}
    open_access = work.get("open_access") if isinstance(work.get("open_access"), dict) else {}
    topics = work.get("topics") if isinstance(work.get("topics"), list) else []
    doi = normalize_doi(str(work.get("doi") or ""))
    year = work.get("publication_year")
    cited = work.get("cited_by_count")
    return {
        "id": work_id,
        "title": title[:500],
        "year": year if isinstance(year, int) else None,
        "authors": authors[:6],
        "author_count": len(authors),
        "venue": str(source.get("display_name") or "").strip()[:200],
        "venue_id": short_id(source.get("id")),
        "venue_type": str(source.get("type") or "")[:40],
        "venue_is_oa": bool(source.get("is_oa")),
        "venue_in_doaj": bool(source.get("is_in_doaj")),
        "doi": doi,
        "arxiv_id": arxiv_id_of(work),
        "type": str(work.get("type") or "")[:40],
        "cited_by_count": cited if isinstance(cited, int) else 0,
        "is_retracted": bool(work.get("is_retracted")),
        "oa_url": _http_url(open_access.get("oa_url")),
        "url": f"https://doi.org/{doi}" if doi else f"https://openalex.org/{work_id}",
        "topics": [
            str(t.get("display_name") or "").strip()
            for t in topics[:3]
            if isinstance(t, dict) and t.get("display_name")
        ],
        "abstract": reconstruct_abstract(work.get("abstract_inverted_index"))[:MAX_ABSTRACT_CHARS],
        "referenced_works": [
            ref for ref in (short_id(r) for r in (work.get("referenced_works") or [])) if ref.startswith("W")
        ],
    }


def _number(value: Any) -> float | None:
    return float(value) if isinstance(value, int | float) and not isinstance(value, bool) else None


def parse_source(source: Any) -> dict[str, Any] | None:
    """One OpenAlex source (journal / conference) → the venue facts the journal finder shows."""
    if not isinstance(source, dict):
        return None
    source_id = short_id(source.get("id"))
    name = " ".join(str(source.get("display_name") or "").split())
    if not source_id or not name:
        return None
    stats = source.get("summary_stats") if isinstance(source.get("summary_stats"), dict) else {}
    apc = _number(source.get("apc_usd"))
    h_index = _number(stats.get("h_index"))
    works = _number(source.get("works_count"))
    citedness = _number(stats.get("2yr_mean_citedness"))
    return {
        "id": source_id,
        "name": name[:300],
        "type": str(source.get("type") or "")[:40],
        "publisher": " ".join(str(source.get("host_organization_name") or "").split())[:200],
        "issn": str(source.get("issn_l") or "")[:20],
        "homepage": _http_url(source.get("homepage_url")),
        "is_oa": bool(source.get("is_oa")),
        "in_doaj": bool(source.get("is_in_doaj")),
        "is_core": bool(source.get("is_core")),
        "apc_usd": int(apc) if apc is not None else None,
        "h_index": int(h_index) if h_index is not None else None,
        "mean_citedness_2yr": round(citedness, 2) if citedness is not None else None,
        "works_count": int(works) if works is not None else None,
    }
