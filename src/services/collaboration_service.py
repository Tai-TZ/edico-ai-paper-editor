"""Collaborators of a paper: invitations by e-mail, acceptance, role changes and removal.

Every invitation goes by e-mail and must be accepted by the account with that address, even when
the address already has an account. So an owner cannot probe which addresses are registered, and
nobody is added to a paper without agreeing to it (design §5.2,
``docs/superpowers/specs/2026-11-29-realtime-collaboration-design.md``).
"""

from __future__ import annotations

import hashlib
import secrets
import threading
import time
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy.orm import Session

from src.config import get_settings
from src.db.models import (
    AuditActionType,
    AuditLog,
    CollaboratorRole,
    Paper,
    PaperCollaborator,
    PaperInvite,
    User,
)
from src.services.email_service import send_collaboration_invite_email
from src.services.paper_access import collaborator_limit, role_from_collaborator

INVITE_DAYS = 7
INVITES_PER_HOUR = 20  # per owner, against invitation spam

_invite_times: dict[uuid.UUID, list[float]] = {}
_invite_lock = threading.Lock()


class CollaborationError(Exception):
    def __init__(self, status: int, code: str) -> None:
        super().__init__(code)
        self.status = status
        self.code = code


def reset_invite_rate_limit() -> None:
    with _invite_lock:
        _invite_times.clear()


def _now() -> datetime:
    return datetime.now(UTC)


def _aware(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=UTC)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _audit(db: Session, action: AuditActionType, *, actor: uuid.UUID, paper_id: uuid.UUID, after: dict) -> None:
    db.add(AuditLog(user_id=actor, paper_id=paper_id, action_type=action, after_state=after))


def _check_invite_rate(owner_id: uuid.UUID) -> None:
    now = time.monotonic()
    with _invite_lock:
        bucket = _invite_times.setdefault(owner_id, [])
        bucket[:] = [t for t in bucket if now - t < 3600]
        if len(bucket) >= INVITES_PER_HOUR:
            raise CollaborationError(429, "invite_rate_limited")
        bucket.append(now)


def _pending_invites(db: Session, paper_id: uuid.UUID) -> list[PaperInvite]:
    invites = (
        db.query(PaperInvite)
        .filter(PaperInvite.paper_id == paper_id, PaperInvite.accepted_at.is_(None))
        .order_by(PaperInvite.created_at.desc())
        .all()
    )
    now = _now()
    return [i for i in invites if _aware(i.expires_at) > now]


def list_collaborators(db: Session, paper: Paper, *, include_private: bool) -> dict[str, Any]:
    """People on the paper. E-mail addresses and pending invites only for the owner."""
    owner = db.get(User, paper.user_id) if paper.user_id else None
    rows = (
        db.query(PaperCollaborator, User)
        .join(User, User.id == PaperCollaborator.user_id)
        .filter(PaperCollaborator.paper_id == paper.id)
        .order_by(PaperCollaborator.created_at)
        .all()
    )
    people = [
        {
            "user_id": str(user.id),
            "name": user.full_name,
            "email": user.email if include_private else "",
            "role": role_from_collaborator(row.role),
            "since": row.created_at,
        }
        for row, user in rows
    ]
    invites = (
        [
            {"id": str(i.id), "email": i.email, "role": role_from_collaborator(i.role), "expires_at": i.expires_at}
            for i in _pending_invites(db, paper.id)
        ]
        if include_private
        else []
    )
    return {
        "owner": {
            "user_id": str(owner.id) if owner else "",
            "name": owner.full_name if owner else "",
            "email": owner.email if owner and include_private else "",
        },
        "collaborators": people,
        "invites": invites,
        "limit": collaborator_limit(db, owner),
    }


@dataclass
class InviteResult:
    invite_id: uuid.UUID
    delivered: bool
    dev_invite_url: str | None = None


