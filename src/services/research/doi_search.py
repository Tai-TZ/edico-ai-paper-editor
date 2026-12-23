"""Keyword search on Crossref and arXiv, returning DOIs only.

The stand-in for OpenAlex search, which can refuse requests without an API key when it is busy
(looking works up by DOI there still answers). Both registries are free and need no key. Only the
ranking comes from here: titles, abstracts and retractions still come from the OpenAlex record.
"""

from __future__ import annotations

import asyncio
import logging
import re
import time

import httpx

from src.services.citations.openalex import http_client
from src.services.research.text_similarity import STOPWORDS

logger = logging.getLogger(__name__)

CROSSREF_URL = "https://api.crossref.org/works"
ARXIV_URL = "https://export.arxiv.org/api/query"
TIMEOUT_SEC = 15.0
CROSSREF_BUDGET_SEC = 20.0  # for all of a question's searches together
PER_QUERY = 12
ARXIV_MAX_WORDS = 6
# Published work only: the preprints Crossref lists are mostly unreviewed uploads nobody cites yet.
CROSSREF_TYPES = "type:journal-article,type:proceedings-article,type:book-chapter"

_HEADERS = {"User-Agent": "Edico/1.0 (research assistant)"}
_ARXIV_ENTRY_ID_RE = re.compile(r"<id>\s{0,5}https?://arxiv\.org/abs/([^\s<]{4,40})\s{0,5}</id>")
_VERSION_RE = re.compile(r"v\d{1,3}$")
_QUERY_WORD_RE = re.compile(r"[A-Za-z0-9][A-Za-z0-9-]{1,40}")


def _reason(exc: Exception) -> str:
    return f"HTTP {exc.response.status_code}" if isinstance(exc, httpx.HTTPStatusError) else type(exc).__name__


async def _crossref(http: httpx.AsyncClient, query: str, from_year: int | None, mailto: str) -> list[str]:
    params = {
        "query.bibliographic": query,
        "filter": CROSSREF_TYPES + (f",from-pub-date:{from_year}" if from_year else ""),
        "rows": str(PER_QUERY),
        "select": "DOI",
    }
    if mailto:
        params["mailto"] = mailto
    resp = await http.get(CROSSREF_URL, params=params, headers=_HEADERS)
    resp.raise_for_status()
    body = resp.json()
    message = body.get("message") if isinstance(body, dict) else None
    items = message.get("items") if isinstance(message, dict) else None
    return [str(i["DOI"]).lower() for i in items or [] if isinstance(i, dict) and i.get("DOI")]


async def _crossref_in_turn(
    http: httpx.AsyncClient, queries: list[str], from_year: int | None, mailto: str, budget_sec: float
) -> list[list[str]]:
    """One ranking per answered query. Crossref refuses parallel searches from callers without a contact."""
    rankings: list[list[str]] = []
    deadline = time.monotonic() + budget_sec
    for query in queries:
        left = deadline - time.monotonic()
        if left <= 0:
            break
        try:
            rankings.append(await asyncio.wait_for(_crossref(http, query, from_year, mailto), timeout=left))
        except (httpx.HTTPError, ValueError, TimeoutError) as exc:
            logger.warning("Crossref search failed: %s", _reason(exc))
    return rankings


async def _arxiv(http: httpx.AsyncClient, query: str, from_year: int | None) -> list[str]:
    words = [w for w in _QUERY_WORD_RE.findall(query) if w.lower() not in STOPWORDS][:ARXIV_MAX_WORDS]
    if not words:
        return []
    search = " AND ".join(f"all:{w}" for w in words)
    if from_year:
        search += f" AND submittedDate:[{from_year}01010000 TO 210001010000]"
    params = {"search_query": search, "max_results": str(PER_QUERY), "sortBy": "relevance"}
    resp = await http.get(ARXIV_URL, params=params, headers=_HEADERS)
    resp.raise_for_status()
    return [f"10.48550/arxiv.{_VERSION_RE.sub('', i)}".lower() for i in _ARXIV_ENTRY_ID_RE.findall(resp.text)]


async def _arxiv_or_none(http: httpx.AsyncClient, query: str, from_year: int | None) -> list[str] | None:
    try:
        return await _arxiv(http, query, from_year)
    except (httpx.HTTPError, ValueError) as exc:
        logger.warning("arXiv search failed: %s", _reason(exc))
        return None


async def search_dois(
    queries: list[str],
    *,
    from_year: int | None = None,
    mailto: str = "",
    budget_sec: float = CROSSREF_BUDGET_SEC,
    client: httpx.AsyncClient | None = None,
) -> list[list[str]] | None:
    """One ranked DOI list per search that answered, or ``None`` when no registry could be reached.

    arXiv asks for one request every three seconds, so it gets the first query only.
    """
    if not queries:
        return []
    async with http_client(client, TIMEOUT_SEC) as http:
        rankings, preprints = await asyncio.gather(
            _crossref_in_turn(http, queries, from_year, mailto, budget_sec),
            _arxiv_or_none(http, queries[0], from_year),
        )
    if preprints is not None:
        rankings.append(preprints)
    return rankings or None
