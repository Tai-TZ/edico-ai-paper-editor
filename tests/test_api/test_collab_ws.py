"""Live editing (collaboration Phases B and C): the y-websocket room of a shared paper, and comments.

Each test client is a real Yjs peer (``pycrdt``) speaking the same protocol as the browser's
``y-websocket`` provider, over Starlette's TestClient WebSocket.
"""

from __future__ import annotations

import contextlib
import os
import time
import uuid

import anyio
import pytest
from fastapi.testclient import TestClient
from pycrdt import (
    Doc,
    Map,
    Text,
    YMessageType,
    YSyncMessageType,
    create_sync_message,
    create_update_message,
    handle_sync_message,
)
from sqlalchemy import delete
from starlette.websockets import WebSocketDisconnect

from src.config import get_settings
from src.db.engine import get_db, init_db, reset_db_state
from src.db.models import Paper, PaperCollaborator, PaperYDoc, User, UserTier
from src.main import app
from src.services import collab_room, collaboration_service
from src.services.billing_service import get_or_create_subscription

MAIN = "\\documentclass{article}\n\\begin{document}\nShared draft.\n\\end{document}\n"


@pytest.fixture
def api(monkeypatch):
    db_path = os.path.join(os.path.dirname(__file__), "_test_collab_ws.db")
    if os.path.exists(db_path):
        os.remove(db_path)
    url = f"sqlite:///{db_path}"
    monkeypatch.setenv("DATABASE_URL", url)
    monkeypatch.setenv("DIRECT_DATABASE_URL", url)
    monkeypatch.setenv("AUTH_SECRET_KEY", "test-secret-key-for-jwt-signing-32chars")
    monkeypatch.setenv("APP_ENV", "test")
    for name in ("SMTP_HOST", "SMTP_FROM", "SMTP_USER", "SMTP_PASSWORD"):
        monkeypatch.setenv(name, "")
    monkeypatch.setattr(collab_room, "SAVE_DELAY_SEC", 0.05)
    get_settings.cache_clear()
    reset_db_state()
    init_db()
    collab_room.reset_rooms()
    collaboration_service.reset_invite_rate_limit()
    with TestClient(app) as client:
        yield client
    collab_room.reset_rooms()
    reset_db_state()
    get_settings.cache_clear()
    import src.services.sessions as sessions_mod

    sessions_mod._store = None
    if os.path.exists(db_path):
        with contextlib.suppress(OSError):
            os.remove(db_path)


def _register(api: TestClient, email: str) -> dict:
    sent = api.post(
        "/api/v1/auth/register/send-code", json={"name": email.split("@")[0], "email": email, "password": "SecurePass1"}
    )
    code = sent.json()["dev_verification_code"]
    body = api.post("/api/v1/auth/register/verify", json={"email": email, "code": code}).json()
    return {
        "id": body["user"]["id"],
        "token": body["access_token"],
        "headers": {"Authorization": f"Bearer {body['access_token']}"},
    }


@pytest.fixture
def team(api):
    people = {name: _register(api, f"{name}@uni.edu") for name in ("owner", "editor", "viewer", "outsider")}
    with get_db() as db:
        get_or_create_subscription(db, __import__("uuid").UUID(people["owner"]["id"])).tier = UserTier.PRO
    paper = api.post(
        "/api/v1/papers",
        headers=people["owner"]["headers"],
        json={
            "name": "Live",
            "latex": MAIN,
            "metadata": {"files": [{"path": "main.tex", "content": MAIN}], "mainFile": "main.tex"},
        },
    ).json()
    for name in ("editor", "viewer"):
        invite = api.post(
            f"/api/v1/papers/{paper['id']}/collaborators/invites",
            headers=people["owner"]["headers"],
            json={"email": f"{name}@uni.edu", "role": name},
        ).json()
        token = invite["dev_invite_url"].rsplit("/", 1)[1]
        assert api.post(f"/api/v1/invites/{token}/accept", headers=people[name]["headers"]).status_code == 200
    return paper["id"], people


