from __future__ import annotations

import uuid

from sqlalchemy import case, cast, func
from sqlalchemy.orm import Session
from sqlalchemy.types import Integer

from src.db.engine import db_is_ready, get_db
from src.db.models import AiSession, Paper, TaskType
from src.services.paper_access import current_actor


def estimate_tokens(text: str) -> int:
    """Rough token estimate (~4 chars per token) when provider usage is unavailable."""
    if not text:
        return 0
    return max(1, len(text) // 4)


def effective_tokens_expr():
    """DB expression: stored tokens, or estimate from ai_output when unset."""
    return case(
        (AiSession.tokens_used > 0, AiSession.tokens_used),
        else_=cast(func.coalesce(func.length(AiSession.ai_output), 0) / 4, Integer),
    )


def resolved_user_id_expr():
    """Owner of a usage row: ``ai_sessions.user_id``, indexed with ``created_at``.

    ``record_ai_usage`` stores the acting user's id (the owner for legacy rows), and migration
    ``20261004120000_ai_sessions_user_id_created_at_index`` backfilled legacy rows from ``papers.user_id``,
    so the old ``coalesce(ai_sessions.user_id, papers.user_id)`` join is no longer needed (and defeated the
    ``ix_ai_sessions_user_id_created_at`` index).
    """
    return AiSession.user_id


def record_ai_usage(
    *,
    paper_id: str | None,
    task_type: str,
    user_input: str,
    ai_output: str,
    tokens_used: int | None = None,
    llm_provider: str | None = None,
    llm_model: str | None = None,
    revision_id: str | None = None,
) -> None:
    """Persist one AI interaction: the quota, admin usage / cost reporting and the AI disclosure report
    read it. Without a paper it is charged to the caller all the same."""
    if not db_is_ready():
        return
    try:
        pid = uuid.UUID(paper_id) if paper_id else None
    except ValueError:
        return

    task_map = {t.value.lower(): t for t in TaskType}
    task = task_map.get(task_type.lower(), TaskType.CHAT)
    input_text = user_input[:10_000]
    output_text = ai_output[:50_000]
    tokens = tokens_used
    if tokens is None:
        tokens = estimate_tokens(input_text) + estimate_tokens(output_text)

    try:
        with get_db() as db:
            # Not the whole row: a paper carries its text and every image it uses.
            paper = db.query(Paper.user_id).filter(Paper.id == pid).first() if pid else None
            # Charge whoever acted (a collaborator pays for their own use), else the owner.
            payer = current_actor.get() or (paper.user_id if paper else None)
            if payer is None and paper is None:
                return
            # Raw task name: TaskType has no EDIT member, so "edit" would otherwise be stored as CHAT.
            metadata: dict[str, str] = {"task": task_type.lower()}
            if revision_id:
                metadata["revision_id"] = revision_id
            if llm_provider:
                metadata["llm_provider"] = llm_provider
            if llm_model:
                metadata["llm_model"] = llm_model
            session = AiSession(
                paper_id=pid if paper else None,
                user_id=payer,
                task_type=task,
                user_input=input_text,
                ai_output=output_text,
                tokens_used=max(int(tokens), 0),
                metadata_=metadata,
            )
            db.add(session)
    except Exception:
        # Usage tracking must never break the chat pipeline.
        return


def keep_usage_of(db: Session, paper_id: uuid.UUID) -> None:
    """Before a paper is deleted: what its AI calls cost stays on the account, without what they said.

    Otherwise deleting the paper would give the quota back.
    """
    tokens = effective_tokens_expr()
    db.query(AiSession).filter(AiSession.paper_id == paper_id, AiSession.user_id.is_not(None), tokens > 0).update(
        {
            AiSession.paper_id: None,
            AiSession.section_id: None,
            AiSession.tokens_used: tokens,
            AiSession.user_input: "",
            AiSession.ai_output: "",
        },
        synchronize_session=False,
    )
