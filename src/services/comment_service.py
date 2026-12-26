"""Comments on passages of a shared paper (collaboration Phase C, design §8).

Who may do what (roles from ``paper_access``):

- read: anyone with a role on the paper (viewer and up);
- comment and reply: commenter and up;
- edit the text: the author only;
- resolve or reopen a thread: its author, or an editor or owner;
- delete: the author, or the owner (deleting a thread deletes its replies).

Anchors are opaque to the server: Yjs relative positions serialised by the client, stored as text.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import case, delete, func, select, update
from sqlalchemy.orm import Session

from src.db.models import PaperComment, User
from src.services.paper_access import PaperAccess

MAX_BODY = 5000
MAX_QUOTE = 2000
MAX_SUGGESTION = 20000
MAX_ANCHOR = 512
MAX_PATH = 512
MAX_COMMENTS_PER_PAPER = 2000


@dataclass
class CommentError(Exception):
    status: int
    code: str


def _author(user: User | None) -> dict[str, Any] | None:
    if user is None:
        return None
    name = (user.full_name or "").strip() or (user.email or "").split("@", 1)[0]
    return {"id": str(user.id), "name": name}


def _iso(value: datetime | None) -> str | None:
    """UTC with an explicit offset (the column has no time zone, so the driver returns naive UTC)."""
    if value is None:
        return None
    return (value if value.tzinfo else value.replace(tzinfo=UTC)).isoformat()


def _permissions(comment: PaperComment, access: PaperAccess, user_id: uuid.UUID) -> dict[str, bool]:
    mine = comment.author_id == user_id
    return {
        "can_edit": mine,
        "can_delete": mine or access.role == "owner",
        "can_resolve": comment.parent_id is None and (mine or access.at_least("editor")),
    }


def _out(comment: PaperComment, access: PaperAccess, user_id: uuid.UUID) -> dict[str, Any]:
    return {
        "id": str(comment.id),
        "parent_id": str(comment.parent_id) if comment.parent_id else None,
        "file": comment.file_path,
        "anchor_start": comment.anchor_start,
        "anchor_end": comment.anchor_end,
        "quote": comment.quote,
        "body": comment.body,
        "suggestion": comment.suggestion,
        "resolved": comment.resolved,
        "author": _author(comment.author),
        "created_at": _iso(comment.created_at),
        "updated_at": _iso(comment.updated_at),
        **_permissions(comment, access, user_id),
    }


def list_comments(db: Session, access: PaperAccess, user_id: uuid.UUID) -> list[dict[str, Any]]:
    """Threads, oldest first, each with its replies (oldest first)."""
    rows = db.scalars(
        select(PaperComment)
        .where(PaperComment.paper_id == access.paper.id)
        .order_by(PaperComment.created_at, PaperComment.id)
        .limit(MAX_COMMENTS_PER_PAPER)
    ).all()
    threads: dict[uuid.UUID, dict[str, Any]] = {}
    replies: list[PaperComment] = []
    for row in rows:
        if row.parent_id is None:
            threads[row.id] = {**_out(row, access, user_id), "replies": []}
        else:
            replies.append(row)
    for row in replies:
        thread = threads.get(row.parent_id) if row.parent_id else None
        if thread is not None:
            thread["replies"].append(_out(row, access, user_id))
    return list(threads.values())


def _clean_body(body: str, *, allow_empty: bool = False) -> str:
    text = (body or "").strip()
    if not text and not allow_empty:
        raise CommentError(422, "empty_comment")
    if len(text) > MAX_BODY:
        raise CommentError(422, "comment_too_long")
    return text


def _clean_anchor(value: str | None) -> str | None:
    if value is None:
        return None
    value = value.strip()
    if len(value) > MAX_ANCHOR:
        raise CommentError(422, "anchor_too_long")
    return value or None


def _get(db: Session, access: PaperAccess, comment_id: uuid.UUID) -> PaperComment:
    comment = db.get(PaperComment, comment_id)
    if comment is None or comment.paper_id != access.paper.id:
        raise CommentError(404, "comment_not_found")
    return comment


def create_comment(
    db: Session,
    access: PaperAccess,
    user: User,
    *,
    body: str,
    file: str | None = None,
    anchor_start: str | None = None,
    anchor_end: str | None = None,
    quote: str = "",
    parent_id: uuid.UUID | None = None,
    suggestion: str | None = None,
) -> dict[str, Any]:
    """A thread on a passage, or a reply. A thread may carry a suggested replacement for its quoted
    passage, which people who can edit apply through the usual Accept/Reject gate."""
    text = _clean_body(body, allow_empty=suggestion is not None)
    count = db.scalar(select(func.count()).select_from(PaperComment).where(PaperComment.paper_id == access.paper.id))
    if (count or 0) >= MAX_COMMENTS_PER_PAPER:
        raise CommentError(409, "too_many_comments")
    if parent_id is not None:
        parent = _get(db, access, parent_id)
        if parent.parent_id is not None:
            raise CommentError(422, "reply_to_reply")  # one level of replies
        if suggestion is not None:
            raise CommentError(422, "suggestion_on_reply")
        comment = PaperComment(
            paper_id=access.paper.id, author_id=user.id, parent_id=parent.id, file_path=parent.file_path, body=text
        )
    else:
        path = (file or "").strip()
        if not path or len(path) > MAX_PATH:
            raise CommentError(422, "invalid_file")
        _check_suggestion(suggestion, quote)
        comment = PaperComment(
            paper_id=access.paper.id,
            author_id=user.id,
            file_path=path,
            anchor_start=_clean_anchor(anchor_start),
            anchor_end=_clean_anchor(anchor_end),
            quote=(quote or "")[:MAX_QUOTE],
            body=text,
            suggestion=suggestion,
        )
    db.add(comment)
    db.flush()
    db.refresh(comment)
    return _out(comment, access, user.id)


def update_comment(
    db: Session,
    access: PaperAccess,
    user: User,
    comment_id: uuid.UUID,
    *,
    body: str | None = None,
    suggestion: str | None = None,
    resolved: bool | None = None,
) -> dict[str, Any]:
    comment = _get(db, access, comment_id)
    allowed = _permissions(comment, access, user.id)
    if suggestion is not None:
        if not allowed["can_edit"]:
            raise CommentError(403, "not_your_comment")
        if comment.suggestion is None:
            raise CommentError(422, "not_a_suggestion")  # a plain comment does not become one
        _check_suggestion(suggestion, comment.quote)
        comment.suggestion = suggestion
    if body is not None:
        if not allowed["can_edit"]:
            raise CommentError(403, "not_your_comment")
        comment.body = _clean_body(body, allow_empty=comment.suggestion is not None)
    if resolved is not None:
        if not allowed["can_resolve"]:
            raise CommentError(403, "cannot_resolve")
        comment.resolved = resolved
        comment.resolved_by = user.id if resolved else None
    db.flush()
    db.refresh(comment)
    return _out(comment, access, user.id)


def move_comments(db: Session, access: PaperAccess, moves: dict[str, str]) -> None:
    """Text files got a new name (``{old: new}``): their comments go with them."""
    db.execute(
        update(PaperComment)
        .where(PaperComment.paper_id == access.paper.id, PaperComment.file_path.in_(moves))
        .values(
            file_path=case(moves, value=PaperComment.file_path),
            updated_at=PaperComment.updated_at,  # nobody edited the comment
        )
        .execution_options(synchronize_session=False)
    )


def _check_suggestion(suggestion: str | None, quote: str) -> None:
    if suggestion is None:
        return
    if not (quote or "").strip():
        raise CommentError(422, "suggestion_needs_passage")  # nothing to replace
    if len(suggestion) > MAX_SUGGESTION:
        raise CommentError(422, "suggestion_too_long")
    if suggestion == quote:
        raise CommentError(422, "suggestion_unchanged")


def delete_comment(db: Session, access: PaperAccess, user: User, comment_id: uuid.UUID) -> None:
    comment = _get(db, access, comment_id)
    if not _permissions(comment, access, user.id)["can_delete"]:
        raise CommentError(403, "not_your_comment")
    if comment.parent_id is None:  # replies first: not every database enforces the cascade
        db.execute(delete(PaperComment).where(PaperComment.parent_id == comment.id))
    db.delete(comment)
    db.flush()