def _connect(api: TestClient, paper_id: str, token: str | None):
    protocols = ["edico-collab", f"bearer.{token}"] if token else ["edico-collab"]
    return api.websocket_connect(f"/api/v1/ws/collab/{paper_id}", subprotocols=protocols)


def _join(ws) -> Doc:
    """Sync a fresh local doc with the room, as y-websocket does on connect."""
    doc = Doc()
    server_step1 = ws.receive_bytes()
    assert server_step1[:2] == bytes([YMessageType.SYNC, YSyncMessageType.SYNC_STEP1])
    ws.send_bytes(handle_sync_message(server_step1[1:], doc))  # our step 2 (nothing new)
    ws.send_bytes(create_sync_message(doc))  # our step 1: ask for everything
    reply = ws.receive_bytes()
    handle_sync_message(reply[1:], doc)
    return doc


def _apply_next_update(ws, doc: Doc) -> None:
    message = ws.receive_bytes()
    assert message[:2] == bytes([YMessageType.SYNC, YSyncMessageType.SYNC_UPDATE])
    handle_sync_message(message[1:], doc)


def _edit(doc: Doc, path: str, index: int, text: str) -> bytes:
    updates: list[bytes] = []
    sub = doc.observe(lambda event: updates.append(event.update))
    doc.get("files", type=Map)[path].insert(index, text)
    doc.unobserve(sub)
    return create_update_message(updates[0])


def _wait_for(predicate, timeout=3.0):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if predicate():
            return True
        time.sleep(0.05)
    return False


def test_editor_changes_reach_others_and_are_saved(api, team):
    paper_id, people = team
    with (
        _connect(api, paper_id, people["editor"]["token"]) as editor,
        _connect(api, paper_id, people["viewer"]["token"]) as viewer,
    ):
        editor_doc = _join(editor)
        viewer_doc = _join(viewer)
        assert str(editor_doc.get("files", type=Map)["main.tex"]) == MAIN
        editor.send_bytes(_edit(editor_doc, "main.tex", 0, "% live\n"))
        _apply_next_update(viewer, viewer_doc)
        assert str(viewer_doc.get("files", type=Map)["main.tex"]).startswith("% live\n")
        # While people are editing live, a REST save of the text is refused (it would overwrite them).
        res = api.patch(f"/api/v1/papers/{paper_id}", headers=people["owner"]["headers"], json={"latex": "x"})
        assert res.status_code == 409 and res.json()["detail"]["code"] == "paper_live"
    # Everyone left: the room wrote the text back into the paper.
    assert _wait_for(
        lambda: (
            api.get(f"/api/v1/papers/{paper_id}", headers=people["owner"]["headers"])
            .json()["latex"]
            .startswith("% live")
        )
    )
    paper = api.get(f"/api/v1/papers/{paper_id}", headers=people["owner"]["headers"]).json()
    assert paper["metadata"]["files"][0]["content"].startswith("% live") and paper["version"] >= 1
    with get_db() as db:
        row = db.get(PaperYDoc, __import__("uuid").UUID(paper_id))
        assert row is not None and row.version == paper["version"]
    # A new session starts from the saved state.
    with _connect(api, paper_id, people["owner"]["token"]) as owner:
        assert str(_join(owner).get("files", type=Map)["main.tex"]).startswith("% live\n")


def test_live_editing_keeps_the_images_of_an_older_paper(api, team):
    """They sat in the metadata, which the room writes back: they move to their table on the way."""
    paper_id, people = team
    figure = {"name": "fig.png", "mimeType": "image/png", "dataUrl": "data:image/png;base64,AAAA"}
    with get_db() as db:
        paper = db.get(Paper, uuid.UUID(paper_id))
        paper.metadata_ = {**paper.metadata_, "assets": [figure]}
    with _connect(api, paper_id, people["editor"]["token"]) as editor:
        editor.send_bytes(_edit(_join(editor), "main.tex", 0, "% live\n"))

    def saved() -> bool:
        with get_db() as db:
            return db.get(Paper, uuid.UUID(paper_id)).raw_latex.startswith("% live")

    assert _wait_for(saved)
    with get_db() as db:
        assert "assets" not in db.get(Paper, uuid.UUID(paper_id)).metadata_
    shown = api.get(f"/api/v1/papers/{paper_id}", headers=people["viewer"]["headers"]).json()["metadata"]
    assert shown["assets"] == [figure] and shown["files"][0]["content"].startswith("% live")


