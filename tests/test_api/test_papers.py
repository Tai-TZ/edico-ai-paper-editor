import asyncio
import contextlib
import io
import os
import uuid
import zipfile

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import event, func, select
from sqlalchemy.dialects import postgresql
from sqlalchemy.orm import Session

from src.config import get_settings
from src.db.engine import _get_engine, get_db, init_db, reset_db_state
from src.db.models import Paper, PaperAsset
from src.db.paper_repository import DatabaseSessionStore
from src.main import app
from src.models.schemas import CompileResponse
from src.services.changes_export import MarkedUpSource
from src.services.collab_room import _write_back
from src.services.paper_service import apply_paper_update
from tests.test_api.auth_helpers import register_user_via_verification


@pytest.fixture
def papers_db(monkeypatch):
    db_path = os.path.join(os.path.dirname(__file__), "_test_papers.db")
    if os.path.exists(db_path):
        os.remove(db_path)
    url = f"sqlite:///{db_path}"
    monkeypatch.setenv("DATABASE_URL", url)
    monkeypatch.setenv("DIRECT_DATABASE_URL", url)
    monkeypatch.setenv("AUTH_SECRET_KEY", "test-secret-key-for-jwt-signing-32chars")
    monkeypatch.setenv("APP_ENV", "test")
    monkeypatch.setenv("SMTP_HOST", "")
    monkeypatch.setenv("SMTP_FROM", "")
    monkeypatch.setenv("SMTP_USER", "")
    monkeypatch.setenv("SMTP_PASSWORD", "")
    get_settings.cache_clear()
    reset_db_state()
    init_db()
    yield
    reset_db_state()
    get_settings.cache_clear()
    if os.path.exists(db_path):
        try:
            os.remove(db_path)
        except OSError:
            pass


async def _register(client, email: str, name: str = "Test User") -> str:
    body = await register_user_via_verification(
        client,
        name=name,
        email=email,
        password="SecurePass1",
    )
    return body["access_token"]


@pytest.mark.asyncio
async def test_papers_crud_isolated_per_user(client, papers_db):
    token_a = await _register(client, "user-a@uni.edu", "User A")
    token_b = await _register(client, "user-b@uni.edu", "User B")
    headers_a = {"Authorization": f"Bearer {token_a}"}
    headers_b = {"Authorization": f"Bearer {token_b}"}

    create = await client.post(
        "/api/v1/papers",
        headers=headers_a,
        json={"name": "My Paper", "latex": "\\documentclass{article}"},
    )
    assert create.status_code == 201
    paper_id = create.json()["id"]
    assert create.json()["name"] == "My Paper"

    listed_a = await client.get("/api/v1/papers", headers=headers_a)
    assert listed_a.status_code == 200
    assert len(listed_a.json()) == 1
    assert listed_a.json()[0]["id"] == paper_id

    listed_b = await client.get("/api/v1/papers", headers=headers_b)
    assert listed_b.status_code == 200
    assert listed_b.json() == []

    forbidden = await client.get(f"/api/v1/papers/{paper_id}", headers=headers_b)
    assert forbidden.status_code == 404

    updated = await client.patch(
        f"/api/v1/papers/{paper_id}",
        headers=headers_a,
        json={"name": "Renamed Paper", "latex": "\\documentclass{article}\\begin{document}\\end{document}"},
    )
    assert updated.status_code == 200
    assert updated.json()["name"] == "Renamed Paper"

    deleted = await client.delete(f"/api/v1/papers/{paper_id}", headers=headers_a)
    assert deleted.status_code == 204

    empty = await client.get("/api/v1/papers", headers=headers_a)
    assert empty.json() == []


@pytest.mark.asyncio
async def test_delete_paper_with_suggestions(client, papers_db):
    from src.db.engine import get_db
    from src.db.models import Suggestion, SuggestionStatus, SuggestionType, User
    from src.services.paper_service import get_paper

    token = await _register(client, "del-sugg@uni.edu", "Delete Sugg User")
    headers = {"Authorization": f"Bearer {token}"}

    create = await client.post(
        "/api/v1/papers",
        headers=headers,
        json={"name": "Paper with suggestions", "latex": "\\documentclass{article}"},
    )
    assert create.status_code == 201
    paper_id = create.json()["id"]

    with get_db() as db:
        user = db.query(User).filter(User.email == "del-sugg@uni.edu").one()
        paper = get_paper(db, user.id, uuid.UUID(paper_id))
        assert paper is not None
        ai_session = paper.ai_sessions[0]
        db.add(
            Suggestion(
                session_id=ai_session.id,
                suggestion_type=SuggestionType.STYLE,
                original_text="original",
                suggested_text="suggested",
                status=SuggestionStatus.PENDING,
            )
        )
        db.commit()

    deleted = await client.delete(f"/api/v1/papers/{paper_id}", headers=headers)
    assert deleted.status_code == 204

    empty = await client.get("/api/v1/papers", headers=headers)
    assert empty.json() == []


