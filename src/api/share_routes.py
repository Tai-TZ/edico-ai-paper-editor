from __future__ import annotations

import asyncio
import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, WebSocket
from sqlalchemy.orm import Session

from src.api.deps import DB_SESSION, get_current_user
from src.db.engine import db_is_ready, get_db
from src.db.models import User
from src.models.schemas import PaperSharePublicResponse, PaperShareStatusResponse
from src.services.auth_limits import client_ip
from src.services.auth_service import decode_access_token, user_for_token
from src.services.paper_assets import load_assets
from src.services.rate_window import RateLimitedError, SlidingWindow
from src.services.share_room import (
    CLOSE_FORBIDDEN,
    CLOSE_UNAUTHENTICATED,
    bearer_from_subprotocols,
    relay_share_websocket,
)
from src.services.share_service import (
    disable_paper_share,
    enable_paper_share,
    get_share_status,
    get_shared_paper,
)

router = APIRouter(tags=["share"])


@router.get("/papers/{paper_id}/share", response_model=PaperShareStatusResponse)
def read_paper_share_status(
    paper_id: str,
    user: User = Depends(get_current_user),
    db: Session = DB_SESSION,
):
    try:
        pid = uuid.UUID(paper_id)
    except ValueError as e:
        raise HTTPException(status_code=400, detail="Invalid paper id.") from e

    try:
        status = get_share_status(db, user.id, pid)
    except LookupError as e:
        raise HTTPException(status_code=404, detail="Paper not found.") from e
    return PaperShareStatusResponse(**status)


@router.post("/papers/{paper_id}/share", response_model=PaperShareStatusResponse)
def create_paper_share_link(
    paper_id: str,
    user: User = Depends(get_current_user),
    db: Session = DB_SESSION,
):
    try:
        pid = uuid.UUID(paper_id)
    except ValueError as e:
        raise HTTPException(status_code=400, detail="Invalid paper id.") from e

    try:
        enable_paper_share(db, user.id, pid)
        status = get_share_status(db, user.id, pid)
    except LookupError as e:
        raise HTTPException(status_code=404, detail="Paper not found.") from e
    return PaperShareStatusResponse(**status)


@router.delete("/papers/{paper_id}/share", status_code=204)
def revoke_paper_share_link(
    paper_id: str,
    user: User = Depends(get_current_user),
    db: Session = DB_SESSION,
):
    try:
        pid = uuid.UUID(paper_id)
    except ValueError as e:
        raise HTTPException(status_code=400, detail="Invalid paper id.") from e

    try:
        disable_paper_share(db, user.id, pid)
    except LookupError as e:
        raise HTTPException(status_code=404, detail="Paper not found.") from e


_SHARE_READS_PER_IP = SlidingWindow(limit=60, window_sec=60)
PUBLIC_SHARE_KEYS = ("files", "mainFile", "compiler", "assets")


@router.get("/share/{token}", response_model=PaperSharePublicResponse)
def read_shared_paper(
    token: str,
    request: Request,
    db: Session = DB_SESSION,
):
    try:
        _SHARE_READS_PER_IP.check(client_ip(request))
    except RateLimitedError as e:  # each read loads every image of the paper
        raise HTTPException(status_code=429, detail="Too many requests. Wait a minute and try again.") from e
    paper = get_shared_paper(db, token)
    if not paper:
        raise HTTPException(status_code=404, detail="Shared link not found or disabled.")
    metadata = {**(paper.metadata_ or {}), "assets": load_assets(db, paper)}
    return PaperSharePublicResponse(
        id=str(paper.id),
        name=paper.title,
        latex=paper.raw_latex,
        # Only what a reader needs to view and compile the paper: never chats, the share token,
        # audit reports or anything else kept in metadata.
        metadata={k: metadata[k] for k in PUBLIC_SHARE_KEYS if k in metadata},
        updated_at=paper.updated_at,
    )


def _is_share_owner(share_token: str, token_payload: dict) -> bool:
    """True when the share link is enabled and belongs to a paper owned by this active user."""
    if not db_is_ready():
        return False
    with get_db() as db:
        user = user_for_token(db, token_payload)
        if user is None:
            return False
        paper = get_shared_paper(db, share_token)
        return paper is not None and paper.user_id == user.id


@router.websocket("/ws/share/{token}")
async def share_yjs_websocket(websocket: WebSocket, token: str):
    """Live sync for the share link — only the paper owner may join (the public link is read-only).

    Auth comes from the subprotocols ["edico-share", "bearer.<access token>"]; on failure the
    handshake is closed (4401/4403) without being accepted.
    """
    access_token = bearer_from_subprotocols(websocket.scope.get("subprotocols"))
    payload = decode_access_token(access_token) if access_token else None
    sub = str(payload.get("sub") or "") if payload else ""
    if not sub:
        await websocket.close(code=CLOSE_UNAUTHENTICATED)
        return
    if not await asyncio.to_thread(_is_share_owner, token, payload):
        await websocket.close(code=CLOSE_FORBIDDEN)
        return
    await relay_share_websocket(websocket, token)