def test_viewer_updates_are_dropped(api, team):
    paper_id, people = team
    with (
        _connect(api, paper_id, people["viewer"]["token"]) as viewer,
        _connect(api, paper_id, people["editor"]["token"]) as editor,
    ):
        viewer_doc = _join(viewer)
        editor_doc = _join(editor)
        viewer.send_bytes(_edit(viewer_doc, "main.tex", 0, "HACK "))
        # The editor asks for the room's state: the viewer's change is not in it.
        editor.send_bytes(create_sync_message(editor_doc))
        handle_sync_message(editor.receive_bytes()[1:], editor_doc)
        assert "HACK" not in str(editor_doc.get("files", type=Map)["main.tex"])


def test_handshake_needs_a_token_and_a_role(api, team):
    paper_id, people = team
    for token, code in ((None, 4401), ("not-a-jwt", 4401), (people["outsider"]["token"], 4404)):
        with pytest.raises(WebSocketDisconnect) as info, _connect(api, paper_id, token) as ws:
            ws.receive_bytes()
        assert info.value.code == code
    with pytest.raises(WebSocketDisconnect) as info, _connect(api, "not-a-uuid", people["owner"]["token"]) as ws:
        ws.receive_bytes()
    assert info.value.code == 4404


def test_removed_collaborator_is_disconnected(api, team):
    paper_id, people = team
    with _connect(api, paper_id, people["editor"]["token"]) as editor:
        _join(editor)
        removed = api.delete(
            f"/api/v1/papers/{paper_id}/collaborators/{people['editor']['id']}", headers=people["owner"]["headers"]
        )
        assert removed.status_code == 204
        with pytest.raises(WebSocketDisconnect) as info:
            for _ in range(20):  # a few awareness/sync frames may still arrive before the close
                editor.receive_bytes()
        assert info.value.code == 4403


def test_malformed_message_closes_the_socket(api, team):
    paper_id, people = team
    with _connect(api, paper_id, people["editor"]["token"]) as editor:
        _join(editor)
        editor.send_bytes(bytes([YMessageType.SYNC, YSyncMessageType.SYNC_UPDATE, 0xFF]))
        with pytest.raises(WebSocketDisconnect) as info:
            editor.receive_bytes()
        assert info.value.code == 1003


def test_awareness_is_relayed_and_cleared_on_leave(api, team):
    paper_id, people = team
    from pycrdt import Encoder, create_awareness_message

    def awareness(client_id: int, clock: int, state: str) -> bytes:
        enc = Encoder()
        enc.write_var_uint(1)
        enc.write_var_uint(client_id)
        enc.write_var_uint(clock)
        enc.write_var_string(state)
        return create_awareness_message(enc.to_bytes())

    with _connect(api, paper_id, people["owner"]["token"]) as owner:
        _join(owner)
        with _connect(api, paper_id, people["editor"]["token"]) as editor:
            _join(editor)
            editor.send_bytes(awareness(42, 1, '{"user":{"name":"Editor"}}'))
            assert owner.receive_bytes() == awareness(42, 1, '{"user":{"name":"Editor"}}')
        assert owner.receive_bytes() == awareness(42, 2, "null")  # the editor left


def test_paper_changed_outside_live_editing_is_reseeded(api, team):
    paper_id, people = team
    with _connect(api, paper_id, people["editor"]["token"]) as editor:
        doc = _join(editor)
        editor.send_bytes(_edit(doc, "main.tex", 0, "% v1\n"))
    assert _wait_for(
        lambda: (
            api.get(f"/api/v1/papers/{paper_id}", headers=people["owner"]["headers"]).json()["latex"].startswith("% v1")
        )
    )
    current = api.get(f"/api/v1/papers/{paper_id}", headers=people["owner"]["headers"]).json()
    saved = api.patch(
        f"/api/v1/papers/{paper_id}",
        headers=people["owner"]["headers"],
        json={
            "metadata": {"files": [{"path": "main.tex", "content": "REST\n"}]},
            "expected_version": current["version"],
        },
    )
    assert saved.status_code == 200
    with _connect(api, paper_id, people["owner"]["token"]) as owner:
        assert str(_join(owner).get("files", type=Map)["main.tex"]) == "REST\n"


