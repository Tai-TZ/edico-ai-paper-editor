"""Document history: list, save, read, name and delete versions of a paper. Rules in
``snapshot_service``; restoring happens in the editor as pending edits (Accept/Reject)."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.orm import Session

from src.api.deps import get_current_user, get_db_session
from src.db.models import User
from src.models.snapshot_schemas import (
    SnapshotCreate,
    SnapshotDetail,
    SnapshotsResponse,
    SnapshotSummary,
    SnapshotUpdate,
)
from src.services import snapshot_service as history
from src.services.paper_access import PaperAccess, PaperAccessError, Role, require_paper

router = APIRouter(tags=["history"])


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