@pytest.mark.asyncio
async def test_papers_requires_auth(client, papers_db):
    res = await client.get("/api/v1/papers")
    assert res.status_code == 401


@pytest.mark.asyncio
async def test_share_token_survives_metadata_patch(client, papers_db):
    token = await _register(client, "share-meta@uni.edu", "Share Meta User")
    headers = {"Authorization": f"Bearer {token}"}

    create = await client.post(
        "/api/v1/papers",
        headers=headers,
        json={"name": "Shared Paper", "latex": "\\documentclass{article}"},
    )
    assert create.status_code == 201
    paper_id = create.json()["id"]

    share = await client.post(f"/api/v1/papers/{paper_id}/share", headers=headers)
    assert share.status_code == 200
    share_token = share.json()["token"]
    assert share_token

    patched = await client.patch(
        f"/api/v1/papers/{paper_id}",
        headers=headers,
        json={
            "latex": "\\documentclass{article}\\begin{document}Hello\\end{document}",
            "metadata": {"mainFile": "main.tex", "compiler": "pdflatex", "files": []},
        },
    )
    assert patched.status_code == 200

    status = await client.get(f"/api/v1/papers/{paper_id}/share", headers=headers)
    assert status.status_code == 200
    assert status.json()["enabled"] is True
    assert status.json()["token"] == share_token

    public = await client.get(f"/api/v1/share/{share_token}")
    assert public.status_code == 200
    assert public.json()["name"] == "Shared Paper"


@pytest.mark.asyncio
async def test_patch_merges_partial_files(client, papers_db):
    token = await _register(client, "merge-files@uni.edu", "Merge Files User")
    headers = {"Authorization": f"Bearer {token}"}

    create = await client.post(
        "/api/v1/papers",
        headers=headers,
        json={
            "name": "Multi-file",
            "latex": "main content",
            "metadata": {
                "files": [
                    {"path": "main.tex", "content": "main content"},
                    {"path": "refs.bib", "content": "@article{a, title={A}}"},
                ],
                "mainFile": "main.tex",
            },
        },
    )
    assert create.status_code == 201
    paper_id = create.json()["id"]

    patched = await client.patch(
        f"/api/v1/papers/{paper_id}",
        headers=headers,
        json={
            "latex": "updated main",
            "metadata": {"files": [{"path": "main.tex", "content": "updated main"}]},
        },
    )
    assert patched.status_code == 200
    files = {f["path"]: f["content"] for f in patched.json()["metadata"]["files"]}
    assert files["main.tex"] == "updated main"
    assert files["refs.bib"] == "@article{a, title={A}}"


async def _thesis(client, headers) -> str:
    files = [
        {"path": "main.tex", "content": "\\input{chapters/intro}"},
        {"path": "chapters/intro.tex", "content": "Introduction"},
        {"path": "refs.bib", "content": ""},
    ]
    created = await client.post(
        "/api/v1/papers",
        headers=headers,
        json={"latex": files[0]["content"], "metadata": {"files": files, "mainFile": "main.tex"}},
    )
    return f"/api/v1/papers/{created.json()['id']}"


async def _files(client, headers, paper: str) -> dict[str, str]:
    stored = (await client.get(paper, headers=headers)).json()["metadata"]["files"]
    return {file["path"]: file["content"] for file in stored}