def test_text_type_is_a_y_text():
    # Guard against a pycrdt API change: the room stores one Y.Text per file in a Y.Map.
    doc = Doc()
    files = doc.get("files", type=Map)
    files["a.tex"] = Text("x")
    assert isinstance(files["a.tex"], Text)


# --- cancellation (regression: a save was lost when the handler was cancelled mid-broadcast) ----------


class _FakeSocket:
    """Just enough of a Starlette WebSocket for CollabRoom; ``send_bytes`` can be made to hang."""

    def __init__(self, *, hang_on_send: bool = False) -> None:
        from starlette.websockets import WebSocketState

        self.client_state = WebSocketState.CONNECTED
        self.hang_on_send = hang_on_send
        self.sending = None
        self.inbox: list = []

    async def accept(self, subprotocol=None) -> None:
        return None

    async def send_bytes(self, data: bytes) -> None:
        if self.hang_on_send:
            import asyncio

            self.sending.set()
            await asyncio.Event().wait()

    async def receive(self):
        import asyncio

        await asyncio.Event().wait()  # never: the test cancels the handler

    async def close(self, code: int = 1000) -> None:
        return None


def _update_message() -> bytes:
    doc = Doc()
    doc.get("files", type=Map)["main.tex"] = Text("x")
    return create_update_message(doc.get_update())


@pytest.mark.asyncio
async def test_edit_is_saved_even_if_the_handler_is_cancelled_while_broadcasting(monkeypatch):
    import asyncio
    import uuid as uuid_mod

    saved = []
    monkeypatch.setattr(collab_room, "SAVE_DELAY_SEC", 0)
    monkeypatch.setattr(collab_room, "_write_back", lambda paper_id, state, contents: saved.append(contents))
    room = collab_room.CollabRoom(uuid_mod.uuid4())
    writer = collab_room._Client(_FakeSocket(), uuid_mod.uuid4(), "editor")
    slow_socket = _FakeSocket(hang_on_send=True)
    slow_socket.sending = asyncio.Event()
    room.clients[slow_socket] = collab_room._Client(slow_socket, uuid_mod.uuid4(), "viewer")
    room.clients[writer.websocket] = writer

    task = asyncio.create_task(room._on_message(writer, _update_message()))
    await slow_socket.sending.wait()  # the edit is applied and being relayed
    task.cancel()
    with contextlib.suppress(asyncio.CancelledError):
        await task
    await _until(lambda: saved)
    assert saved == [{"main.tex": "x"}]


@pytest.mark.asyncio
async def test_leaving_cleans_up_even_if_the_handler_is_cancelled(monkeypatch):
    import asyncio
    import uuid as uuid_mod

    paper_id = uuid_mod.uuid4()
    room = collab_room.CollabRoom(paper_id)
    saved = []
    monkeypatch.setattr(collab_room, "_write_back", lambda *args: saved.append(args))
    collab_room._rooms[paper_id] = room
    socket = _FakeSocket()
    try:
        scope = anyio.CancelScope()

        async def serve():
            # Starlette runs the handler in an anyio cancel scope: once cancelled, every await is cancelled.
            with scope:
                await collab_room.serve_collab(socket, paper_id, uuid_mod.uuid4(), "editor")

        task = asyncio.create_task(serve())
        await _until(lambda: room.clients)
        room._dirty = True  # an unsaved edit
        await room.lock.acquire()  # the cleanup has to wait for the lock...
        scope.cancel()  # ...and is cancelled while waiting
        await asyncio.sleep(0.01)
        room.lock.release()
        await task
        assert not room.clients and not collab_room.is_live(paper_id)
        assert paper_id not in collab_room._rooms and len(saved) == 1
    finally:
        collab_room.reset_rooms()


