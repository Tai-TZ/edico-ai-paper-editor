"""Document history: saved versions of a paper's text files.

Two kinds:

- ``manual``: someone who can edit saves a named version ("Submitted to ICML", "Before reviewer
  round 2"). Kept until deleted, at most ``MAX_MANUAL`` per paper.
- ``auto``: a checkpoint taken just before a content change when the paper has no version from the
  last ``AUTO_INTERVAL``. It holds the text as it was before that editing spell, so an unwanted
  change (by a collaborator, an accepted edit, a bad paste) can always be undone. The newest
  ``MAX_AUTO`` are kept.

Restoring is done by the client as pending edits behind Accept/Reject, like every other change to
the text, so it needs nothing here beyond reading a version. Only text files are kept (figures and
other uploads are not versioned).
"""

from __future__ import annotations

import json
import uuid
from collections.abc import Mapping
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session, defer

from src.db.models import Paper, PaperSnapshot, User
from src.services.paper_access import PaperAccess

MAX_SNAPSHOT_BYTES = 5_000_000
MAX_MANUAL = 200
MAX_AUTO = 50
MAX_LABEL = 200
AUTO_INTERVAL = timedelta(minutes=30)


class SnapshotError(Exception):
    def __init__(self, status: int, code: str) -> None:
        super().__init__(code)
        self.status = status
        self.code = code


def _iso(value: datetime | None) -> str | None:
    if value is None:
        return None
    return (value if value.tzinfo else value.replace(tzinfo=UTC)).isoformat()


def _aware(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=UTC)


def paper_text_files(paper: Paper) -> tuple[list[dict[str, str]], str]:
    """The paper's text files as ``[{path, content}]`` and its main file (one main.tex when the paper
    keeps only ``raw_latex``)."""
    metadata = paper.metadata_ or {}
    files = [
        {"path": item["path"], "content": item["content"]}
        for item in (metadata.get("files") or [])
        if isinstance(item, dict) and isinstance(item.get("path"), str) and isinstance(item.get("content"), str)
    ]
    main = str(metadata.get("mainFile") or (files[0]["path"] if files else "main.tex"))
    if not files:
        files = [{"path": main, "content": paper.raw_latex or ""}]
    return files, main


def _size(files: list[dict[str, str]]) -> int:
    return len(json.dumps(files, ensure_ascii=False).encode("utf-8"))


def _summary(row: PaperSnapshot) -> dict[str, Any]:
    files = row.files if isinstance(row.files, list) else []
    author = row.author
    name = None
    if author is not None:
        name = (author.full_name or "").strip() or (author.email or "").split("@", 1)[0]
    return {
        "id": str(row.id),
        "label": row.label,
        "kind": row.kind,
        "author": {"id": str(author.id), "name": name} if author is not None else None,
        "main_file": row.main_file,
        "file_count": len(files),
        "size_bytes": row.size_bytes,
        "created_at": _iso(row.created_at),
    }


def _clean_label(label: str | None) -> str | None:
    text = " ".join((label or "").split())
    if len(text) > MAX_LABEL:
        raise SnapshotError(422, "label_too_long")
    return text or None


def _save(db: Session, paper: Paper, *, author_id: uuid.UUID | None, label: str | None, kind: str) -> PaperSnapshot:
    files, main = paper_text_files(paper)
    size = _size(files)
    if size > MAX_SNAPSHOT_BYTES:
        raise SnapshotError(413, "snapshot_too_large")
    row = PaperSnapshot(
        paper_id=paper.id, author_id=author_id, label=label, kind=kind, files=files, main_file=main, size_bytes=size
    )
    db.add(row)
    db.flush()
    return row


def create_snapshot(db: Session, access: PaperAccess, user: User, label: str | None) -> dict[str, Any]:
    """A named version of the paper as it is now."""
    clean = _clean_label(label)
    count = db.scalar(
        select(func.count())
        .select_from(PaperSnapshot)
        .where(PaperSnapshot.paper_id == access.paper.id, PaperSnapshot.kind == "manual")
    )
    if (count or 0) >= MAX_MANUAL:
        raise SnapshotError(409, "too_many_snapshots")
    row = _save(db, access.paper, author_id=user.id, label=clean, kind="manual")
    db.refresh(row)
    return _summary(row)


