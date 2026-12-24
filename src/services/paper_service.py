from __future__ import annotations

import uuid
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session, load_only

from src.db.models import AiSession, Paper, PaperStatus, TaskType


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


def _merge_assets(existing: list[dict], incoming: list[dict]) -> list[dict]:
    merged = [dict(item) for item in existing]
    for asset in incoming:
        name = str(asset.get("name") or "").replace("\\", "/").replace("./", "").strip()
        if not name:
            continue
        idx = next(
            (
                i
                for i, item in enumerate(merged)
                if str(item.get("name", "")).replace("\\", "/").replace("./", "").strip().lower() == name.lower()
            ),
            -1,
        )
        row = {**asset, "name": name}
        if idx >= 0:
            merged[idx] = row
        else:
            merged.append(row)
    return merged


def list_papers(db: Session, user_id: uuid.UUID) -> list[Paper]:
    """List papers without loading heavy raw_latex / metadata columns."""
    return (
        db.query(Paper)
        .options(load_only(Paper.id, Paper.title, Paper.created_at, Paper.updated_at))
        .filter(Paper.user_id == user_id)
        .order_by(Paper.updated_at.desc())
        .all()
    )


def get_paper(db: Session, user_id: uuid.UUID, paper_id: uuid.UUID) -> Paper | None:
    return db.query(Paper).filter(Paper.id == paper_id, Paper.user_id == user_id).one_or_none()


def create_paper(
    db: Session,
    user_id: uuid.UUID,
    *,
    name: str = "Untitled",
    latex: str = "",
    metadata: dict | None = None,
) -> Paper:
    paper = Paper(
        user_id=user_id,
        title=name,
        raw_latex=latex,
        metadata_=metadata or {},
        status=PaperStatus.DRAFT,
    )
    db.add(paper)
    db.flush()
    _ensure_ai_session(db, paper)
    return paper


def update_paper(
    db: Session,
    user_id: uuid.UUID,
    paper_id: uuid.UUID,
    *,
    name: str | None = None,
    latex: str | None = None,
    metadata: dict | None = None,
    assets: list[dict] | None = None,
) -> Paper | None:
    paper = get_paper(db, user_id, paper_id)
    if not paper:
        return None
    return apply_paper_update(db, paper, name=name, latex=latex, metadata=metadata, assets=assets)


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
        merged = dict(paper.metadata_ or {})
        incoming_files = metadata.get("files")
        if isinstance(incoming_files, list) and incoming_files:
            merged["files"] = _merge_files(merged.get("files") or [], incoming_files)
            rest = {k: v for k, v in metadata.items() if k != "files"}
            merged.update(rest)
        else:
            merged.update(metadata)
        paper.metadata_ = merged
    if assets is not None:
        current = dict(paper.metadata_ or {})
        current["assets"] = _merge_assets(current.get("assets") or [], assets)
        paper.metadata_ = current
    if content_change:
        paper.version = (paper.version or 0) + 1

    paper.updated_at = _utcnow()
    db.flush()
    return paper


def delete_paper(db: Session, user_id: uuid.UUID, paper_id: uuid.UUID) -> bool:
    paper = get_paper(db, user_id, paper_id)
    if not paper:
        return False
    db.delete(paper)
    db.flush()
    return True
