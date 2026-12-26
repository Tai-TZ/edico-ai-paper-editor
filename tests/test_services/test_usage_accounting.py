"""Every AI call counts towards the caller's quota, however it was made and whatever happens to the paper."""

from __future__ import annotations

import asyncio
import uuid

import pytest
from langchain_core.messages import AIMessageChunk

from src.config import get_settings
from src.db.engine import get_db, init_db, reset_db_state
from src.db.models import AiSession, Paper, Suggestion, User
from src.models.schemas import ChatRequest
from src.services import chat_stream
from src.services.paper_access import bind_actor
from src.services.paper_service import create_paper, delete_paper
from src.services.quota_policy import _sum_tokens_for_user
from src.services.sessions import session_store
from src.services.usage_tracking import record_ai_usage


@pytest.fixture
def user_id(tmp_path, monkeypatch):
    url = f"sqlite:///{tmp_path / 'usage.db'}"
    monkeypatch.setenv("DATABASE_URL", url)
    monkeypatch.setenv("DIRECT_DATABASE_URL", url)
    monkeypatch.setenv("APP_ENV", "test")
    get_settings.cache_clear()
    reset_db_state()
    assert init_db()
    with get_db() as db:
        user = User(email="a@test.local", full_name="A")
        db.add(user)
        db.flush()
        uid = user.id
    bind_actor(uid, None)
    yield uid
    bind_actor(None, None)
    reset_db_state()
    get_settings.cache_clear()


def _used(user_id: uuid.UUID) -> int:
    with get_db() as db:
        return _sum_tokens_for_user(db, user_id)


def _record(paper_id: str | None, **values) -> None:
    record_ai_usage(paper_id=paper_id, task_type="chat", user_input="question", ai_output="answer", **values)


@pytest.mark.parametrize("paper_id", [None, "", str(uuid.uuid4())])
def test_ai_used_without_a_paper_is_charged(user_id, paper_id):
    _record(paper_id, tokens_used=70)
    assert _used(user_id) == 70


def test_nobody_is_charged_when_the_caller_is_unknown(user_id):
    bind_actor(None, None)
    _record(None, tokens_used=70)
    with get_db() as db:
        assert db.query(AiSession).count() == 0


def test_deleting_a_paper_keeps_the_cost_and_forgets_the_words(user_id):
    with get_db() as db:
        paper_id = create_paper(db, user_id, name="p", latex="x").id
    _record(str(paper_id), tokens_used=100)
    record_ai_usage(paper_id=str(paper_id), task_type="chat", user_input="q", ai_output="x" * 400, tokens_used=0)
    assert session_store.add_revision(str(paper_id), "Intro", "old words", "new words")
    before = _used(user_id)
    assert before == 200

    with get_db() as db:
        assert delete_paper(db, user_id, paper_id)
    assert _used(user_id) == before
    with get_db() as db:
        rows = db.query(AiSession).all()
        assert [(row.paper_id, row.user_input, row.ai_output) for row in rows] == [(None, "", "")] * 2
        assert db.query(Suggestion).count() == 0 and db.query(Paper).count() == 0


class _Endless:
    """A model that never stops writing."""

    async def astream(self, _messages):
        while True:
            yield AIMessageChunk(content="word " * 40)
            await asyncio.sleep(0)


async def _read_some(request: ChatRequest, user_id: uuid.UUID, *, tokens: int) -> None:
    left = asyncio.Event()
    stream = chat_stream.stream_chat(request, cancel_event=left, user_id=user_id)
    async for chunk in stream:
        tokens -= chunk.startswith("event: token")
        if tokens <= 0:
            break
    left.set()  # as the route does when the client goes away
    await stream.aclose()


@pytest.mark.asyncio
async def test_leaving_before_the_end_is_charged_for_what_was_read(user_id, monkeypatch):
    monkeypatch.setattr(chat_stream, "get_llm", lambda **_kw: _Endless())
    request = ChatRequest(message="Explain attention.", task="chat")
    await _read_some(request, user_id, tokens=5)
    assert _used(user_id) >= 5 * 200 // 4


@pytest.mark.asyncio
async def test_a_question_that_was_refused_costs_nothing(user_id, monkeypatch):
    monkeypatch.setattr(chat_stream, "evaluate_user_request", lambda *_a, **_k: (False, "Not about a paper."))
    request = ChatRequest(message="Tell me a joke")
    await _read_some(request, user_id, tokens=1)
    assert _used(user_id) == 0


def test_a_paper_made_through_a_session_belongs_to_its_maker(user_id):
    session = session_store.create(name="From a session", latex_content="x")
    with get_db() as db:
        assert db.get(Paper, uuid.UUID(session.id)).user_id == user_id