def _loses_text(paper: Paper, after: Mapping[str, str], newest: PaperSnapshot) -> bool:
    """Whether the change deletes a text that no file has any more (a rename keeps it) and that the
    newest version does not have as it is now."""
    texts = set(after.values())
    files, _main = paper_text_files(paper)
    lost = [file for file in files if file["content"] and file["path"] not in after and file["content"] not in texts]
    return bool(lost) and any(file not in newest.files for file in lost)


def checkpoint_before_change(db: Session, paper: Paper, after: Mapping[str, str] | None = None) -> None:
    """Call before writing new content: keep the current text when the paper has no version from
    the last ``AUTO_INTERVAL`` (and differs from the newest one). ``after`` is the text of every file
    once the change is made: a file it deletes is kept however recent the newest version is. A paper
    too large to keep is saved without a checkpoint: history must not block a save."""
    if paper.id is None:
        return
    try:
        newest = db.scalars(
            select(PaperSnapshot)
            .options(defer(PaperSnapshot.files))  # almost every save stops at the date
            .where(PaperSnapshot.paper_id == paper.id)
            .order_by(PaperSnapshot.created_at.desc())
            .limit(1)
        ).first()
        now = datetime.now(UTC)
        recent = newest is not None and now - _aware(newest.created_at) < AUTO_INTERVAL
        if recent and not (after and _loses_text(paper, after, newest)):
            return
        files, _main = paper_text_files(paper)
        if newest is not None and newest.files == files:
            return
        if not any(item["content"] for item in files):
            return  # nothing written yet
        _save(db, paper, author_id=None, label=None, kind="auto")
        _prune_auto(db, paper.id)
    except SnapshotError:
        return  # too large to keep: the save goes ahead without a checkpoint


def _prune_auto(db: Session, paper_id: uuid.UUID) -> None:
    keep = select(PaperSnapshot.id).where(PaperSnapshot.paper_id == paper_id, PaperSnapshot.kind == "auto")
    keep = keep.order_by(PaperSnapshot.created_at.desc()).limit(MAX_AUTO)
    db.execute(
        delete(PaperSnapshot).where(
            PaperSnapshot.paper_id == paper_id,
            PaperSnapshot.kind == "auto",
            PaperSnapshot.id.not_in(keep.scalar_subquery()),
        )
    )


def list_snapshots(db: Session, access: PaperAccess) -> list[dict[str, Any]]:
    rows = db.scalars(
        select(PaperSnapshot)
        .where(PaperSnapshot.paper_id == access.paper.id)
        .order_by(PaperSnapshot.created_at.desc(), PaperSnapshot.id)
        .limit(MAX_MANUAL + MAX_AUTO)
    ).all()
    return [_summary(row) for row in rows]


def _get(db: Session, access: PaperAccess, snapshot_id: uuid.UUID) -> PaperSnapshot:
    row = db.get(PaperSnapshot, snapshot_id)
    if row is None or row.paper_id != access.paper.id:
        raise SnapshotError(404, "snapshot_not_found")
    return row


def get_snapshot(db: Session, access: PaperAccess, snapshot_id: uuid.UUID) -> dict[str, Any]:
    row = _get(db, access, snapshot_id)
    return {**_summary(row), "files": row.files if isinstance(row.files, list) else []}


def rename_snapshot(db: Session, access: PaperAccess, snapshot_id: uuid.UUID, label: str | None) -> dict[str, Any]:
    """Name (or rename) a version; naming an automatic one keeps it for good."""
    row = _get(db, access, snapshot_id)
    row.label = _clean_label(label)
    if row.label and row.kind == "auto":
        row.kind = "manual"
    db.flush()
    return _summary(row)


def delete_snapshot(db: Session, access: PaperAccess, snapshot_id: uuid.UUID) -> None:
    db.delete(_get(db, access, snapshot_id))
    db.flush()
