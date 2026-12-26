"""Comments on passages of a shared paper (collaboration Phase C). Rules in ``comment_service``."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Response
from sqlalchemy.orm import Session

from src.api.deps import DB_SESSION, get_current_user
from src.db.models import User
from src.models.comment_schemas import Comment, CommentCreate, CommentsMove, CommentsResponse, CommentUpdate
from src.services import comment_service as comments
from src.services.collab_room import notify_comments
from src.services.mention_service import mention_emails, mentioned_members, send_mention_emails
from src.services.paper_access import PaperAccess, PaperAccessError, Role, require_paper

router = APIRouter(tags=["comments"])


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


def _fail(e: comments.CommentError) -> HTTPException:
    return HTTPException(status_code=e.status, detail=e.code)


@router.get("/papers/{paper_id}/comments", response_model=CommentsResponse)
def read_comments(paper_id: str, user: User = Depends(get_current_user), db: Session = DB_SESSION):
    access = _access(db, user, paper_id, "viewer")
    return CommentsResponse(
        comments=comments.list_comments(db, access, user.id), can_comment=access.at_least("commenter")
    )


@router.post("/papers/{paper_id}/comments", response_model=Comment, status_code=201)
async def add_comment(
    paper_id: str,
    body: CommentCreate,
    background: BackgroundTasks,
    user: User = Depends(get_current_user),
    db: Session = DB_SESSION,
):
    access = _access(db, user, paper_id, "commenter")
    parent = _uuid(body.parent_id, "comment") if body.parent_id else None
    try:
        created = comments.create_comment(
            db,
            access,
            user,
            body=body.body,
            file=body.file,
            anchor_start=body.anchor_start,
            anchor_end=body.anchor_end,
            quote=body.quote,
            parent_id=parent,
            suggestion=body.suggestion,
        )
    except comments.CommentError as e:
        raise _fail(e) from e
    people = mentioned_members(db, access, user, body.mentions) if body.mentions else []
    emails = mention_emails(access, user, people, body=created["body"], quote=created["quote"]) if people else []
    db.commit()
    await notify_comments(access.paper.id)
    if emails:
        background.add_task(send_mention_emails, emails)
    return created


@router.post("/papers/{paper_id}/comments/move", status_code=204)
async def move_comments(
    paper_id: str,
    body: CommentsMove,
    user: User = Depends(get_current_user),
    db: Session = DB_SESSION,
):
    """After renaming files, which takes the editor role."""
    access = _access(db, user, paper_id, "editor")
    comments.move_comments(db, access, {move.old: move.new for move in body.moves})
    db.commit()
    await notify_comments(access.paper.id)
    return Response(status_code=204)


@router.patch("/papers/{paper_id}/comments/{comment_id}", response_model=Comment)
async def change_comment(
    paper_id: str,
    comment_id: str,
    body: CommentUpdate,
    user: User = Depends(get_current_user),
    db: Session = DB_SESSION,
):
    access = _access(db, user, paper_id, "commenter")
    try:
        updated = comments.update_comment(
            db,
            access,
            user,
            _uuid(comment_id, "comment"),
            body=body.body,
            suggestion=body.suggestion,
            resolved=body.resolved,
        )
    except comments.CommentError as e:
        raise _fail(e) from e
    db.commit()
    await notify_comments(access.paper.id)
    return updated


@router.delete("/papers/{paper_id}/comments/{comment_id}", status_code=204)
async def remove_comment(
    paper_id: str,
    comment_id: str,
    user: User = Depends(get_current_user),
    db: Session = DB_SESSION,
):
    access = _access(db, user, paper_id, "commenter")
    try:
        comments.delete_comment(db, access, user, _uuid(comment_id, "comment"))
    except comments.CommentError as e:
        raise _fail(e) from e
    db.commit()
    await notify_comments(access.paper.id)
    return Response(status_code=204)
