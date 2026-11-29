"""Collaborators of a paper and e-mail invitations (collaboration design Phase A)."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from src.api.deps import get_current_user, get_db_session
from src.db.models import CollaboratorRole, User
from src.models.collaboration_schemas import (
    CollaboratorsResponse,
    InviteAccepted,
    InviteCreated,
    InviteDetails,
    InviteRequest,
    RoleChangeRequest,
)
from src.services import collaboration_service as collab
from src.services.paper_access import PaperAccess, PaperAccessError, Role, require_paper

router = APIRouter(tags=["collaboration"])


def _uuid(value: str, what: str) -> uuid.UUID:
    try:
        return uuid.UUID(value)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=f"Invalid {what} id.") from e


def _access(db: Session, user: User, paper_id: str, minimum: Role) -> PaperAccess:
    try:
        return require_paper(db, user.id, _uuid(paper_id, "paper"), minimum)
    except PaperAccessError as e:
        raise HTTPException(status_code=e.status, detail=e.detail) from e


def _role(value: str) -> CollaboratorRole:
    return CollaboratorRole(value.upper())


def _fail(e: collab.CollaborationError) -> HTTPException:
    return HTTPException(status_code=e.status, detail=e.code)


@router.get("/papers/{paper_id}/collaborators", response_model=CollaboratorsResponse)
def read_collaborators(paper_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db_session)):
    access = _access(db, user, paper_id, "viewer")
    data = collab.list_collaborators(db, access.paper, include_private=access.role == "owner")
    return CollaboratorsResponse(**data, your_role=access.role)


@router.post("/papers/{paper_id}/collaborators/invites", response_model=InviteCreated, status_code=201)
def create_invite(
    paper_id: str,
    body: InviteRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db_session),
):
    access = _access(db, user, paper_id, "owner")
    try:
        result = collab.invite(db, user, access.paper, body.email, _role(body.role))
    except collab.CollaborationError as e:
        raise _fail(e) from e
    return InviteCreated(id=str(result.invite_id), delivered=result.delivered, dev_invite_url=result.dev_invite_url)


@router.delete("/papers/{paper_id}/collaborators/invites/{invite_id}", status_code=204)
def delete_invite(
    paper_id: str, invite_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db_session)
):
    access = _access(db, user, paper_id, "owner")
    try:
        collab.revoke_invite(db, access.paper, _uuid(invite_id, "invite"))
    except collab.CollaborationError as e:
        raise _fail(e) from e


@router.patch("/papers/{paper_id}/collaborators/{user_id}", status_code=204)
def update_collaborator(
    paper_id: str,
    user_id: str,
    body: RoleChangeRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db_session),
):
    access = _access(db, user, paper_id, "owner")
    try:
        collab.change_role(db, user, access.paper, _uuid(user_id, "user"), _role(body.role))
    except collab.CollaborationError as e:
        raise _fail(e) from e


@router.delete("/papers/{paper_id}/collaborators/{user_id}", status_code=204)
def delete_collaborator(
    paper_id: str, user_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db_session)
):
    """The owner removes a collaborator; a collaborator removes themselves to leave."""
    access = _access(db, user, paper_id, "viewer")
    try:
        collab.remove(db, user, access.paper, _uuid(user_id, "user"))
    except collab.CollaborationError as e:
        raise _fail(e) from e


@router.get("/invites/{token}", response_model=InviteDetails)
def read_invite(token: str, user: User = Depends(get_current_user), db: Session = Depends(get_db_session)):
    try:
        return InviteDetails(**collab.invite_details(db, user, token))
    except collab.CollaborationError as e:
        raise _fail(e) from e


@router.post("/invites/{token}/accept", response_model=InviteAccepted)
def accept(token: str, user: User = Depends(get_current_user), db: Session = Depends(get_db_session)):
    try:
        return InviteAccepted(paper_id=str(collab.accept_invite(db, user, token)))
    except collab.CollaborationError as e:
        raise _fail(e) from e