async def _until(predicate, timeout=2.0):
    import asyncio

    deadline = asyncio.get_running_loop().time() + timeout
    while not predicate():
        assert asyncio.get_running_loop().time() < deadline, "timed out"
        await asyncio.sleep(0.01)


# --- comments (Phase C) ---------------------------------------------------------------------------------


def _post(api, paper_id, who, **body):
    return api.post(f"/api/v1/papers/{paper_id}/comments", headers=who["headers"], json=body)


def _thread(api, paper_id, who, body="Check this claim"):
    res = _post(api, paper_id, who, body=body, file="main.tex", anchor_start='{"a":1}', anchor_end='{"a":2}', quote="x")
    assert res.status_code == 201, res.text
    return res.json()


@pytest.fixture
def people(api, team):
    paper_id, people = team
    invite = api.post(
        f"/api/v1/papers/{paper_id}/collaborators/invites",
        headers=people["owner"]["headers"],
        json={"email": "outsider@uni.edu", "role": "commenter"},
    ).json()
    token = invite["dev_invite_url"].rsplit("/", 1)[1]
    assert api.post(f"/api/v1/invites/{token}/accept", headers=people["outsider"]["headers"]).status_code == 200
    people["commenter"] = people.pop("outsider")
    return paper_id, people


def test_who_may_read_and_write_comments(api, people):
    paper_id, p = people
    # A viewer reads but cannot comment.
    listed = api.get(f"/api/v1/papers/{paper_id}/comments", headers=p["viewer"]["headers"])
    assert listed.status_code == 200 and listed.json() == {"comments": [], "can_comment": False}
    assert _post(api, paper_id, p["viewer"], body="hi", file="main.tex").status_code == 403
    # A commenter starts a thread; an editor replies.
    thread = _thread(api, paper_id, p["commenter"])
    assert thread["author"]["name"] == "outsider" and thread["can_edit"] and thread["can_resolve"]
    reply = _post(api, paper_id, p["editor"], body="Agreed", parent_id=thread["id"])
    assert reply.status_code == 201 and reply.json()["file"] == "main.tex"
    assert _post(api, paper_id, p["editor"], body="x", parent_id=reply.json()["id"]).status_code == 422
    seen = api.get(f"/api/v1/papers/{paper_id}/comments", headers=p["owner"]["headers"]).json()["comments"]
    assert [c["body"] for c in seen] == ["Check this claim"] and seen[0]["replies"][0]["body"] == "Agreed"
    assert seen[0]["can_delete"] and not seen[0]["can_edit"]  # the owner may delete, not rewrite
    # Only the author edits the text.
    url = f"/api/v1/papers/{paper_id}/comments/{thread['id']}"
    assert api.patch(url, headers=p["editor"]["headers"], json={"body": "changed"}).status_code == 403
    assert api.patch(url, headers=p["commenter"]["headers"], json={"body": "Check it"}).json()["body"] == "Check it"
    # An editor resolves; a commenter cannot resolve someone else's thread.
    other = _thread(api, paper_id, p["editor"], "Typo")
    other_url = f"/api/v1/papers/{paper_id}/comments/{other['id']}"
    assert api.patch(other_url, headers=p["commenter"]["headers"], json={"resolved": True}).status_code == 403
    assert api.patch(url, headers=p["editor"]["headers"], json={"resolved": True}).json()["resolved"] is True
    # The author or the owner deletes; deleting a thread takes its replies with it.
    refused = api.delete(url, headers=p["editor"]["headers"])
    assert refused.status_code == 403
    deleted = api.delete(url, headers=p["owner"]["headers"])
    assert deleted.status_code == 204
    left = api.get(f"/api/v1/papers/{paper_id}/comments", headers=p["owner"]["headers"]).json()["comments"]
    assert [c["body"] for c in left] == ["Typo"]


