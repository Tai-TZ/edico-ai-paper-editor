"""Document history: list, save, read, name and delete versions of a paper. Rules in
``snapshot_service``; restoring happens in the editor as pending edits (Accept/Reject)."""

from __future__ import annotations

import asyncio
import base64
import logging
import re
import subprocess
import uuid
from functools import partial
from typing import Literal
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy.orm import Session

from src.api.deps import get_current_user, get_db_session
from src.db.models import Paper, User
from src.models.snapshot_schemas import (
    SnapshotCreate,
    SnapshotDetail,
    SnapshotsResponse,
    SnapshotSummary,
    SnapshotUpdate,
)
from src.services import snapshot_service as history
from src.services.changes_export import ChangesError, compile_request, marked_up_source
from src.services.compile_policy import CompileRateLimitedError, check_compile_rate_limit
from src.services.latex_compile import compile_latex
from src.services.paper_access import PaperAccess, PaperAccessError, Role, require_paper
from src.services.paper_assets import load_assets
from src.services.rate_window import RateLimitedError, SlidingWindow

router = APIRouter(tags=["history"])
logger = logging.getLogger(__name__)

_CHANGES_PER_USER = SlidingWindow(limit=10, window_sec=60.0)


def _uuid(value: str, what: str) -> uuid.UUID:
    try:
        return uuid.UUID(value)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=f"Invalid {what} id.") from e


def _access(db: Session, user: User, paper_id: str, minimum: Role) -> PaperAccess:
    try:
        return require_paper(db, user.id, _uuid(paper_id, "paper"), minimum, light=True)
    except PaperAccessError as e:
        raise HTTPException(status_code=e.status, detail=e.detail) from e


def _fail(e: history.SnapshotError) -> HTTPException:
    return HTTPException(status_code=e.status, detail=e.code)


@router.get("/papers/{paper_id}/snapshots", response_model=SnapshotsResponse)
def read_snapshots(paper_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db_session)):
    """Every saved version, newest first (no file contents)."""
    access = _access(db, user, paper_id, "viewer")
    return SnapshotsResponse(
        snapshots=history.list_snapshots(db, access),
        can_save=access.at_least("editor"),
        can_delete=access.role == "owner",
    )


@router.post("/papers/{paper_id}/snapshots", response_model=SnapshotSummary, status_code=201)
def save_snapshot(
    paper_id: str,
    body: SnapshotCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db_session),
):
    access = _access(db, user, paper_id, "editor")
    try:
        return history.create_snapshot(db, access, user, body.label)
    except history.SnapshotError as e:
        raise _fail(e) from e


@router.get("/papers/{paper_id}/snapshots/{snapshot_id}", response_model=SnapshotDetail)
def read_snapshot(
    paper_id: str, snapshot_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db_session)
):
    access = _access(db, user, paper_id, "viewer")
    try:
        return history.get_snapshot(db, access, _uuid(snapshot_id, "version"))
    except history.SnapshotError as e:
        raise _fail(e) from e


@router.patch("/papers/{paper_id}/snapshots/{snapshot_id}", response_model=SnapshotSummary)
def name_snapshot(
    paper_id: str,
    snapshot_id: str,
    body: SnapshotUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db_session),
):
    access = _access(db, user, paper_id, "editor")
    try:
        return history.rename_snapshot(db, access, _uuid(snapshot_id, "version"), body.label)
    except history.SnapshotError as e:
        raise _fail(e) from e


@router.delete("/papers/{paper_id}/snapshots/{snapshot_id}", status_code=204)
def remove_snapshot(
    paper_id: str, snapshot_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db_session)
):
    """Deleting history is the owner's call."""
    access = _access(db, user, paper_id, "owner")
    try:
        history.delete_snapshot(db, access, _uuid(snapshot_id, "version"))
    except history.SnapshotError as e:
        raise _fail(e) from e
    return Response(status_code=204)


def _read_both_sides(db: Session, user: User, paper_id: str, snapshot_id: str) -> tuple[Paper, list, list, str]:
    """The paper, the files of the version, and the paper's files now with the main one."""
    access = _access(db, user, paper_id, "viewer")
    try:
        old = history.get_snapshot(db, access, _uuid(snapshot_id, "version"))
    except history.SnapshotError as e:
        raise _fail(e) from e
    return access.paper, old["files"], *history.paper_text_files(access.paper)


def _changes_filename(title: str, ext: str) -> str:
    slug = re.sub(r"[^\w\- ]+", "", title, flags=re.UNICODE).strip().replace(" ", "-")[:80]
    return f"{slug or 'paper'}-changes.{ext}"


@router.get("/papers/{paper_id}/snapshots/{snapshot_id}/changes")
async def export_changes(
    paper_id: str,
    snapshot_id: str,
    format: Literal["pdf", "tex"] = Query(default="pdf"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db_session),
):
    """The saved paper marked up against a version (latexdiff), as a PDF or its ``.tex`` source:
    the "changes highlighted" copy journals ask for with a revision."""
    paper, old_files, files, main = await asyncio.to_thread(_read_both_sides, db, user, paper_id, snapshot_id)
    try:
        _CHANGES_PER_USER.check(str(user.id))
        if format == "pdf":
            check_compile_rate_limit(f"user:{user.id}")
    except (RateLimitedError, CompileRateLimitedError) as e:
        raise HTTPException(status_code=429, detail="too_many_requests") from e

    try:
        source = await asyncio.to_thread(marked_up_source, old_files, files, main)
    except ChangesError as e:
        raise HTTPException(status_code=e.status, detail=e.code) from e

    title = paper.title or "paper"
    if format == "tex":
        name = _changes_filename(title, "tex")
        return Response(
            content=source.latex.encode("utf-8"),
            media_type="application/x-tex; charset=utf-8",
            headers={
                "Content-Disposition": f"attachment; filename=\"paper-changes.tex\"; filename*=UTF-8''{quote(name)}"
            },
        )

    compiler = str((paper.metadata_ or {}).get("compiler") or "auto")
    images = await asyncio.to_thread(load_assets, db, paper)
    request = compile_request(source, files, images, compiler)
    try:
        result = await asyncio.to_thread(partial(compile_latex, request, owner_key=f"user:{user.id}"))
    except subprocess.TimeoutExpired as e:
        raise HTTPException(status_code=504, detail="changes_compile_timeout") from e
    except Exception as e:
        logger.exception("Compiling the marked-up copy failed")
        raise HTTPException(status_code=422, detail="changes_compile_failed") from e
    if not result.success or not result.pdf_base64:
        raise HTTPException(status_code=422, detail="changes_compile_failed")
    name = _changes_filename(title, "pdf")
    return Response(
        content=base64.b64decode(result.pdf_base64),
        media_type="application/pdf",
        headers={"Content-Disposition": f"attachment; filename=\"paper-changes.pdf\"; filename*=UTF-8''{quote(name)}"},
    )


def reset_changes_limits() -> None:
    _CHANGES_PER_USER.reset()