@pytest.mark.asyncio
async def test_a_file_can_be_deleted_and_renamed(client, papers_db):
    headers = {"Authorization": f"Bearer {await _register(client, 'files@uni.edu')}"}
    paper = await _thesis(client, headers)
    deleted = await client.patch(paper, headers=headers, json={"removed_files": ["refs.bib", "never-there.tex"]})
    assert deleted.json()["version"] == 1
    assert list(await _files(client, headers, paper)) == ["main.tex", "chapters/intro.tex"]

    renamed = {"path": "chapters/background.tex", "content": "Introduction"}
    changes = {"removed_files": ["chapters/intro.tex"], "metadata": {"files": [renamed]}}
    await client.patch(paper, headers=headers, json=changes)
    assert await _files(client, headers, paper) == {
        "main.tex": "\\input{chapters/intro}",
        "chapters/background.tex": "Introduction",
    }


@pytest.mark.asyncio
async def test_the_main_file_is_renamed_but_never_deleted(client, papers_db):
    headers = {"Authorization": f"Bearer {await _register(client, 'main@uni.edu')}"}
    paper = await _thesis(client, headers)
    refused = await client.patch(paper, headers=headers, json={"removed_files": ["refs.bib", "main.tex"]})
    assert refused.status_code == 422 and refused.json()["detail"] == {"code": "main_file_removed"}
    assert len(await _files(client, headers, paper)) == 3

    metadata = {"files": [{"path": "thesis.tex", "content": "x"}], "mainFile": "thesis.tex"}
    renamed = {"latex": "x", "removed_files": ["main.tex"], "metadata": metadata}
    assert (await client.patch(paper, headers=headers, json=renamed)).is_success
    stored = (await client.get(paper, headers=headers)).json()
    assert stored["latex"] == "x" and stored["metadata"]["mainFile"] == "thesis.tex"
    assert "main.tex" not in await _files(client, headers, paper)


@pytest.mark.asyncio
async def test_choosing_another_main_file_changes_the_papers_text(client, papers_db):
    headers = {"Authorization": f"Bearer {await _register(client, 'other@uni.edu')}"}
    paper = await _thesis(client, headers)
    await client.patch(paper, headers=headers, json={"metadata": {"mainFile": "chapters/intro.tex"}})
    assert (await client.get(paper, headers=headers)).json()["latex"] == "Introduction"


@pytest.mark.asyncio
async def test_a_new_file_does_not_hide_the_text_of_a_paper_without_a_file_list(client, papers_db):
    headers = {"Authorization": f"Bearer {await _register(client, 'nolist@uni.edu')}"}
    created = await client.post("/api/v1/papers", headers=headers, json={"latex": "my text"})
    paper = f"/api/v1/papers/{created.json()['id']}"
    await client.patch(paper, headers=headers, json={"metadata": {"files": [{"path": "refs.bib", "content": ""}]}})
    assert await _files(client, headers, paper) == {"main.tex": "my text", "refs.bib": ""}


@pytest.mark.asyncio
async def test_a_deleted_file_can_be_found_in_the_history(client, papers_db):
    """The automatic versions are half an hour apart: what was written since the last one must not be lost."""
    headers = {"Authorization": f"Bearer {await _register(client, 'history@uni.edu')}"}
    paper = await _thesis(client, headers)

    async def versions() -> list[dict[str, str]]:
        listed = (await client.get(f"{paper}/snapshots", headers=headers)).json()["snapshots"]
        details = [(await client.get(f"{paper}/snapshots/{v['id']}", headers=headers)).json() for v in listed]
        return [{file["path"]: file["content"] for file in version["files"]} for version in details]

    chapter = {"path": "chapters/intro.tex", "content": "An hour of work"}
    await client.patch(paper, headers=headers, json={"metadata": {"files": [chapter]}})
    assert [version["chapters/intro.tex"] for version in await versions()] == ["Introduction"]

    moved = {"path": "intro.tex", "content": "An hour of work"}
    await client.patch(
        paper, headers=headers, json={"removed_files": ["chapters/intro.tex"], "metadata": {"files": [moved]}}
    )
    await client.patch(paper, headers=headers, json={"removed_files": ["refs.bib"]})  # it was empty
    assert len(await versions()) == 1

    await client.patch(paper, headers=headers, json={"removed_files": ["intro.tex"]})
    newest, _oldest = await versions()
    assert newest["intro.tex"] == "An hour of work"

    await client.patch(paper, headers=headers, json={"metadata": {"files": [moved]}})
    await client.patch(paper, headers=headers, json={"removed_files": ["intro.tex"]})
    assert len(await versions()) == 2  # the newest one has it already


