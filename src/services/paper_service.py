from __future__ import annotations

import uuid
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session, load_only

from src.db.models import AiSession, Paper, PaperStatus, TaskType
from src.services.paper_assets import add_assets, merge_metadata
from src.services.usage_tracking import keep_usage_of


def _utcnow() -> datetime:
    return datetime.now(UTC)


def _ensure_ai_session(db: Session, paper: Paper) -> AiSession:
    if paper.ai_sessions:
        return paper.ai_sessions[-1]
    ai_session = AiSession(paper_id=paper.id, task_type=TaskType.CHAT)
    db.add(ai_session)
    db.flush()
    paper.ai_sessions.append(ai_session)
    return ai_session


def _merge_files(existing: list[dict], incoming: list[dict]) -> list[dict]:
    by_path: dict[str, dict] = {}
    for item in existing:
        path = str(item.get("path") or "").strip()
        if path:
            by_path[path] = dict(item)
    for item in incoming:
        path = str(item.get("path") or "").strip()
        if path:
            by_path[path] = dict(item)
    return list(by_path.values())


def list_papers(db: Session, user_id: uuid.UUID) -> list[Paper]:
    """List papers without loading heavy raw_latex / metadata columns."""
    return (
        db.query(Paper)
        .options(load_only(Paper.id, Paper.title, Paper.created_at, Paper.updated_at))
        .filter(Paper.user_id == user_id)
        .order_by(Paper.updated_at.desc())
        .all()
    )


def get_paper(db: Session, user_id: uuid.UUID, paper_id: uuid.UUID, *, for_update: bool = False) -> Paper | None:
    query = db.query(Paper).filter(Paper.id == paper_id, Paper.user_id == user_id)
    if for_update:
        query = query.with_for_update(key_share=True)
    return query.one_or_none()


def create_paper(
    db: Session,
    user_id: uuid.UUID,
    *,
    name: str = "Untitled",
    latex: str = "",
    metadata: dict | None = None,
) -> Paper:
    paper = Paper(user_id=user_id, title=name, raw_latex=latex, status=PaperStatus.DRAFT)
    db.add(paper)
    merge_metadata(db, paper, metadata or {})
    db.flush()
    _ensure_ai_session(db, paper)
    return paper


def saved_files(db: Session, paper_id: uuid.UUID) -> dict[str, str]:
    """The text of every file of a paper as last saved, without loading its images."""
    files = db.scalar(select(Paper.metadata_["files"]).where(Paper.id == paper_id))
    return {
        file["path"]: file["content"]
        for file in (files if isinstance(files, list) else [])
        if isinstance(file, dict) and isinstance(file.get("path"), str) and isinstance(file.get("content"), str)
    }


class PaperVersionConflictError(Exception):
    """A save of a shared paper started from an older version than the stored one."""

    def __init__(self, current: int) -> None:
        super().__init__(f"Paper changed since version {current}.")
        self.current = current


def apply_paper_update(
    db: Session,
    paper: Paper,
    *,
    name: str | None = None,
    latex: str | None = None,
    metadata: dict | None = None,
    assets: list[dict] | None = None,
    expected_version: int | None = None,
) -> Paper:
    """Write an update the caller is already allowed to make. A content change (latex or files)
    bumps ``version``; with ``expected_version`` it must still match (else
    ``PaperVersionConflictError``), so two collaborators cannot overwrite each other silently."""
    content_change = latex is not None or bool(isinstance(metadata, dict) and metadata.get("files"))
    if content_change and expected_version is not None and expected_version != (paper.version or 0):
        raise PaperVersionConflictError(paper.version or 0)
    if content_change:
        # Keep the text as it was before this editing spell (document history).
        from src.services.snapshot_service import checkpoint_before_change

        checkpoint_before_change(db, paper)

    if name is not None:
        paper.title = name
    if latex is not None:
        paper.raw_latex = latex
    if metadata is not None:
        files = metadata.get("files")
        if isinstance(files, list) and files:
            metadata = {**metadata, "files": _merge_files((paper.metadata_ or {}).get("files") or [], files)}
        merge_metadata(db, paper, metadata)
    if assets is not None:
        add_assets(db, paper, assets)
    if content_change:
        paper.version = (paper.version or 0) + 1

    paper.updated_at = _utcnow()
    db.flush()
    return paper


def delete_paper(db: Session, user_id: uuid.UUID, paper_id: uuid.UUID) -> bool:
    query = db.query(Paper).options(load_only(Paper.id))
    paper = query.filter(Paper.id == paper_id, Paper.user_id == user_id).one_or_none()
    if not paper:
        return False
    keep_usage_of(db, paper_id)
    db.delete(paper)
    db.flush()
    return True
