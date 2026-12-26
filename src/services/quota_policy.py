from __future__ import annotations

import time
import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from src.db.engine import db_is_ready, get_db
from src.db.models import AiSession, Paper, User
from src.services.llm_policy import cost_rate_per_token, get_llm_limits_from_profile
from src.services.stream_i18n import UiLocale, resolve_locale
from src.services.usage_tracking import effective_tokens_expr, resolved_user_id_expr

_rate_buckets: dict[str, list[float]] = {}


class QuotaExceededError(ValueError):
    """The user may not call the LLM now. ``text`` is the reason for them to read."""

    def __init__(self, vi: str, en: str | None = None) -> None:
        super().__init__(vi)
        self._text: dict[UiLocale, str] = {"vi": vi, "en": en or vi}

    def text(self, locale: str | None) -> str:
        return self._text[resolve_locale(locale)]


def reset_rate_limit_state() -> None:
    """Test helper — clear in-memory rate limit buckets."""
    _rate_buckets.clear()


def resolve_paper_user_id(paper_id: str | None) -> uuid.UUID | None:
    if not paper_id or not db_is_ready():
        return None
    try:
        pid = uuid.UUID(paper_id)
    except ValueError:
        return None
    try:
        with get_db() as db:
            paper = db.query(Paper).filter(Paper.id == pid).first()
            return paper.user_id if paper else None
    except Exception:
        return None


def _meaningful_session_filter():
    return or_(
        AiSession.tokens_used > 0,
        func.coalesce(func.length(AiSession.ai_output), 0) > 0,
        func.coalesce(func.length(AiSession.user_input), 0) > 0,
    )


def _sum_tokens_for_user(
    db: Session,
    user_id: uuid.UUID,
    *,
    start: datetime | None = None,
    end: datetime | None = None,
) -> int:
    token_expr = effective_tokens_expr()
    # Index range scan on ix_ai_sessions_user_id_created_at — no join to papers (see resolved_user_id_expr).
    query = (
        db.query(func.coalesce(func.sum(token_expr), 0))
        .select_from(AiSession)
        .filter(resolved_user_id_expr() == user_id)
        .filter(_meaningful_session_filter())
    )
    if start is not None:
        query = query.filter(AiSession.created_at >= start)
    if end is not None:
        query = query.filter(AiSession.created_at < end)
    return int(query.scalar() or 0)


def check_rate_limit(user_id: uuid.UUID, limit_per_min: int) -> None:
    now = time.time()
    key = str(user_id)
    bucket = _rate_buckets.setdefault(key, [])
    bucket[:] = [t for t in bucket if now - t < 60]
    if len(bucket) >= limit_per_min:
        raise QuotaExceededError(
            f"Bạn gửi quá nhiều yêu cầu ({limit_per_min} lượt/phút). Vui lòng đợi một chút rồi thử lại.",
            f"You are sending requests too fast (at most {limit_per_min} a minute). Wait a moment, then try again.",
        )
    bucket.append(now)


def assert_llm_allowed(db: Session, user: User) -> None:
    """Raise QuotaExceededError if the user may not call the LLM."""
    limits = get_llm_limits_from_profile(user.profile_settings)
    if not limits.llm_enabled:
        raise QuotaExceededError(
            "Tài khoản của bạn chưa được bật quyền dùng AI. Liên hệ quản trị viên để được hỗ trợ.",
            "AI is not switched on for your account. Ask the administrator for access.",
        )

    check_rate_limit(user.id, limits.rate_limit_per_min)

    now = datetime.now(UTC)
    day_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    month_start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    if now.month == 12:
        month_end = datetime(now.year + 1, 1, 1, tzinfo=UTC)
    else:
        month_end = datetime(now.year, now.month + 1, 1, tzinfo=UTC)

    daily_tokens = _sum_tokens_for_user(db, user.id, start=day_start, end=day_start + timedelta(days=1))
    if daily_tokens >= limits.daily_token_max:
        tokens = f"{limits.daily_token_max:,}"
        raise QuotaExceededError(
            f"Bạn đã dùng hết hạn mức token hôm nay ({tokens.replace(',', '.')} token). "
            "Hãy thử lại vào ngày mai hoặc liên hệ quản trị viên.",
            f"You have used all of today's AI limit ({tokens} tokens). "
            "Try again tomorrow, or ask the administrator for more.",
        )

    monthly_tokens = _sum_tokens_for_user(db, user.id, start=month_start, end=month_end)
    monthly_cost = monthly_tokens * cost_rate_per_token()
    if monthly_cost >= limits.monthly_cost_cap_usd:
        raise QuotaExceededError(
            f"Bạn đã đạt hạn mức chi phí tháng này (ước tính ${limits.monthly_cost_cap_usd:.2f}). "
            "Liên hệ quản trị viên để tăng hạn mức.",
            f"You have reached this month's AI cost limit (about ${limits.monthly_cost_cap_usd:.2f}). "
            "Ask the administrator to raise it.",
        )


def enforce_llm_quota_for_paper(paper_id: str | None, user_id: uuid.UUID | None = None) -> None:
    """Check LLM quota for the calling ``user_id``, else for the paper owner.

    Call it once per LLM request: it also counts towards the per-minute rate limit. No-op only when
    neither an owner nor a caller is known (in-memory dev/test mode without a database).
    """
    if not db_is_ready():
        return
    # The caller pays (collaboration design D2); the owner only when the caller is unknown.
    quota_user_id = user_id or resolve_paper_user_id(paper_id)
    if not quota_user_id:
        return
    with get_db() as db:
        user = db.query(User).filter(User.id == quota_user_id, User.is_active.is_(True)).first()
        if not user:
            return
        assert_llm_allowed(db, user)