@pytest.mark.asyncio
async def test_images_can_be_deleted_and_renamed(client, papers_db):
    headers = {"Authorization": f"Bearer {await _register(client, 'images@uni.edu')}"}
    paper = await _thesis(client, headers)
    await client.patch(paper, headers=headers, json={"assets": [FIGURE, {**FIGURE, "name": "plot.png"}]})

    async def change(*changes: dict):
        return await client.patch(paper, headers=headers, json={"asset_changes": [*changes]})

    async def names() -> list[str]:
        stored = (await client.get(paper, headers=headers)).json()
        assert stored["version"] == 0  # the text did not change
        return [image["name"] for image in stored["metadata"]["assets"]]

    await change({"name": "plot.png", "new_name": "Plot.png"}, {"name": "gone.png"})
    assert await names() == [FIGURE["name"], "Plot.png"]
    taken = await change({"name": "Plot.png", "new_name": FIGURE["name"].upper()})
    assert taken.status_code == 409 and taken.json()["detail"] == {"code": "asset_name_taken"}
    swap = [("Plot.png", "x.png"), (FIGURE["name"], "Plot.png"), ("x.png", FIGURE["name"])]
    assert (await change(*({"name": old, "new_name": new} for old, new in swap))).is_success
    assert await names() == ["Plot.png", FIGURE["name"]]
    await change({"name": FIGURE["name"]})
    assert await names() == ["Plot.png"]


@pytest.mark.asyncio
async def test_images_over_the_limit_are_refused_in_every_way_of_saving(client, papers_db, monkeypatch):
    monkeypatch.setattr("src.services.paper_assets.MAX_TOTAL_CHARS", len(FIGURE["dataUrl"]))
    headers = {"Authorization": f"Bearer {await _register(client, 'room@uni.edu')}"}
    paper_id = await _paper_with_a_figure(client, headers, stored_by="this version")
    paper, session = f"/api/v1/papers/{paper_id}", f"/api/v1/sessions/{paper_id}"
    two = [FIGURE, {**FIGURE, "name": "plot.png"}]
    for method, url, body in [
        ("PATCH", paper, {"latex": "lost", "assets": two[1:]}),
        ("PATCH", paper, {"metadata": {"assets": two}}),
        ("PATCH", session, {"metadata": {"assets": two}}),
        ("POST", "/api/v1/papers", {"name": "Second", "metadata": {"assets": two}}),
    ]:
        refused = await client.request(method, url, headers=headers, json=body)
        assert refused.status_code == 413, (method, url)
        assert refused.json()["detail"]["code"] == "images_too_large"
    stored = (await client.get(paper, headers=headers)).json()
    assert stored["latex"] == FIGURE_TEX and stored["metadata"]["assets"] == [FIGURE]
    assert len((await client.get("/api/v1/papers", headers=headers)).json()) == 1


@pytest.mark.asyncio
async def test_delete_paper_lets_the_database_cascade(client, papers_db):
    """Deleting a paper must not load its AI sessions; the FK cascades remove them."""
    from src.db.models import AiSession, Suggestion, SuggestionStatus, SuggestionType, TaskType, User
    from src.services.paper_service import get_paper

    token = await _register(client, "del-cascade@uni.edu", "Cascade User")
    headers = {"Authorization": f"Bearer {token}"}
    create = await client.post(
        "/api/v1/papers", headers=headers, json={"name": "Cascade", "latex": r"\documentclass{article}"}
    )
    paper_id = create.json()["id"]
    with get_db() as db:
        user = db.query(User).filter(User.email == "del-cascade@uni.edu").one()
        paper = get_paper(db, user.id, uuid.UUID(paper_id))
        for _ in range(3):
            session = AiSession(paper_id=paper.id, user_id=user.id, task_type=TaskType.CHAT)
            db.add(session)
            db.flush()
            db.add(
                Suggestion(
                    session_id=session.id,
                    suggestion_type=SuggestionType.STYLE,
                    original_text="a",
                    suggested_text="b",
                    status=SuggestionStatus.PENDING,
                )
            )
        db.commit()

    statements: list[str] = []

    def _capture(_conn, _cursor, statement, *_args):
        statements.append(statement)

    engine = _get_engine()
    event.listen(engine, "before_cursor_execute", _capture)
    try:
        deleted = await client.delete(f"/api/v1/papers/{paper_id}", headers=headers)
    finally:
        event.remove(engine, "before_cursor_execute", _capture)
    assert deleted.status_code == 204

    assert not [s for s in statements if s.lstrip().upper().startswith("SELECT") and "FROM ai_sessions" in s]
    with get_db() as db:
        pid = uuid.UUID(paper_id)
        assert db.scalar(select(func.count()).select_from(AiSession).where(AiSession.paper_id == pid)) == 0
        assert db.scalar(select(func.count()).select_from(Suggestion)) == 0


