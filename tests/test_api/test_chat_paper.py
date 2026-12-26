"""A chat message carries the text it is about: the saved paper is neither read nor changed."""

from __future__ import annotations

import pytest
from langchain_core.messages import AIMessageChunk
from sqlalchemy import event
from sqlalchemy.engine import Engine

from src.config import get_settings
from src.db.engine import init_db, reset_db_state
from src.services import chat_texts
from src.services.quota_policy import reset_rate_limit_state
from tests.test_api.auth_helpers import register_user_via_verification

SAVED = "\\documentclass{article}\\begin{document}Saved\\end{document}"
TYPED = "\\documentclass{article}\\begin{document}Typed a moment ago\\end{document}"


@pytest.fixture
def paper_db(monkeypatch, tmp_path):
    url = f"sqlite:///{tmp_path}/chat.db"
    monkeypatch.setenv("DATABASE_URL", url)
    monkeypatch.setenv("DIRECT_DATABASE_URL", url)
    monkeypatch.setenv("AUTH_SECRET_KEY", "test-secret-key-for-jwt-signing-32chars")
    monkeypatch.setenv("APP_ENV", "test")
    for name in ("SMTP_HOST", "SMTP_FROM", "SMTP_USER", "SMTP_PASSWORD"):
        monkeypatch.setenv(name, "")
    get_settings.cache_clear()
    reset_db_state()
    init_db()
    reset_rate_limit_state()
    chat_texts.kept_texts.clear()
    yield
    chat_texts.kept_texts.clear()
    reset_rate_limit_state()
    reset_db_state()
    get_settings.cache_clear()


@pytest.fixture
def asked_model(monkeypatch):
    """The chat model: answers "Hello" and remembers what it was shown."""
    shown: list[str] = []

    class Model:
        async def astream(self, messages):
            shown.append(str(messages))
            yield AIMessageChunk(content="Hello")

    monkeypatch.setattr("src.services.chat_stream.get_llm", lambda **_: Model())
    return shown


@pytest.fixture
def statements():
    seen: list[str] = []

    def record(_conn, _cursor, statement, _params, _context, _many):
        seen.append(statement)

    event.listen(Engine, "before_cursor_execute", record)
    yield seen
    event.remove(Engine, "before_cursor_execute", record)


@pytest.mark.asyncio
async def test_a_chat_message_leaves_the_saved_paper_alone(client, paper_db, asked_model, statements):
    account = await register_user_via_verification(
        client, name="Writer", email="writer@uni.edu", password="SecurePass1"
    )
    headers = {"Authorization": f"Bearer {account['access_token']}"}
    created = await client.post("/api/v1/papers", headers=headers, json={"name": "P", "latex": SAVED})
    paper_id = created.json()["id"]
    before = (await client.get(f"/api/v1/papers/{paper_id}", headers=headers)).json()
    message = {
        "message": "What is this paper about?",
        "session_id": paper_id,
        "task": "chat",
        "latex_content_hash": "h1",
    }

    for body in ({**message, "latex_content": TYPED}, message):
        statements.clear()
        answer = await client.post("/api/v1/chat/stream", headers=headers, json=body)
        assert "event: done" in answer.text
        assert "Typed a moment ago" in asked_model[-1]
        assert not [sql for sql in statements if "raw_latex" in sql or "papers.metadata" in sql]

    after = (await client.get(f"/api/v1/papers/{paper_id}", headers=headers)).json()
    assert after == before
