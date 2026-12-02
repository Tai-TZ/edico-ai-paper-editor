"""@mentions in comments: who may be mentioned, and the e-mail each of them gets.

The composer sends the ids of the people picked after "@". Only people on the paper (owner or
collaborator, active, not the author) are kept; anyone else is dropped without an error, so a
mention of someone removed meanwhile does not fail the comment. E-mails go out after the response
(FastAPI background task), are capped per author, and respect each person's profile setting.
"""

from __future__ import annotations

import logging
import uuid
from dataclasses import dataclass

from sqlalchemy.orm import Session

from src.config import get_settings
from src.db.models import PaperCollaborator, User
from src.services.email_service import send_comment_mention_email
from src.services.paper_access import PaperAccess
from src.services.rate_window import RateLimitedError, SlidingWindow

logger = logging.getLogger(__name__)

MAX_MENTIONS = 20
# Mention e-mails one author can cause per hour: enough for real work, not for spamming people.
_EMAILS_PER_AUTHOR = SlidingWindow(limit=60, window_sec=3600.0)


@dataclass(frozen=True)
class MentionEmail:
    to_email: str
    author: str
    paper_title: str
    excerpt: str
    quote: str
    url: str


def _uuid(value: str) -> uuid.UUID | None:
    try:
        return uuid.UUID(value)
    except (ValueError, TypeError):
        return None


def mentioned_members(db: Session, access: PaperAccess, author: User, ids: list[str]) -> list[User]:
    """The people among ``ids`` who are on the paper, once each, without the author."""
    wanted = {uid for uid in (_uuid(i) for i in ids[:MAX_MENTIONS]) if uid is not None and uid != author.id}
    if not wanted:
        return []
    members = {row.user_id for row in db.query(PaperCollaborator).filter(PaperCollaborator.paper_id == access.paper.id)}
    if access.paper.user_id:
        members.add(access.paper.user_id)
    keep = wanted & members
    if not keep:
        return []
    return db.query(User).filter(User.id.in_(keep), User.is_active.is_(True)).all()


def mention_emails(
    access: PaperAccess, author: User, people: list[User], *, body: str, quote: str
) -> list[MentionEmail]:
    """The e-mails to send (people who turned them off are skipped; the author's hourly cap holds)."""
    url = f"{get_settings().frontend_base_url.rstrip('/')}/editor?projectId={access.paper.id}"
    name = (author.full_name or "").strip() or author.email.split("@", 1)[0]
    out: list[MentionEmail] = []
    for person in people:
        settings = person.profile_settings if isinstance(person.profile_settings, dict) else {}
        if settings.get("mention_emails", True) is False:
            continue
        try:
            _EMAILS_PER_AUTHOR.check(str(author.id))
        except RateLimitedError:
            logger.warning("Mention e-mails capped for author %s", author.id)
            break
        out.append(
            MentionEmail(
                to_email=person.email,
                author=name,
                paper_title=access.paper.title or "Untitled",
                excerpt=body,
                quote=quote,
                url=url,
            )
        )
    return out


def send_mention_emails(emails: list[MentionEmail]) -> None:
    """Background task: send each e-mail; a failure is logged, never raised to the request."""
    for email in emails:
        result = send_comment_mention_email(
            to_email=email.to_email,
            author=email.author,
            paper_title=email.paper_title,
            excerpt=email.excerpt,
            quote=email.quote,
            url=email.url,
        )
        if not result.ok:
            logger.warning("Mention e-mail not delivered: %s", result.error)


def reset_mention_limits() -> None:
    _EMAILS_PER_AUTHOR.reset()