@pytest.mark.asyncio
async def test_a_new_paper_cannot_take_over_a_share_link(client, papers_db):
    owner = {"Authorization": f"Bearer {await _register(client, 'owner@uni.edu')}"}
    stranger = {"Authorization": f"Bearer {await _register(client, 'stranger@uni.edu')}"}
    paper = (await client.post("/api/v1/papers", headers=owner, json={"name": "Mine", "latex": "x"})).json()
    token = (await client.post(f"/api/v1/papers/{paper['id']}/share", headers=owner)).json()["token"]
    copy = {
        "name": "Theirs",
        "latex": "y",
        "metadata": {"share": {"token": token, "enabled": True}, "mainFile": "a.tex"},
    }
    made = await client.post("/api/v1/papers", headers=stranger, json=copy)
    assert made.status_code == 201 and made.json()["metadata"]["mainFile"] == "a.tex"

    await client.delete(f"/api/v1/papers/{paper['id']}/share", headers=owner)
    assert (await client.get(f"/api/v1/share/{token}")).status_code == 404


PNG = (
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAA"
    "AABJRU5ErkJggg=="
)
FIGURE = {"name": "figures/fig.png", "mimeType": "image/png", "dataUrl": PNG}
FIGURE_TEX = "\\documentclass{article}\\begin{document}\\includegraphics{figures/fig.png}\\end{document}"


async def _paper_with_a_figure(client, headers, *, stored_by: str) -> str:
    created = await client.post(
        "/api/v1/papers", headers=headers, json={"latex": FIGURE_TEX, "metadata": {"assets": [FIGURE]}}
    )
    assert created.status_code == 201 and created.json()["metadata"]["assets"] == [FIGURE]
    paper_id = created.json()["id"]
    if stored_by == "older version":  # it kept images inside the metadata
        with get_db() as db:
            db.query(PaperAsset).delete()
            db.get(Paper, uuid.UUID(paper_id)).metadata_ = {"assets": [FIGURE]}
    return paper_id


@pytest.mark.asyncio
@pytest.mark.parametrize("stored_by", ["this version", "older version"])
async def test_everything_that_shows_a_paper_has_its_images(client, papers_db, monkeypatch, stored_by):
    headers = {"Authorization": f"Bearer {await _register(client, 'figures@uni.edu')}"}
    paper_id = await _paper_with_a_figure(client, headers, stored_by=stored_by)
    url = f"/api/v1/papers/{paper_id}"

    assert (await client.get(url, headers=headers)).json()["metadata"]["assets"] == [FIGURE]
    session = await client.get(f"/api/v1/sessions/{paper_id}", headers=headers)
    assert session.json()["metadata"]["assets"] == [FIGURE]

    word = await client.get(f"{url}/export/docx", headers=headers)
    with zipfile.ZipFile(io.BytesIO(word.content)) as document:
        assert [name for name in document.namelist() if name.startswith("word/media/")]

    marked_up = {}

    def fake_compile(request, *, owner_key=""):
        marked_up["assets"] = [asset.name for asset in request.assets]
        return CompileResponse(success=True, pdf_base64="JVBERg==")

    monkeypatch.setattr("src.api.snapshot_routes.compile_latex", fake_compile)
    monkeypatch.setattr(
        "src.api.snapshot_routes.marked_up_source",
        lambda old, files, main: MarkedUpSource(latex="x", main_file=main),
    )
    version = (await client.post(f"{url}/snapshots", headers=headers, json={"label": "v1"})).json()["id"]
    assert (await client.get(f"{url}/snapshots/{version}/changes", headers=headers)).status_code == 200
    assert marked_up["assets"] == ["figures/fig.png"]

    link = (await client.post(f"{url}/share", headers=headers)).json()["token"]
    assert (await client.get(f"/api/v1/share/{link}")).json()["metadata"]["assets"] == [FIGURE]


