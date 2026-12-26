"""Who may do what with a paper: owner, editor, commenter, viewer.

The single place that answers it (design §3, §5:
``docs/superpowers/specs/2026-11-29-realtime-collaboration-design.md``). The owner is
``Paper.user_id``; everyone else needs a ``PaperCollaborator`` row. A user with no role on a paper
gets the same "not found" as for a paper that does not exist, so ids cannot be probed.

It also carries, per request, the acting user and whether that user may write paper content
(``contextvars``: they follow the request into streamed responses and the tasks it starts). The
session store reads ``session_writes_allowed`` so that a commenter chatting with Dico can never
change the paper through the session cache, and usage tracking charges ``current_actor``.
"""

from __future__ import annotations

import uuid
from contextvars import ContextVar
from dataclasses import dataclass
from typing import Literal

from sqlalchemy import or_
from sqlalchemy.orm import Session, load_only

from src.db.models import CollaboratorRole, Paper, PaperCollaborator, User, UserSubscription, UserTier

Role = Literal["owner", "editor", "commenter", "viewer"]
RANK: dict[Role, int] = {"viewer": 0, "commenter": 1, "editor": 2, "owner": 3}

# Collaborators per paper by the owner's plan (design D1). The owner is not counted.
COLLABORATOR_LIMITS: dict[UserTier, int] = {UserTier.FREE: 2, UserTier.PRO: 10}

current_actor: ContextVar[uuid.UUID | None] = ContextVar("current_actor", default=None)
session_writes_allowed: ContextVar[bool] = ContextVar("session_writes_allowed", default=True)


class PaperAccessError(Exception):
    """``status`` 404: no role on the paper (or no paper); 403: a role, but too low."""

    def __init__(self, status: int, detail: str) -> None:
        super().__init__(detail)
        self.status = status
        self.detail = detail


@dataclass(frozen=True)
class PaperAccess:
    paper: Paper
    role: Role

    def at_least(self, minimum: Role) -> bool:
        return RANK[self.role] >= RANK[minimum]


def role_from_collaborator(role: CollaboratorRole | str) -> Role:
    return str(role).lower()  # type: ignore[return-value]


def paper_access(
    db: Session, user_id: uuid.UUID, paper_id: uuid.UUID, *, light: bool = False, for_update: bool = False
) -> PaperAccess | None:
    """The user's role on the paper, or None when they have none. ``light`` leaves out the text and the
    metadata; ``for_update`` holds the paper until the commit, for a caller that writes what it read."""
    query = db.query(Paper)
    if light:
        query = query.options(load_only(Paper.id, Paper.user_id, Paper.title, Paper.version, Paper.updated_at))
    if for_update:
        query = query.with_for_update(key_share=True)
    paper = query.filter(Paper.id == paper_id).one_or_none()
    if paper is None:
        return None
    if paper.user_id == user_id:
        return PaperAccess(paper, "owner")
    row = (
        db.query(PaperCollaborator)
        .filter(PaperCollaborator.paper_id == paper_id, PaperCollaborator.user_id == user_id)
        .one_or_none()
    )
    return PaperAccess(paper, role_from_collaborator(row.role)) if row else None


def require_paper(
    db: Session,
    user_id: uuid.UUID,
    paper_id: uuid.UUID,
    minimum: Role,
    *,
    light: bool = False,
    for_update: bool = False,
) -> PaperAccess:
    """The access, or ``PaperAccessError`` (404 without any role, 403 below ``minimum``)."""
    access = paper_access(db, user_id, paper_id, light=light, for_update=for_update)
    if access is None:
        raise PaperAccessError(404, "Paper not found.")
    if not access.at_least(minimum):
        raise PaperAccessError(403, "Your role on this paper does not allow this.")
    return access


def bind_actor(user_id: uuid.UUID | None, role: Role | None) -> None:
    """Record the acting user for this request; a role below editor may not write paper content."""
    current_actor.set(user_id)
    session_writes_allowed.set(role is None or RANK[role] >= RANK["editor"])


def shared_papers(db: Session, user_id: uuid.UUID) -> list[tuple[Paper, Role]]:
    """Papers others own where this user collaborates, newest first, without heavy columns."""
    rows = (
        db.query(Paper, PaperCollaborator.role)
        .join(PaperCollaborator, PaperCollaborator.paper_id == Paper.id)
        .options(load_only(Paper.id, Paper.title, Paper.user_id, Paper.created_at, Paper.updated_at))
        .filter(PaperCollaborator.user_id == user_id, or_(Paper.user_id.is_(None), Paper.user_id != user_id))
        .order_by(Paper.updated_at.desc())
        .all()
    )
    return [(paper, role_from_collaborator(role)) for paper, role in rows]


def collaborator_limit(db: Session, owner: User | None) -> int:
    if owner is None:
        return COLLABORATOR_LIMITS[UserTier.FREE]
    subscription = db.query(UserSubscription).filter(UserSubscription.user_id == owner.id).one_or_none()
    tier = subscription.tier if subscription else UserTier.FREE
    return COLLABORATOR_LIMITS.get(UserTier(tier), COLLABORATOR_LIMITS[UserTier.FREE])


def has_collaborators(db: Session, paper_id: uuid.UUID) -> bool:
    return db.query(PaperCollaborator.id).filter(PaperCollaborator.paper_id == paper_id).first() is not None