def test_comments_are_private_to_the_paper(api, people):
    paper_id, p = people
    thread = _thread(api, paper_id, p["commenter"])
    stranger = api.post(
        "/api/v1/auth/register/send-code",
        json={"name": "s", "email": "stranger@uni.edu", "password": "SecurePass1"},
    ).json()["dev_verification_code"]
    body = api.post("/api/v1/auth/register/verify", json={"email": "stranger@uni.edu", "code": stranger}).json()
    headers = {"Authorization": f"Bearer {body['access_token']}"}
    assert api.get(f"/api/v1/papers/{paper_id}/comments", headers=headers).status_code == 404
    url = f"/api/v1/papers/{paper_id}/comments/{thread['id']}"
    outside = api.delete(url, headers=headers)
    assert outside.status_code == 404
    # A comment id from another paper is not found through this one.
    mine = api.post("/api/v1/papers", headers=headers, json={"name": "Mine", "latex": "x"}).json()
    crossed = api.delete(f"/api/v1/papers/{mine['id']}/comments/{thread['id']}", headers=headers)
    assert crossed.status_code == 404


def test_bad_comments_are_refused(api, people):
    paper_id, p = people
    assert _post(api, paper_id, p["editor"], body="   ", file="main.tex").status_code == 422
    assert _post(api, paper_id, p["editor"], body="hi").status_code == 422  # a thread needs a file
    assert _post(api, paper_id, p["editor"], body="x" * 5001, file="main.tex").status_code == 422
    assert _post(api, paper_id, p["editor"], body="hi", parent_id=str(uuid.uuid4())).status_code == 404


def test_suggested_edits(api, people):
    """A commenter proposes replacement text for a passage; only threads on a passage carry one."""
    paper_id, p = people
    created = _post(
        api,
        paper_id,
        p["commenter"],
        file="main.tex",
        quote="results are good",
        suggestion="results are strong",
    )
    assert created.status_code == 201, created.text
    thread = created.json()
    assert thread["suggestion"] == "results are strong" and thread["body"] == ""  # the text says it all
    url = f"/api/v1/papers/{paper_id}/comments/{thread['id']}"
    # Its author refines it; nobody else can.
    assert api.patch(url, headers=p["editor"]["headers"], json={"suggestion": "x"}).status_code == 403
    fixed = api.patch(url, headers=p["commenter"]["headers"], json={"suggestion": "results are robust"})
    assert fixed.json()["suggestion"] == "results are robust"
    # Deleting the passage is a suggestion too (empty text).
    removal = _post(api, paper_id, p["commenter"], file="main.tex", quote="very", suggestion="")
    assert removal.status_code == 201 and removal.json()["suggestion"] == ""
    # Refused: no passage, a reply, the same text, too long, and turning a plain comment into one.
    assert _post(api, paper_id, p["commenter"], file="main.tex", suggestion="new").status_code == 422
    reply = _post(api, paper_id, p["editor"], body="ok", parent_id=thread["id"], suggestion="y")
    assert reply.status_code == 422
    same = _post(api, paper_id, p["commenter"], file="main.tex", quote="abc", suggestion="abc")
    assert same.status_code == 422
    long = _post(api, paper_id, p["commenter"], file="main.tex", quote="abc", suggestion="x" * 20001)
    assert long.status_code == 422
    plain = _thread(api, paper_id, p["commenter"])
    plain_url = f"/api/v1/papers/{paper_id}/comments/{plain['id']}"
    assert api.patch(plain_url, headers=p["commenter"]["headers"], json={"suggestion": "z"}).status_code == 422
    # A plain comment still needs words.
    assert api.patch(plain_url, headers=p["commenter"]["headers"], json={"body": " "}).status_code == 422