def invite(db: Session, owner: User, paper: Paper, email: str, role: CollaboratorRole) -> InviteResult:
    address = email.strip().lower()
    if address == owner.email.strip().lower():
        raise CollaborationError(400, "cannot_invite_owner")
    existing = (
        db.query(PaperCollaborator)
        .join(User, User.id == PaperCollaborator.user_id)
        .filter(PaperCollaborator.paper_id == paper.id, User.email == address)
        .one_or_none()
    )
    if existing:
        raise CollaborationError(409, "already_collaborator")
    # A new invite to the same address replaces the pending one.
    db.query(PaperInvite).filter(
        PaperInvite.paper_id == paper.id, PaperInvite.email == address, PaperInvite.accepted_at.is_(None)
    ).delete(synchronize_session=False)
    seats = db.query(PaperCollaborator).filter(PaperCollaborator.paper_id == paper.id).count()
    if seats + len(_pending_invites(db, paper.id)) >= collaborator_limit(db, owner):
        raise CollaborationError(402, "collaborator_limit")
    _check_invite_rate(owner.id)

    token = secrets.token_urlsafe(32)
    row = PaperInvite(
        paper_id=paper.id,
        email=address,
        role=role,
        token_hash=hash_token(token),
        invited_by=owner.id,
        expires_at=_now() + timedelta(days=INVITE_DAYS),
    )
    db.add(row)
    db.flush()
    _audit(
        db,
        AuditActionType.COLLABORATOR_INVITED,
        actor=owner.id,
        paper_id=paper.id,
        after={"email": address, "role": str(role)},
    )
    url = f"{get_settings().frontend_base_url.rstrip('/')}/invite/{token}"
    delivery = send_collaboration_invite_email(
        to_email=address,
        inviter=owner.full_name or owner.email,
        paper_title=paper.title,
        role=str(role),
        invite_url=url,
        days=INVITE_DAYS,
    )
    return InviteResult(row.id, delivery.ok, url if delivery.dev_echo else None)


def _invite_by_token(db: Session, token: str) -> PaperInvite:
    if not token or len(token) > 200:
        raise CollaborationError(404, "invite_not_found")
    row = db.query(PaperInvite).filter(PaperInvite.token_hash == hash_token(token)).one_or_none()
    if row is None:
        raise CollaborationError(404, "invite_not_found")
    if row.accepted_at is not None:
        raise CollaborationError(410, "invite_used")
    if _aware(row.expires_at) <= _now():
        raise CollaborationError(410, "invite_expired")
    return row


def invite_details(db: Session, user: User, token: str) -> dict[str, Any]:
    row = _invite_by_token(db, token)
    paper = db.get(Paper, row.paper_id)
    inviter = db.get(User, row.invited_by) if row.invited_by else None
    return {
        "paper_title": paper.title if paper else "",
        "inviter": inviter.full_name if inviter else "",
        "role": role_from_collaborator(row.role),
        "email_matches": row.email == user.email.strip().lower(),
        "expires_at": row.expires_at,
    }


def accept_invite(db: Session, user: User, token: str) -> uuid.UUID:
    row = _invite_by_token(db, token)
    if row.email != user.email.strip().lower():
        raise CollaborationError(403, "invite_email_mismatch")
    paper = db.get(Paper, row.paper_id)
    if paper is None:
        raise CollaborationError(404, "invite_not_found")
    if paper.user_id != user.id:
        existing = (
            db.query(PaperCollaborator)
            .filter(PaperCollaborator.paper_id == paper.id, PaperCollaborator.user_id == user.id)
            .one_or_none()
        )
        if existing:
            existing.role = row.role
        else:
            db.add(PaperCollaborator(paper_id=paper.id, user_id=user.id, role=row.role, invited_by=row.invited_by))
        _audit(
            db,
            AuditActionType.COLLABORATOR_JOINED,
            actor=user.id,
            paper_id=paper.id,
            after={"user_id": str(user.id), "role": str(row.role)},
        )
    row.accepted_at = _now()
    db.flush()
    return paper.id


def _collaborator(db: Session, paper: Paper, user_id: uuid.UUID) -> PaperCollaborator:
    row = (
        db.query(PaperCollaborator)
        .filter(PaperCollaborator.paper_id == paper.id, PaperCollaborator.user_id == user_id)
        .one_or_none()
    )
    if row is None:
        raise CollaborationError(404, "collaborator_not_found")
    return row


def change_role(db: Session, owner: User, paper: Paper, user_id: uuid.UUID, role: CollaboratorRole) -> None:
    row = _collaborator(db, paper, user_id)
    row.role = role
    _audit(
        db,
        AuditActionType.COLLABORATOR_ROLE_CHANGED,
        actor=owner.id,
        paper_id=paper.id,
        after={"user_id": str(user_id), "role": str(role)},
    )
    db.flush()


def remove(db: Session, actor: User, paper: Paper, user_id: uuid.UUID) -> None:
    """The owner removes anyone; a collaborator may remove only themselves (leave)."""
    if actor.id != paper.user_id and actor.id != user_id:
        raise CollaborationError(403, "only_owner_can_remove")
    row = _collaborator(db, paper, user_id)
    db.delete(row)
    _audit(db, AuditActionType.COLLABORATOR_REMOVED, actor=actor.id, paper_id=paper.id, after={"user_id": str(user_id)})
    db.flush()


def revoke_invite(db: Session, paper: Paper, invite_id: uuid.UUID) -> None:
    deleted = (
        db.query(PaperInvite)
        .filter(PaperInvite.id == invite_id, PaperInvite.paper_id == paper.id, PaperInvite.accepted_at.is_(None))
        .delete(synchronize_session=False)
    )
    if not deleted:
        raise CollaborationError(404, "invite_not_found")
    db.flush()
