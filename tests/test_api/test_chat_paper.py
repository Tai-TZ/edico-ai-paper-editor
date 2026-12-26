"""What a chat answer is written from: the text sent with the message, and the other files of the paper."""

from __future__ import annotations

import json

import pytest
import pytest_asyncio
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


class Model:
    """The chat model: streams ``answer`` and remembers what it was shown."""

    def __init__(self) -> None:
        self.answer = ["Hello"]
        self.shown: list[str] = []

    async def astream(self, messages):
        self.shown.append(messages[-1].content)
        for piece in self.answer:
            yield AIMessageChunk(content=piece)


@pytest.fixture
def model(monkeypatch):
    model = Model()
    monkeypatch.setattr("src.services.chat_stream.get_llm", lambda **_: model)
    return model


@pytest.fixture
def statements():
    seen: list[str] = []

    def record(_conn, _cursor, statement, _params, _context, _many):
        seen.append(statement)

    event.listen(Engine, "before_cursor_execute", record)
    yield seen
    event.remove(Engine, "before_cursor_execute", record)


@pytest_asyncio.fixture
async def writer(client, paper_db):
    account = await register_user_via_verification(
        client, name="Writer", email="writer@uni.edu", password="SecurePass1"
    )
    return {"Authorization": f"Bearer {account['access_token']}"}


async def _create(client, headers, files: dict[str, str]) -> str:
    """A saved paper with these files, the first one being the main file."""
    main = next(iter(files))
    stored = [{"path": path, "content": text} for path, text in files.items()]
    paper = {"name": "P", "latex": files[main], "metadata": {"files": stored, "mainFile": main}}
    return (await client.post("/api/v1/papers", headers=headers, json=paper)).json()["id"]


async def _ask(client, headers, **message) -> dict:
    """The ``done`` payload of the reply."""
    answer = await client.post("/api/v1/chat/stream", headers=headers, json={"task": "chat", **message})
    return json.loads(answer.text.split("event: done\ndata: ", 1)[1].split("\n", 1)[0])


@pytest.mark.asyncio
async def test_a_chat_message_leaves_the_saved_paper_alone(client, writer, model, statements):
    created = await client.post("/api/v1/papers", headers=writer, json={"name": "P", "latex": SAVED})
    paper_id = created.json()["id"]
    before = (await client.get(f"/api/v1/papers/{paper_id}", headers=writer)).json()
    message = {"message": "What is this paper about?", "session_id": paper_id, "latex_content_hash": "h1"}

    for body in ({**message, "latex_content": TYPED}, message):
        statements.clear()
        assert (await _ask(client, writer, **body))["response"] == "Hello"
        assert "Typed a moment ago" in model.shown[-1]
        assert not [sql for sql in statements if "raw_latex" in sql or "papers.metadata" in sql]

    after = (await client.get(f"/api/v1/papers/{paper_id}", headers=writer)).json()
    assert after == before


THESIS = {
    "main.tex": "\\documentclass{book}\\begin{document}\n\\input{ch/pond}\n\\input{ch/frogs}\n\\end{document}",
    "ch/pond.tex": "\\section{Pond}\nThe pond is two metres deep.",
    "ch/frogs.tex": "\\section{Frogs}\nWe heard nine frogs.",
    "old.tex": "\\section{Old}\nNo pond had frogs.",
}


@pytest.mark.asyncio
async def test_the_answer_points_at_places_in_every_file_of_the_paper(client, writer, model):
    paper_id = await _create(client, writer, THESIS)
    model.answer = ["Nine ", "[", "2], in a pond [1][7]", ". See x[0, 1] too."]

    done = await _ask(
        client,
        writer,
        message="How many frogs were in the pond?",
        session_id=paper_id,
        latex_content=THESIS["main.tex"],
        active_file="ch/frogs.tex",
        active_file_content="\n\\section{Frogs}\nWe heard ten frogs.",
    )

    assert "We heard ten frogs." in model.shown[-1], "the open file as it is on the screen"
    assert "The pond is two metres deep." in model.shown[-1], "the other files as they were saved"
    assert "No pond had frogs." not in model.shown[-1], "a file that the paper does not use"
    assert done["response"] == "Nine [2], in a pond [1]. See x[0, 1] too."
    pond, frogs = "The pond is two metres deep.", "We heard ten frogs."
    assert done["passages"] == [
        {"n": 1, "file": "ch/pond.tex", "line": 2, "section": "Pond", "start": pond, "quote": pond},
        {"n": 2, "file": "ch/frogs.tex", "line": 3, "section": "Frogs", "start": frogs, "quote": frogs},
    ]


@pytest.mark.asyncio
@pytest.mark.parametrize("command", ["\\subfile{ch/pond}", "\\import{ch/}{pond}", "\\input{ch/pond}"])
async def test_a_chapter_is_read_whatever_command_adds_it(client, writer, model, command):
    main = f"\\documentclass{{book}}\\begin{{document}}\n{command}\n\\end{{document}}"
    paper_id = await _create(client, writer, {"main.tex": main, "ch/pond.tex": THESIS["ch/pond.tex"]})
    await _ask(client, writer, message="How deep is the pond?", session_id=paper_id, latex_content=main)
    assert "The pond is two metres deep." in model.shown[-1]


@pytest.mark.asyncio
async def test_an_answer_without_numbers_names_no_place(client, writer, model):
    created = await client.post("/api/v1/papers", headers=writer, json={"name": "P", "latex": SAVED})
    model.answer = ["Use \\cite[2]{key}."]
    done = await _ask(client, writer, message="hello", session_id=created.json()["id"], latex_content=SAVED)
    assert (done["response"], done["passages"]) == ("Use \\cite[2]{key}.", [])