def test_mentions_email_the_people_named(api, people, monkeypatch):
    """Only people on the paper get a mention e-mail; not the author, not strangers, not opt-outs."""
    from src.db.engine import get_db
    from src.db.models import User
    from src.services import mention_service

    sent: list[dict] = []

    def fake_send(**kw):
        sent.append(kw)
        return _Ok()

    monkeypatch.setattr(mention_service, "send_comment_mention_email", fake_send)
    paper_id, p = people
    with get_db() as db:
        viewer = db.get(User, uuid.UUID(p["viewer"]["id"]))
        viewer.profile_settings = {**(viewer.profile_settings or {}), "mention_emails": False}
    res = _post(
        api,
        paper_id,
        p["commenter"],
        body="@Owner @editor please check <b>this</b>",
        file="main.tex",
        quote="The results are good.",
        mentions=[p["owner"]["id"], p["editor"]["id"], p["viewer"]["id"], p["commenter"]["id"], str(uuid.uuid4())],
    )
    assert res.status_code == 201, res.text
    assert sorted(m["to_email"] for m in sent) == ["editor@uni.edu", "owner@uni.edu"]
    first = sent[0]
    assert first["quote"] == "The results are good." and "<b>this</b>" in first["excerpt"]
    assert first["url"].endswith(f"/editor?projectId={paper_id}")
    # A reply can mention too; a viewer cannot comment, so cannot mention.
    sent.clear()
    reply = _post(
        api, paper_id, p["editor"], body="@outsider ok", parent_id=res.json()["id"], mentions=[p["commenter"]["id"]]
    )
    assert reply.status_code == 201 and [m["to_email"] for m in sent] == ["outsider@uni.edu"]
    assert _post(api, paper_id, p["viewer"], body="@x", file="main.tex", mentions=[p["owner"]["id"]]).status_code == 403


class _Ok:
    ok = True
    error = None


def test_mention_email_escapes_user_text():
    from src.services.email_service import _comment_mention_html

    html_out = _comment_mention_html(
        author="<script>x</script>", paper_title="A & B", excerpt="<img src=x>", quote="q<", url="https://e/?a=1&b=2"
    )
    assert "<script>" not in html_out and "&lt;script&gt;" in html_out
    assert "<img" not in html_out and "A &amp; B" in html_out and "a=1&amp;b=2" in html_out


def test_people_editing_live_hear_about_new_comments(api, people):
    paper_id, p = people
    with _connect(api, paper_id, p["viewer"]["token"]) as viewer:
        _join(viewer)
        _thread(api, paper_id, p["commenter"])
        assert viewer.receive_bytes() == bytes([collab_room.COMMENTS_CHANGED])


def test_comments_follow_a_renamed_file(api, people):
    paper_id, p = people
    thread = _thread(api, paper_id, p["commenter"])
    _post(api, paper_id, p["editor"], body="Agreed", parent_id=thread["id"])
    other = _post(api, paper_id, p["editor"], body="Here", file="intro.tex").json()
    move = f"/api/v1/papers/{paper_id}/comments/move"
    swap = {"moves": [{"old": "main.tex", "new": "intro.tex"}, {"old": "intro.tex", "new": "main.tex"}]}
    assert api.post(move, headers=p["commenter"]["headers"], json=swap).status_code == 403

    with _connect(api, paper_id, p["viewer"]["token"]) as viewer:
        _join(viewer)
        assert api.post(move, headers=p["editor"]["headers"], json=swap).status_code == 204
        assert viewer.receive_bytes() == bytes([collab_room.COMMENTS_CHANGED])
    listed = api.get(f"/api/v1/papers/{paper_id}/comments", headers=p["viewer"]["headers"]).json()["comments"]
    assert {c["id"]: c["file"] for c in listed} == {thread["id"]: "intro.tex", other["id"]: "main.tex"}
    assert listed[0]["replies"][0]["file"] == "intro.tex"
    assert listed[0]["updated_at"] == thread["updated_at"]


def test_only_people_who_can_edit_change_files(api, people):
    paper_id, p = people
    paper = f"/api/v1/papers/{paper_id}"
    for change in ({"removed_files": ["refs.bib"]}, {"asset_changes": [{"name": "a.png"}]}):
        for role in ("viewer", "commenter"):
            assert api.patch(paper, headers=p[role]["headers"], json=change).status_code == 403
        assert api.patch(paper, headers=p["editor"]["headers"], json=change).status_code == 200


