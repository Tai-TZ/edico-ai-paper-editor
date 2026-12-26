from __future__ import annotations

import uuid
from collections.abc import Collection
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session, load_only

from src.db.models import AiSession, Paper, PaperStatus, TaskType
from src.services.paper_assets import add_assets, change_assets, merge_metadata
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


def _changed_files(paper: Paper, incoming: list[dict], removed: set[str], main: str) -> list[dict]:
    stored = [item for item in (paper.metadata_ or {}).get("files") or [] if isinstance(item, dict)]
    if not stored and paper.raw_latex:  # a list without the main file would hide the text
        stored = [{"path": main, "content": paper.raw_latex}]
    return _merge_files([item for item in stored if item.get("path") not in removed], incoming)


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


class MainFileRemovedError(Exception):
    """A change would leave the paper without its main file."""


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
    removed_files: Collection[str] = (),
    asset_changes: Collection[tuple[str, str | None]] = (),
    expected_version: int | None = None,
) -> Paper:
    """Write an update the caller is already allowed to make. A content change (latex or files)
    bumps ``version``; with ``expected_version`` it must still match (else
    ``PaperVersionConflictError``), so two collaborators cannot overwrite each other silently.
    A path in both ``removed_files`` and ``metadata["files"]`` is replaced."""
    incoming = (metadata or {}).get("files")
    changes_files = bool(removed_files) or (isinstance(incoming, list) and bool(incoming))
    content_change = latex is not None or changes_files
    if content_change and expected_version is not None and expected_version != (paper.version or 0):
        raise PaperVersionConflictError(paper.version or 0)

    after = None
    if changes_files:
        removed = {path.strip() for path in removed_files}
        main = str((metadata or {}).get("mainFile") or (paper.metadata_ or {}).get("mainFile") or "main.tex")
        files = _changed_files(paper, incoming or [], removed, main)
        if main in removed and not any(item["path"] == main for item in files):
            raise MainFileRemovedError
        metadata = {**(metadata or {}), "files": files}
        after = {item["path"]: str(item.get("content") or "") for item in files}
    if content_change:
        # Keep the text as it was before this editing spell (document history).
        from src.services.snapshot_service import checkpoint_before_change

        checkpoint_before_change(db, paper, after)

    if name is not None:
        paper.title = name
    if latex is not None:
        paper.raw_latex = latex
    if metadata is not None:
        merge_metadata(db, paper, metadata)
        if latex is None and "mainFile" in metadata:  # ``raw_latex`` is the main file's text
            for item in _changed_files(paper, [], set(), ""):
                if item["path"] == metadata["mainFile"]:
                    paper.raw_latex = str(item.get("content") or "")
    if asset_changes:
        change_assets(db, paper, asset_changes)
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
