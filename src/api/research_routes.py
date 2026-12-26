"""Tools → Research: related work and overlap, topic landscape, reference health.

Read-only and LLM-free, except ``/draft`` (the Related Work draft of a ``/research`` report, metered like
any other model call). Every other endpoint contacts only ``api.openalex.org``; each run makes a small,
fixed number of requests, and a per-user sliding window keeps one account from spending the
server's shared OpenAlex budget (see ``src/services/research/openalex_api.py``).
"""

from __future__ import annotations

import asyncio
import contextlib
import logging
import threading
import time
import uuid

from fastapi import APIRouter, Depends, HTTPException, Request

from src.api.agent_deps import assert_paper_session_access, get_agent_user_id
from src.api.deps import get_current_user
from src.db.models import User
from src.models.research_schemas import (
    CiteSuggestionsRequest,
    CiteSuggestionsResponse,
    JournalFinderRequest,
    JournalFinderResponse,
    ReferenceGateRequest,
    ReferenceGateResponse,
    ResearchDraftRequest,
    ResearchDraftResponse,
    ResearchLandscapeRequest,
    ResearchLandscapeResponse,
    ResearchManuscript,
    ResearchReferencesRequest,
    ResearchReferencesResponse,
    ResearchRelatedRequest,
    ResearchRelatedResponse,
    ResearchWatchRequest,
    ResearchWatchResponse,
)
from src.services.llm_errors import friendly_llm_error
from src.services.parser.latex import parse_bib_records
from src.services.quota_policy import QuotaExceededError
from src.services.research.ask import StoppedError
from src.services.research.draft import DraftError, write_draft
from src.services.research.manuscript import extract_manuscript, plain_text
from src.services.research.openalex_api import ResearchUnavailableError
from src.services.research.reference_gate import reference_gate
from src.services.research.service import (
    CITE_MIN_WORDS,
    cite_suggestions,
    find_journals,
    find_related,
    reference_health,
    topic_landscape,
    watch_related,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/research", tags=["research"])

RATE_WINDOW_SEC = 600
RATE_LIMIT = 30  # runs per user per 10 minutes, across the three endpoints

_buckets: dict[str, list[float]] = {}
_lock = threading.Lock()


def reset_research_rate_limit() -> None:
    with _lock:
        _buckets.clear()


def _check_rate(user: User) -> None:
    now = time.monotonic()
    with _lock:
        bucket = _buckets.setdefault(str(user.id), [])
        bucket[:] = [t for t in bucket if now - t < RATE_WINDOW_SEC]
        if len(bucket) >= RATE_LIMIT:
            raise HTTPException(status_code=429, detail="research_rate_limited")
        bucket.append(now)


def _unavailable(exc: ResearchUnavailableError) -> HTTPException:
    if exc.reason == "rate_limited":
        return HTTPException(status_code=503, detail="openalex_rate_limited")
    return HTTPException(status_code=503, detail="openalex_unavailable")


@router.post("/related", response_model=ResearchRelatedResponse)
async def research_related(request: ResearchRelatedRequest, user: User = Depends(get_current_user)):
    """Closest published work to the manuscript's title/abstract, with overlap and venue counts."""
    manuscript = extract_manuscript(request.latex_content)
    if manuscript.empty and not request.query.strip():
        raise HTTPException(status_code=422, detail="no_title_or_abstract")
    _check_rate(user)
    try:
        result = await find_related(
            manuscript,
            parse_bib_records(request.bib_content),
            query=request.query,
            from_year=request.from_year,
            limit=request.limit,
        )
    except ResearchUnavailableError as exc:
        raise _unavailable(exc) from exc
    return ResearchRelatedResponse(
        manuscript=ResearchManuscript(
            title=manuscript.title, has_abstract=bool(manuscript.abstract), keywords=manuscript.keywords
        ),
        **result,
    )


@router.post("/landscape", response_model=ResearchLandscapeResponse)
async def research_landscape(request: ResearchLandscapeRequest, user: User = Depends(get_current_user)):
    """How much work exists on each topic, its trend, and how often each pair is studied together."""
    _check_rate(user)
    try:
        return await topic_landscape(request.terms, from_year=request.from_year)
    except ResearchUnavailableError as exc:
        raise _unavailable(exc) from exc


@router.post("/references", response_model=ResearchReferencesResponse)
async def research_references(request: ResearchReferencesRequest, user: User = Depends(get_current_user)):
    """Retractions, preprints with a published version, and related works your references share."""
    records = parse_bib_records(request.bib_content)
    if not records:
        raise HTTPException(status_code=422, detail="no_bib_entries")
    _check_rate(user)
    try:
        return await reference_health(records)
    except ResearchUnavailableError as exc:
        raise _unavailable(exc) from exc


@router.post("/reference-gate", response_model=ReferenceGateResponse)
async def research_reference_gate(request: ReferenceGateRequest, user: User = Depends(get_current_user)):
    """Before export: every cited key is in the .bib, exists in a registry, and is not retracted.

    Retractions come from OpenAlex; if it cannot be reached the existence check still runs and the
    response says ``retraction_checked: false`` instead of failing.
    """
    _check_rate(user)
    return await reference_gate(request.latex_content, request.bib_content)


@router.post("/cite-suggestions", response_model=CiteSuggestionsResponse)
async def research_cite_suggestions(request: CiteSuggestionsRequest, user: User = Depends(get_current_user)):
    """Papers that could support one selected claim; the author picks, the citation goes through a diff."""
    sentence = plain_text(request.sentence, 2000)
    if len(sentence.split()) < CITE_MIN_WORDS:
        raise HTTPException(status_code=422, detail="sentence_too_short")
    _check_rate(user)
    try:
        return await cite_suggestions(
            sentence,
            plain_text(request.context, 6000),
            parse_bib_records(request.bib_content),
            from_year=request.from_year,
            limit=request.limit,
        )
    except ResearchUnavailableError as exc:
        raise _unavailable(exc) from exc


@router.post("/journals", response_model=JournalFinderResponse)
async def research_journals(request: JournalFinderRequest, user: User = Depends(get_current_user)):
    """Where similar work is published, across publishers, with APC / DOAJ / citation facts."""
    manuscript = extract_manuscript(request.latex_content)
    if manuscript.empty and not request.query.strip():
        raise HTTPException(status_code=422, detail="no_title_or_abstract")
    _check_rate(user)
    try:
        return await find_journals(
            manuscript,
            parse_bib_records(request.bib_content),
            query=request.query,
            from_year=request.from_year,
            limit=request.limit,
        )
    except ResearchUnavailableError as exc:
        raise _unavailable(exc) from exc


@router.post("/watch", response_model=ResearchWatchResponse)
async def research_watch(request: ResearchWatchRequest, user: User = Depends(get_current_user)):
    """New papers close to the manuscript since the last check, minus the ones already seen."""
    manuscript = extract_manuscript(request.latex_content)
    if manuscript.empty and not request.query.strip():
        raise HTTPException(status_code=422, detail="no_title_or_abstract")
    _check_rate(user)
    try:
        return await watch_related(
            manuscript,
            parse_bib_records(request.bib_content),
            since=request.since,
            seen_ids=request.seen_ids,
            query=request.query,
        )
    except ResearchUnavailableError as exc:
        raise _unavailable(exc) from exc


_DRAFT_STATUS = {"draft_rate_limited": 429, "draft_timeout": 504}


@router.post("/draft", response_model=ResearchDraftResponse)
async def research_draft(
    request: ResearchDraftRequest,
    http_request: Request,
    user_id: uuid.UUID | None = Depends(get_agent_user_id),
):
    """Related Work text and .bib entries for the client to propose as edits; nothing is saved to the paper."""
    assert_paper_session_access(request.session_id, user_id, minimum="editor")
    gone = asyncio.Event()

    async def watch_disconnect() -> None:
        while not await http_request.is_disconnected():
            await asyncio.sleep(0.5)
        gone.set()

    watcher = asyncio.create_task(watch_disconnect())
    try:
        return await write_draft(request, user_id=user_id, cancelled=gone.is_set)
    except ResearchUnavailableError as exc:
        raise _unavailable(exc) from exc
    except QuotaExceededError as exc:
        raise HTTPException(status_code=429, detail=exc.text(request.locale)) from exc
    except DraftError as exc:
        raise HTTPException(status_code=_DRAFT_STATUS.get(exc.code, 422), detail=exc.code) from exc
    except StoppedError as exc:
        raise HTTPException(status_code=499, detail="client_closed_request") from exc
    except Exception as exc:
        logger.exception("research draft failed")
        raise HTTPException(
            status_code=502,
            detail={"code": "llm_error", "message": friendly_llm_error(exc, request.locale)},
        ) from exc
    finally:
        watcher.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await watcher
