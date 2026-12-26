from __future__ import annotations

import io

import pytest
from docx import Document

from src.api import cover_letter_routes
from src.api.deps import get_current_user
from src.config import get_settings
from src.db.engine import init_db, reset_db_state
from src.main import app

LATEX = r"""\documentclass{article}
\title{Soil \emph{moisture} sensors\thanks{Funded}} % working title
\begin{document}
\begin{abstract}We tested $n=5$ sensors \cite{a} in rice fields.\end{abstract}
\end{document}"""


class _User:
    id = "cover-letter-user"


@pytest.fixture
def signed_in():
    app.dependency_overrides[get_current_user] = lambda: _User()
    yield
    app.dependency_overrides.pop(get_current_user, None)


@pytest.fixture
def user_db(monkeypatch, tmp_path):
    url = f"sqlite:///{tmp_path / 'letters.db'}"
    monkeypatch.setenv("DATABASE_URL", url)
    monkeypatch.setenv("DIRECT_DATABASE_URL", url)
    monkeypatch.setenv("APP_ENV", "test")
    get_settings.cache_clear()
    reset_db_state()
    init_db()
    yield
    reset_db_state()
    get_settings.cache_clear()


@pytest.mark.asyncio
@pytest.mark.parametrize(("path", "body"), [("facts", {"latex_content": LATEX}), ("docx", {"text": "Dear Editor,"})])
async def test_a_visitor_has_to_sign_in(client, user_db, path, body):
    assert (await client.post(f"/api/v1/cover-letter/{path}", json=body)).status_code == 401


@pytest.mark.asyncio
async def test_facts_are_the_title_and_abstract_as_plain_text(client, signed_in):
    res = await client.post("/api/v1/cover-letter/facts", json={"latex_content": LATEX})
    assert res.status_code == 200
    assert res.json() == {"title": "Soil moisture sensors", "abstract": "We tested sensors in rice fields."}


@pytest.mark.asyncio
async def test_a_paper_without_title_or_abstract_has_empty_facts(client, signed_in):
    res = await client.post("/api/v1/cover-letter/facts", json={"latex_content": "\\begin{document}Hi\\end{document}"})
    assert res.json() == {"title": "", "abstract": ""}


@pytest.mark.asyncio
async def test_the_letter_comes_back_as_a_word_file(client, signed_in):
    res = await client.post("/api/v1/cover-letter/docx", json={"text": "Dear Editor,\n\nPlease find it enclosed."})
    assert res.status_code == 200
    assert res.headers["content-type"].endswith("wordprocessingml.document")
    assert [p.text for p in Document(io.BytesIO(res.content)).paragraphs] == [
        "Dear Editor,",
        "Please find it enclosed.",
    ]
    assert (await client.post("/api/v1/cover-letter/docx", json={"text": " "})).status_code == 422


@pytest.mark.asyncio
async def test_too_many_calls_are_refused(client, signed_in):
    for _ in range(cover_letter_routes._CALLS_PER_USER.limit):
        assert (await client.post("/api/v1/cover-letter/facts", json={})).status_code == 200
    assert (await client.post("/api/v1/cover-letter/facts", json={})).status_code == 429