def test_files_renamed_and_deleted_live(api, team):
    paper_id, people = team
    paper, headers = f"/api/v1/papers/{paper_id}", people["owner"]["headers"]
    with _connect(api, paper_id, people["editor"]["token"]) as editor:
        doc = _join(editor)
        updates: list[bytes] = []
        sub = doc.observe(lambda event: updates.append(event.update))
        files = doc.get("files", type=Map)
        files["thesis.tex"] = Text(str(files["main.tex"]))
        del files["main.tex"]
        doc.unobserve(sub)
        for update in updates:
            editor.send_bytes(create_update_message(update))
        # Text goes through the room; which file is the main one is saved the usual way.
        assert api.patch(paper, headers=headers, json={"removed_files": ["main.tex"]}).status_code == 409
        renamed = api.patch(paper, headers=headers, json={"metadata": {"mainFile": "thesis.tex"}})
        assert renamed.status_code == 200
    assert _wait_for(
        lambda: [f["path"] for f in api.get(paper, headers=headers).json()["metadata"]["files"]] == ["thesis.tex"]
    )
    assert api.get(paper, headers=headers).json()["latex"] == MAIN
    versions = api.get(f"{paper}/snapshots", headers=headers).json()["snapshots"]
    before = api.get(f"{paper}/snapshots/{versions[0]['id']}", headers=headers).json()
    assert [f["path"] for f in before["files"]] == ["main.tex"]


def test_a_flood_of_messages_closes_the_socket(api, team, monkeypatch):
    paper_id, people = team
    monkeypatch.setattr(collab_room, "RATE_BURST", 5.0)
    monkeypatch.setattr(collab_room, "RATE_PER_SEC", 0.0)
    with _connect(api, paper_id, people["editor"]["token"]) as editor:
        _join(editor)  # two messages
        empty_update = bytes([YMessageType.SYNC, YSyncMessageType.SYNC_UPDATE, 2, 0, 0])
        with pytest.raises(WebSocketDisconnect) as info:
            for _ in range(20):
                editor.send_bytes(empty_update)
            editor.receive_bytes()
        assert info.value.code == collab_room.CLOSE_ROOM_FULL


def test_the_room_rechecks_access(api, team, monkeypatch):
    paper_id, people = team
    monkeypatch.setattr(collab_room, "RECHECK_SEC", 0.05)
    with _connect(api, paper_id, people["editor"]["token"]) as editor:
        _join(editor)
        # Removed behind the room's back (no route call): the periodic check still closes the socket.
        with get_db() as db:
            db.execute(delete(PaperCollaborator).where(PaperCollaborator.user_id == uuid.UUID(people["editor"]["id"])))
        with pytest.raises(WebSocketDisconnect) as info:
            for _ in range(20):
                editor.receive_bytes()
        assert info.value.code == collab_room.CLOSE_FORBIDDEN


def test_an_expired_token_is_closed_by_the_recheck(api, team, monkeypatch):
    paper_id, people = team
    monkeypatch.setattr(collab_room, "RECHECK_SEC", 0.05)
    real_serve = collab_room.CollabRoom.serve

    async def serve_expired(self, websocket, user_id, role, *_token):
        await real_serve(self, websocket, user_id, role, 1.0)  # expired in 1970

    monkeypatch.setattr(collab_room.CollabRoom, "serve", serve_expired)
    with _connect(api, paper_id, people["editor"]["token"]) as editor:
        _join(editor)
        with pytest.raises(WebSocketDisconnect) as info:
            for _ in range(20):
                editor.receive_bytes()
        assert info.value.code == collab_room.CLOSE_UNAUTHENTICATED


def test_a_password_change_ends_live_editing(api, team, monkeypatch):
    paper_id, people = team
    monkeypatch.setattr(collab_room, "RECHECK_SEC", 0.05)
    with _connect(api, paper_id, people["editor"]["token"]) as editor:
        _join(editor)
        with get_db() as db:
            db.get(User, uuid.UUID(people["editor"]["id"])).password_hash = "changed"
        with pytest.raises(WebSocketDisconnect) as info:
            for _ in range(20):
                editor.receive_bytes()
        assert info.value.code == collab_room.CLOSE_UNAUTHENTICATED