@pytest.mark.asyncio
@pytest.mark.parametrize("stored_by", ["this version", "older version"])
async def test_no_way_of_saving_loses_an_image(client, papers_db, stored_by):
    headers = {"Authorization": f"Bearer {await _register(client, 'keep@uni.edu')}"}
    paper_id = await _paper_with_a_figure(client, headers, stored_by=stored_by)
    paper, session = f"/api/v1/papers/{paper_id}", f"/api/v1/sessions/{paper_id}"
    saves = [
        ("PATCH", paper, {"latex": "a", "metadata": {"files": [{"path": "main.tex", "content": "a"}]}}),
        ("PATCH", paper, {"metadata": {"chat_threads": [{"id": "t"}]}}),
        ("PATCH", paper, {"name": "Renamed"}),
        ("PATCH", session, {"latex_content": "b", "metadata": {"compiler": "xelatex"}}),
        ("POST", f"{paper}/share", None),
        ("DELETE", f"{paper}/share", None),
    ]
    for method, url, body in saves:
        saved = await client.request(method, url, headers=headers, json=body)
        assert saved.status_code in (200, 204), saved.text
        assert (await client.get(paper, headers=headers)).json()["metadata"]["assets"] == [FIGURE], (method, url)


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "upload",
    [{"name": "n" * 513, "dataUrl": "data:,x"}, {"name": "empty.png", "dataUrl": ""}, {"dataUrl": "data:,x"}],
    ids=["name too long", "no data", "no name"],
)
async def test_an_image_that_cannot_be_stored_is_refused(client, papers_db, upload):
    """Left out without a word, it would be gone at the next reload."""
    headers = {"Authorization": f"Bearer {await _register(client, 'refused@uni.edu')}"}
    paper_id = (await client.post("/api/v1/papers", headers=headers, json={})).json()["id"]
    res = await client.patch(f"/api/v1/papers/{paper_id}", headers=headers, json={"assets": [upload]})
    assert res.status_code == 422


@pytest.mark.asyncio
async def test_every_writer_of_the_metadata_locks_the_paper_first(client, papers_db):
    """Of two saves at once, the second must start from what the first wrote. SQLite has no row locks,
    so this checks the SQL Postgres gets."""
    headers = {"Authorization": f"Bearer {await _register(client, 'locks@uni.edu')}"}
    paper_id = (await client.post("/api/v1/papers", headers=headers, json={"latex": "x"})).json()["id"]
    paper, session = f"/api/v1/papers/{paper_id}", f"/api/v1/sessions/{paper_id}"
    selects: list[str] = []

    def record(state) -> None:
        if state.is_select:
            selects.append(str(state.statement.compile(dialect=postgresql.dialect())))

    async def through_the_api(method: str, url: str, body: dict | None = None) -> None:
        assert (await client.request(method, url, headers=headers, json=body)).is_success

    store = DatabaseSessionStore()
    writers = {
        "save": lambda: through_the_api("PATCH", paper, {"metadata": {"compiler": "xelatex"}}),
        "session": lambda: through_the_api("PATCH", session, {"metadata": {"compiler": "pdflatex"}}),
        "share": lambda: through_the_api("POST", f"{paper}/share"),
        "unshare": lambda: through_the_api("DELETE", f"{paper}/share"),
        "audit": lambda: asyncio.to_thread(store.set_logic_audit_report, paper_id, {"summary": "ok"}),
        "create again": lambda: asyncio.to_thread(store.create, paper_id, metadata={"a": 1}),
        "live": lambda: asyncio.to_thread(_write_back, uuid.UUID(paper_id), b"state", {"main.tex": "y"}),
    }
    event.listen(Session, "do_orm_execute", record)
    try:
        for name, write in writers.items():
            selects.clear()
            await write()
            assert [s for s in selects if "FROM papers" in s and "FOR NO KEY UPDATE" in s], name
    finally:
        event.remove(Session, "do_orm_execute", record)


