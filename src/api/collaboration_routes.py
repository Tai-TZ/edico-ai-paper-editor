"""Collaborators of a paper and e-mail invitations (collaboration design Phase A)."""

from __future__ import annotations

import asyncio
import uuid

from fastapi import APIRouter, Depends, HTTPException, WebSocket
from sqlalchemy.orm import Session

from src.api.deps import get_current_user, get_db_session
from src.db.engine import db_is_ready, get_db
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
from src.services.auth_service import decode_access_token, user_for_token
from src.services.collab_room import (
    CLOSE_FORBIDDEN,
    CLOSE_NOT_FOUND,
    CLOSE_UNAUTHENTICATED,
    COLLAB_SUBPROTOCOL,
    disconnect_user,
    serve_collab,
)
from src.services.paper_access import PaperAccess, PaperAccessError, Role, paper_access, require_paper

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
async def update_collaborator(
    paper_id: str,
    user_id: str,
    body: RoleChangeRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db_session),
):
    access = _access(db, user, paper_id, "owner")
    target = _uuid(user_id, "user")
    try:
        collab.change_role(db, user, access.paper, target, _role(body.role))
    except collab.CollaborationError as e:
        raise _fail(e) from e
    db.commit()
    # Live sockets reconnect with the new role (a demoted editor stops writing right away).
    await disconnect_user(access.paper.id, target)


@router.delete("/papers/{paper_id}/collaborators/{user_id}", status_code=204)
async def delete_collaborator(
    paper_id: str, user_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db_session)
):
    """The owner removes a collaborator; a collaborator removes themselves to leave."""
    access = _access(db, user, paper_id, "viewer")
    target = _uuid(user_id, "user")
    try:
        collab.remove(db, user, access.paper, target)
    except collab.CollaborationError as e:
        raise _fail(e) from e
    db.commit()
    await disconnect_user(access.paper.id, target)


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


def _collab_bearer(subprotocols: list[str] | None) -> str | None:
    """Access token offered as ``bearer.<jwt>``, only alongside the collab subprotocol."""
    offered = list(subprotocols or [])
    if COLLAB_SUBPROTOCOL not in offered:
        return None
    for proto in offered:
        if proto.startswith("bearer."):
            return proto[len("bearer.") :].strip() or None
    return None


def _live_role(token_payload: dict, paper_id: uuid.UUID) -> tuple[uuid.UUID, Role] | None:
    with get_db() as db:
        user = user_for_token(db, token_payload)
        if user is None or not user.is_active:
            return None
        access = paper_access(db, user.id, paper_id, light=True)
        return (user.id, access.role) if access else None


@router.websocket("/ws/collab/{paper_id}")
async def collab_websocket(websocket: WebSocket, paper_id: str):
    """Live editing of a shared paper (y-websocket protocol). Auth: subprotocols
    ``["edico-collab", "bearer.<access token>"]``; refused handshakes are closed, never accepted."""
    if not db_is_ready():
        await websocket.close(code=CLOSE_FORBIDDEN)
        return
    token = _collab_bearer(websocket.scope.get("subprotocols"))
    payload = decode_access_token(token) if token else None
    sub = str(payload.get("sub") or "") if payload else ""
    if not sub:
        await websocket.close(code=CLOSE_UNAUTHENTICATED)
        return
    try:
        pid = uuid.UUID(paper_id)
    except ValueError:
        await websocket.close(code=CLOSE_NOT_FOUND)
        return
    found = await asyncio.to_thread(_live_role, payload, pid)
    if found is None:
        await websocket.close(code=CLOSE_NOT_FOUND)
        return
    user_id, role = found
    exp = payload.get("exp") if payload else None
    expires_at = float(exp) if isinstance(exp, int | float) else None
    await serve_collab(websocket, pid, user_id, role, expires_at, payload.get("pv") if payload else None)
