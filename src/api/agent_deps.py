from __future__ import annotations

import uuid

from fastapi import Header, HTTPException

from src.db.engine import db_is_ready, get_db, is_db_enabled
from src.services.auth_service import decode_access_token, get_user_by_id
from src.services.paper_access import PaperAccessError, Role, bind_actor, require_paper


def _refuse_without_ready_db() -> None:
    """A database is configured but not reachable (cold start, outage): refuse instead of running
    the agent routes unauthenticated on the in-memory store. Only a server with no database at all
    (local dev, tests) runs them without auth."""
    if is_db_enabled():
        raise HTTPException(status_code=503, detail="The database is not ready. Try again shortly.")


def get_agent_user_id(authorization: str | None = Header(default=None)) -> uuid.UUID | None:
    """Return authenticated user id when DB auth is enabled; else None (in-memory dev/test)."""
    if not db_is_ready():
        _refuse_without_ready_db()
        return None
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Not authenticated.")
    token = authorization.split(" ", 1)[1].strip()
    payload = decode_access_token(token)
    if not payload or not payload.get("sub"):
        raise HTTPException(status_code=401, detail="Invalid or expired session.")
    with get_db() as db:
        user = get_user_by_id(db, str(payload["sub"]))
        if not user:
            raise HTTPException(status_code=401, detail="Invalid or expired session.")
        return user.id


def assert_paper_session_access(session_id: str, user_id: uuid.UUID | None, minimum: Role = "editor") -> Role | None:
    """Ensure the user has at least ``minimum`` on the paper ``session_id`` names (no-op without a DB).

    Also binds the acting user for the request (usage is charged to them, and a role below editor
    cannot write paper content through the session store; see ``paper_access``). Returns the
    caller's role on the paper (None without a DB or a session id).
    """
    if not db_is_ready():
        _refuse_without_ready_db()
        return None
    if user_id is None:
        raise HTTPException(status_code=401, detail="Not authenticated.")
    if not session_id:
        bind_actor(user_id, None)
        return None
    try:
        paper_id = uuid.UUID(session_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Invalid session id") from exc
    try:
        with get_db() as db:
            access = require_paper(db, user_id, paper_id, minimum, light=True)
    except PaperAccessError as exc:
        detail = "Session not found" if exc.status == 404 else exc.detail
        raise HTTPException(status_code=exc.status, detail=detail) from exc
    bind_actor(user_id, access.role)
    return access.role