MINIMAL = {"Prefer": "return=minimal"}


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("url", "body", "saved"),
    [
        pytest.param(
            "/chat/stream",
            {"message": "Hi", "latex_content": "typed", "latex_content_hash": "1", "active_file_content": "typed"},
            lambda paper: paper.metadata_["files"][0]["content"],
            id="chat",
        ),
        pytest.param("/edit/style", {"text": "A sentence."}, lambda paper: paper.raw_latex, id="edit style"),
    ],
)
async def test_a_question_to_dico_keeps_what_was_saved_meanwhile(client, papers_db, monkeypatch, url, body, saved):
    """It reads the paper first, and a co-author can save before it writes."""

    async def no_model(*_args, **_kwargs):
        return {}

    monkeypatch.setattr("src.services.chat_stream.classify_intent", no_model)  # ends the message, after its saves
    monkeypatch.setattr("src.api.routes.agent.ainvoke", no_model)
    headers = {"Authorization": f"Bearer {await _register(client, 'meanwhile@uni.edu')}"}
    texts = ["text 0"]
    paper = {"latex": texts[0], "metadata": {"files": [{"path": "main.tex", "content": texts[0]}]}}
    paper_id = (await client.post("/api/v1/papers", headers=headers, json=paper)).json()["id"]
    read = DatabaseSessionStore.get

    def read_and_then_someone_saves(self, *args, **kwargs):
        session = read(self, *args, **kwargs)
        texts.append(f"text {len(texts)}")
        with get_db() as db:
            files = [{"path": "main.tex", "content": texts[-1]}]
            apply_paper_update(db, db.query(Paper).one(), latex=texts[-1], metadata={"files": files})
        return session

    monkeypatch.setattr(DatabaseSessionStore, "get", read_and_then_someone_saves)
    answer = await client.post(f"/api/v1{url}", headers=headers, json={"session_id": paper_id, **body})
    assert answer.is_success
    with get_db() as db:
        assert saved(db.query(Paper).one()) == texts[-1]


@pytest.mark.asyncio
async def test_a_save_can_ask_for_a_short_answer(client, papers_db):
    headers = {"Authorization": f"Bearer {await _register(client, 'short@uni.edu')}"}
    paper_id = await _paper_with_a_figure(client, headers, stored_by="this version")
    paper = f"/api/v1/papers/{paper_id}"

    saved = await client.patch(paper, headers={**headers, **MINIMAL}, json={"latex": "v1", "expected_version": 0})
    assert saved.status_code == 200 and saved.headers["Preference-Applied"] == "return=minimal"
    stored = (await client.get(paper, headers=headers)).json()
    assert (stored["latex"], stored["version"]) == ("v1", 1)
    updated_at = saved.json().pop("updated_at")
    assert updated_at.startswith(stored["updated_at"])  # read back, it has no time zone
    assert saved.json() == {**{key: stored[key] for key in ("id", "version", "shared")}, "updated_at": updated_at}

    stale = await client.patch(paper, headers={**headers, **MINIMAL}, json={"latex": "v3", "expected_version": 0})
    assert stale.status_code == 409
    assert stale.json()["detail"] == {"code": "paper_version_conflict", "current_version": 1}


@pytest.mark.asyncio
@pytest.mark.parametrize("prefer", [None, "return=representation", "respond-async"])
async def test_other_clients_still_get_the_whole_paper(client, papers_db, prefer):
    headers = {"Authorization": f"Bearer {await _register(client, 'whole@uni.edu')}"}
    paper_id = await _paper_with_a_figure(client, headers, stored_by="this version")
    if prefer:
        headers["Prefer"] = prefer
    saved = await client.patch(f"/api/v1/papers/{paper_id}", headers=headers, json={"latex": "v1"})
    assert saved.json()["latex"] == "v1" and saved.json()["metadata"]["assets"] == [FIGURE]
    assert "Preference-Applied" not in saved.headers


@pytest.mark.asyncio
async def test_a_paper_is_compressed_unless_it_carries_images(client, papers_db):
    headers = {"Authorization": f"Bearer {await _register(client, 'gzip@uni.edu')}"}
    created = await client.post("/api/v1/papers", headers=headers, json={"latex": FIGURE_TEX * 20})
    paper = f"/api/v1/papers/{created.json()['id']}"
    assert (await client.get(paper, headers=headers)).headers["content-encoding"] == "gzip"
    await client.patch(paper, headers=headers, json={"assets": [FIGURE]})
    assert "content-encoding" not in (await client.get(paper, headers=headers)).headers


@pytest.mark.asyncio
async def test_a_write_is_stored_before_it_is_answered(papers_db):
    """The client may send its next save at once: were this one not stored yet, that would get a 409 for the
    client's own version."""
    seen = []

    async def watched(scope, receive, send):
        async def look_first(message):
            if message["type"] == "http.response.start":
                with get_db() as db:  # another connection: it sees committed rows only
                    paper = db.query(Paper).one_or_none()
                    seen.append(paper and (paper.title, (paper.metadata_.get("share") or {}).get("enabled")))
            await send(message)

        await app(scope, receive, look_first)

    async with AsyncClient(transport=ASGITransport(app=watched), base_url="http://test") as client:
        headers = {"Authorization": f"Bearer {await _register(client, 'order@uni.edu')}"}
        seen.clear()
        created = await client.post("/api/v1/papers", headers=headers, json={"name": "Draft"})
        url = f"/api/v1/papers/{created.json()['id']}"
        await client.patch(url, headers=headers, json={"name": "Final"})
        await client.post(f"{url}/share", headers=headers)
        await client.delete(f"{url}/share", headers=headers)
        await client.delete(url, headers=headers)
    assert seen == [("Draft", None), ("Final", None), ("Final", True), ("Final", False), None]


@pytest.mark.asyncio
async def test_no_query_runs_on_the_event_loop(client, papers_db, monkeypatch):
    """One slow query there would hold up every other request."""
    headers = {"Authorization": f"Bearer {await _register(client, 'loop@uni.edu')}"}
    monkeypatch.setattr("src.api.snapshot_routes.marked_up_source", lambda *_: MarkedUpSource("x", "main.tex"))
    on_the_loop: list[str] = []

    def record(conn, cursor, statement, parameters, context, executemany) -> None:
        with contextlib.suppress(RuntimeError):
            asyncio.get_running_loop()
            on_the_loop.append(statement)

    engine = _get_engine()
    event.listen(engine, "before_cursor_execute", record)
    try:
        created = await client.post("/api/v1/papers", headers=headers, json={"latex": FIGURE_TEX})
        paper_id = created.json()["id"]
        paper, session = f"/api/v1/papers/{paper_id}", f"/api/v1/sessions/{paper_id}"
        version = (await client.post(f"{paper}/snapshots", headers=headers, json={"label": "v1"})).json()["id"]
        link = (await client.post(f"{paper}/share", headers=headers)).json()["token"]
        requests = [
            ("GET", paper, None),
            ("PATCH", paper, {"latex": "a"}),
            ("GET", f"{paper}/share", None),
            ("GET", f"/api/v1/share/{link}", None),
            ("GET", f"{paper}/export/docx", None),
            ("GET", f"{paper}/snapshots/{version}/changes?format=tex", None),
            ("POST", "/api/v1/sessions", {"id": paper_id}),
            ("GET", session, None),
            ("PATCH", session, {"latex_content": "b"}),
            ("GET", f"{session}/revisions", None),
            ("GET", f"{session}/citations", None),
            ("DELETE", f"{paper}/share", None),
            ("DELETE", paper, None),
        ]
        for method, url, body in requests:
            assert (await client.request(method, url, headers=headers, json=body)).is_success, (method, url)
            assert on_the_loop == [], (method, url)
    finally:
        event.remove(engine, "before_cursor_execute", record)


@pytest.mark.asyncio
async def test_small_requests_leave_the_long_columns_alone(client, papers_db):
    headers = {"Authorization": f"Bearer {await _register(client, 'columns@uni.edu')}"}
    created = await client.post("/api/v1/papers", headers=headers, json={"latex": "v0"})
    paper = f"/api/v1/papers/{created.json()['id']}"
    await client.post(f"{paper}/snapshots", headers=headers, json={"label": "v0"})
    run: list[str] = []

    def record(conn, cursor, statement, parameters, context, executemany) -> None:
        run.append(statement)

    engine = _get_engine()
    event.listen(engine, "before_cursor_execute", record)
    try:
        assert (await client.get(f"{paper}/share", headers=headers)).json()["enabled"] is False
        assert not [sql for sql in run if "papers.raw_latex" in sql]

        run.clear()
        assert (await client.patch(paper, headers=headers, json={"latex": "v1"})).is_success
        versions = [sql for sql in run if "FROM paper_snapshots" in sql]
        assert versions and not [sql for sql in versions if "paper_snapshots.files" in sql]  # it is recent enough

        run.clear()
        deleted = await client.delete(paper, headers=headers)
        assert deleted.is_success
        assert not [sql for sql in run if "papers.raw_latex" in sql]
    finally:
        event.remove(engine, "before_cursor_execute", record)
