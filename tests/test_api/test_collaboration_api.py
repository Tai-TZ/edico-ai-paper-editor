"""Collaboration Phase A: roles, invitations, and the permission matrix on every paper route.

Throwaway sqlite + real bearer tokens (same pattern as ``tests/test_preflight/test_api.py``). The
invite e-mail is echoed in the test environment, so its link comes back as ``dev_invite_url``.
"""

from __future__ import annotations

import contextlib
import os
import uuid

import pytest
import pytest_asyncio

from src.config import get_settings
from src.db.engine import get_db, init_db, reset_db_state
from src.db.models import AuditActionType, AuditLog, PaperInvite, UserTier
from src.services import collaboration_service
from src.services.billing_service import get_or_create_subscription
from tests.test_api.auth_helpers import register_user_via_verification


@pytest.fixture
def collab_db(monkeypatch):
    db_path = os.path.join(os.path.dirname(__file__), "_test_collaboration.db")
    if os.path.exists(db_path):
        os.remove(db_path)
    url = f"sqlite:///{db_path}"
    monkeypatch.setenv("DATABASE_URL", url)
    monkeypatch.setenv("DIRECT_DATABASE_URL", url)
    monkeypatch.setenv("AUTH_SECRET_KEY", "test-secret-key-for-jwt-signing-32chars")
    monkeypatch.setenv("APP_ENV", "test")
    monkeypatch.setenv("FRONTEND_BASE_URL", "http://app.test")
    for name in ("SMTP_HOST", "SMTP_FROM", "SMTP_USER", "SMTP_PASSWORD"):
        monkeypatch.setenv(name, "")
    get_settings.cache_clear()
    reset_db_state()
    init_db()
    collaboration_service.reset_invite_rate_limit()
    yield
    collaboration_service.reset_invite_rate_limit()
    reset_db_state()
    get_settings.cache_clear()
    import src.services.sessions as sessions_mod

    sessions_mod._store = None
    if os.path.exists(db_path):
        with contextlib.suppress(OSError):
            os.remove(db_path)


async def _user(client, email: str) -> tuple[str, dict[str, str]]:
    body = await register_user_via_verification(
        client, name=email.split("@")[0].title(), email=email, password="SecurePass1"
    )
    return body["user"]["id"], {"Authorization": f"Bearer {body['access_token']}"}


def _make_pro(user_id: str) -> None:
    with get_db() as db:
        sub = get_or_create_subscription(db, uuid.UUID(user_id))
        sub.tier = UserTier.PRO


async def _paper(client, headers) -> str:
    res = await client.post(
        "/api/v1/papers",
        headers=headers,
        json={"name": "Shared paper", "latex": "\\documentclass{article}", "metadata": {"files": []}},
    )
    assert res.status_code == 201, res.text
    return res.json()["id"]


async def _invite_and_accept(client, owner_headers, paper_id: str, email: str, role: str, headers) -> None:
    res = await client.post(
        f"/api/v1/papers/{paper_id}/collaborators/invites", headers=owner_headers, json={"email": email, "role": role}
    )
    assert res.status_code == 201, res.text
    token = res.json()["dev_invite_url"].rsplit("/", 1)[1]
    accepted = await client.post(f"/api/v1/invites/{token}/accept", headers=headers)
    assert accepted.status_code == 200, accepted.text
    assert accepted.json()["paper_id"] == paper_id


@pytest_asyncio.fixture
async def team(client, collab_db):
    """A paper with an owner, an editor, a commenter and a viewer, plus an outsider."""
    people = {}
    for name in ("owner", "editor", "commenter", "viewer", "outsider"):
        people[name] = await _user(client, f"{name}@uni.edu")
    paper_id = await _paper(client, people["owner"][1])
    _make_pro(people["owner"][0])  # three collaborators: over the Free limit of two
    for role in ("editor", "commenter", "viewer"):
        await _invite_and_accept(client, people["owner"][1], paper_id, f"{role}@uni.edu", role, people[role][1])
    return paper_id, people


# --- invitations ---------------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_invite_flow_lists_people_and_hides_emails_from_collaborators(client, team):
    paper_id, people = team
    owner_view = await client.get(f"/api/v1/papers/{paper_id}/collaborators", headers=people["owner"][1])
    body = owner_view.json()
    assert body["your_role"] == "owner"
    assert {(p["email"], p["role"]) for p in body["collaborators"]} == {
        ("editor@uni.edu", "editor"),
        ("commenter@uni.edu", "commenter"),
        ("viewer@uni.edu", "viewer"),
    }
    viewer_view = (await client.get(f"/api/v1/papers/{paper_id}/collaborators", headers=people["viewer"][1])).json()
    assert viewer_view["your_role"] == "viewer"
    assert all(p["email"] == "" for p in viewer_view["collaborators"]) and viewer_view["invites"] == []
    outsider = await client.get(f"/api/v1/papers/{paper_id}/collaborators", headers=people["outsider"][1])
    assert outsider.status_code == 404
    with get_db() as db:
        actions = {a.action_type for a in db.query(AuditLog).all()}
    assert {AuditActionType.COLLABORATOR_INVITED, AuditActionType.COLLABORATOR_JOINED} <= actions


@pytest.mark.asyncio
async def test_invite_needs_the_invited_address_and_is_single_use(client, collab_db):
    _owner_id, owner = await _user(client, "o@uni.edu")
    _x, stranger = await _user(client, "s@uni.edu")
    _y, invitee = await _user(client, "i@uni.edu")
    paper_id = await _paper(client, owner)
    res = await client.post(
        f"/api/v1/papers/{paper_id}/collaborators/invites",
        headers=owner,
        json={"email": "I@Uni.edu ", "role": "viewer"},
    )
    token = res.json()["dev_invite_url"].rsplit("/", 1)[1]
    with get_db() as db:
        stored = db.query(PaperInvite).one()
        assert stored.email == "i@uni.edu" and stored.token_hash != token  # only the hash is stored
    details = (await client.get(f"/api/v1/invites/{token}", headers=stranger)).json()
    assert details["email_matches"] is False and details["paper_title"] == "Shared paper"
    res_1 = await client.post(f"/api/v1/invites/{token}/accept", headers=stranger)
    assert res_1.status_code == 403
    res_2 = await client.post(f"/api/v1/invites/{token}/accept", headers=invitee)
    assert res_2.status_code == 200
    res_3 = await client.post(f"/api/v1/invites/{token}/accept", headers=invitee)
    assert res_3.status_code == 410
    res_4 = await client.post("/api/v1/invites/not-a-token/accept", headers=invitee)
    assert res_4.status_code == 404


@pytest.mark.asyncio
async def test_invite_rules(client, collab_db):
    _o, owner = await _user(client, "own@uni.edu")
    _e, editor = await _user(client, "ed@uni.edu")
    paper_id = await _paper(client, owner)
    url = f"/api/v1/papers/{paper_id}/collaborators/invites"
    res_5 = await client.post(url, headers=owner, json={"email": "own@uni.edu"})
    assert res_5.json()["detail"] == "cannot_invite_owner"
    res_6 = await client.post(url, headers=owner, json={"email": "not-an-email"})
    assert res_6.status_code == 422
    res_7 = await client.post(url, headers=owner, json={"email": "a@b.c", "role": "owner"})
    assert res_7.status_code == 422
    await _invite_and_accept(client, owner, paper_id, "ed@uni.edu", "editor", editor)
    again = await client.post(url, headers=owner, json={"email": "ed@uni.edu"})
    assert again.status_code == 409 and again.json()["detail"] == "already_collaborator"
    # An editor cannot invite: managing people is the owner's.
    res_8 = await client.post(url, headers=editor, json={"email": "x@uni.edu"})
    assert res_8.status_code == 403
    # Free plan: 2 collaborators (the editor + one pending invite), then the limit.
    res_9 = await client.post(url, headers=owner, json={"email": "p1@uni.edu"})
    assert res_9.status_code == 201
    limited = await client.post(url, headers=owner, json={"email": "p2@uni.edu"})
    assert limited.status_code == 402 and limited.json()["detail"] == "collaborator_limit"
    # Re-inviting the same pending address replaces its invite instead of taking a seat.
    res_10 = await client.post(url, headers=owner, json={"email": "p1@uni.edu"})
    assert res_10.status_code == 201


@pytest.mark.asyncio
async def test_role_change_removal_and_leaving(client, team):
    paper_id, people = team
    owner = people["owner"][1]
    editor_id = people["editor"][0]
    viewer_id = people["viewer"][0]
    base = f"/api/v1/papers/{paper_id}/collaborators"
    res_101 = await client.patch(f"{base}/{editor_id}", headers=people["editor"][1], json={"role": "viewer"})
    assert res_101.status_code == 403
    res_11 = await client.patch(f"{base}/{editor_id}", headers=owner, json={"role": "viewer"})
    assert res_11.status_code == 204
    # The demoted editor can no longer write.
    write = await client.patch(f"/api/v1/papers/{paper_id}", headers=people["editor"][1], json={"latex": "x"})
    assert write.status_code == 403
    # A viewer cannot remove someone else, but can leave.
    res_12 = await client.delete(f"{base}/{editor_id}", headers=people["viewer"][1])
    assert res_12.status_code == 403
    res_13 = await client.delete(f"{base}/{viewer_id}", headers=people["viewer"][1])
    assert res_13.status_code == 204
    res_14 = await client.get(f"/api/v1/papers/{paper_id}", headers=people["viewer"][1])
    assert res_14.status_code == 404
    res_15 = await client.delete(f"{base}/{editor_id}", headers=owner)
    assert res_15.status_code == 204
    res_16 = await client.delete(f"{base}/{editor_id}", headers=owner)
    assert res_16.status_code == 404


# --- permission matrix ------------------------------------------------------------------------------

ROLES = ("owner", "editor", "commenter", "viewer", "outsider")


def _expect(allowed: set[str], role: str) -> int:
    if role == "outsider":
        return 404
    return 200 if role in allowed else 403


@pytest.mark.asyncio
@pytest.mark.parametrize("role", ROLES)
async def test_matrix_read_paper(client, team, role):
    paper_id, people = team
    res = await client.get(f"/api/v1/papers/{paper_id}", headers=people[role][1])
    assert res.status_code == _expect({"owner", "editor", "commenter", "viewer"}, role)
    if res.status_code == 200:
        body = res.json()
        assert body["role"] == role and body["shared"] is True


@pytest.mark.asyncio
@pytest.mark.parametrize("role", ROLES)
async def test_matrix_write_content(client, team, role):
    paper_id, people = team
    res = await client.patch(
        f"/api/v1/papers/{paper_id}", headers=people[role][1], json={"latex": f"% {role}", "expected_version": 0}
    )
    assert res.status_code == _expect({"owner", "editor"}, role)


@pytest.mark.asyncio
@pytest.mark.parametrize("role", ROLES)
async def test_matrix_rename_and_delete(client, team, role):
    paper_id, people = team
    rename = await client.patch(f"/api/v1/papers/{paper_id}", headers=people[role][1], json={"name": "New"})
    assert rename.status_code == _expect({"owner"}, role)
    if role != "owner":
        delete = await client.delete(f"/api/v1/papers/{paper_id}", headers=people[role][1])
        assert delete.status_code == (404 if role == "outsider" else 403)


@pytest.mark.asyncio
@pytest.mark.parametrize("role", ROLES)
async def test_matrix_agent_session_routes(client, team, role):
    paper_id, people = team
    headers = people[role][1]
    read = await client.get(f"/api/v1/sessions/{paper_id}/revisions", headers=headers)
    assert read.status_code in ((404,) if role == "outsider" else (200, 404))
    if role != "outsider":
        assert read.json().get("detail") != "Session not found" or read.status_code == 200
    revision = await client.post(f"/api/v1/revisions/{paper_id}/r1", headers=headers, json={"action": "accepted"})
    assert revision.status_code == (404 if role in ("outsider", "owner", "editor") else 403)
    disclosure = await client.get(f"/api/v1/papers/{paper_id}/ai-disclosure", headers=headers)
    assert disclosure.status_code == _expect({"owner", "editor", "commenter", "viewer"}, role)


@pytest.mark.asyncio
@pytest.mark.parametrize("role", ROLES)
async def test_matrix_share_link_is_owner_only(client, team, role):
    paper_id, people = team
    res = await client.post(f"/api/v1/papers/{paper_id}/share", headers=people[role][1])
    assert res.status_code == (200 if role == "owner" else 404)


@pytest.mark.asyncio
async def test_commenter_and_viewer_cannot_write_through_session_store(client, team):
    paper_id, people = team
    for role in ("commenter", "viewer"):
        res = await client.patch(
            f"/api/v1/sessions/{paper_id}", headers=people[role][1], json={"latex_content": "HACKED"}
        )
        assert res.status_code == 200
    paper = (await client.get(f"/api/v1/papers/{paper_id}", headers=people["owner"][1])).json()
    assert "HACKED" not in paper["latex"]
    ok = await client.patch(
        f"/api/v1/sessions/{paper_id}", headers=people["editor"][1], json={"latex_content": "BY EDITOR"}
    )
    assert ok.status_code == 200
    res_17 = await client.get(f"/api/v1/papers/{paper_id}", headers=people["owner"][1])
    assert res_17.json()["latex"] == "BY EDITOR"


# --- lists, chat and version lock -------------------------------------------------------------------


@pytest.mark.asyncio
async def test_shared_papers_are_listed_with_role_and_owner(client, team):
    paper_id, people = team
    listed = (await client.get("/api/v1/papers", headers=people["commenter"][1])).json()
    assert [(p["id"], p["role"], p["owner_name"]) for p in listed] == [(paper_id, "commenter", "Owner")]
    res_18 = await client.get("/api/v1/papers", headers=people["outsider"][1])
    assert res_18.json() == []


@pytest.mark.asyncio
async def test_chat_threads_are_private_per_person(client, team):
    paper_id, people = team
    url = f"/api/v1/papers/{paper_id}"
    owner_chat = [{"id": "o", "messages": []}]
    commenter_chat = [{"id": "c", "messages": []}]
    res_102 = await client.patch(url, headers=people["owner"][1], json={"metadata": {"chat_threads": owner_chat}})
    assert res_102.status_code == 200
    res = await client.patch(url, headers=people["commenter"][1], json={"metadata": {"chat_threads": commenter_chat}})
    assert res.status_code == 200
    res_103 = await client.patch(url, headers=people["viewer"][1], json={"metadata": {"chat_threads": []}})
    assert res_103.status_code == 403
    # A commenter may save only their chat, nothing else.
    res_104 = await client.patch(url, headers=people["commenter"][1], json={"metadata": {"compiler": "xelatex"}})
    assert res_104.status_code == 403
    owner_md = (await client.get(url, headers=people["owner"][1])).json()["metadata"]
    commenter_md = (await client.get(url, headers=people["commenter"][1])).json()["metadata"]
    editor_md = (await client.get(url, headers=people["editor"][1])).json()["metadata"]
    assert owner_md["chat_threads"] == owner_chat and "chat_threads_by_user" not in owner_md
    assert commenter_md["chat_threads"] == commenter_chat
    assert editor_md["chat_threads"] == []


@pytest.mark.asyncio
async def test_share_metadata_cannot_be_overwritten_by_patch(client, team):
    paper_id, people = team
    await client.post(f"/api/v1/papers/{paper_id}/share", headers=people["owner"][1])
    res = await client.patch(
        f"/api/v1/papers/{paper_id}", headers=people["editor"][1], json={"metadata": {"share": {"token": "mine"}}}
    )
    assert res.status_code == 200 and "share" not in res.json()["metadata"]
    status = (await client.get(f"/api/v1/papers/{paper_id}/share", headers=people["owner"][1])).json()
    assert status["enabled"] is True and status["token"] != "mine"


@pytest.mark.asyncio
async def test_stale_save_of_a_shared_paper_is_a_409(client, team):
    paper_id, people = team
    url = f"/api/v1/papers/{paper_id}"
    first = await client.patch(url, headers=people["owner"][1], json={"latex": "v1", "expected_version": 0})
    assert first.status_code == 200 and first.json()["version"] == 1
    stale = await client.patch(url, headers=people["editor"][1], json={"latex": "editor's", "expected_version": 0})
    assert stale.status_code == 409
    assert stale.json()["detail"] == {"code": "paper_version_conflict", "current_version": 1}
    fresh = await client.patch(url, headers=people["editor"][1], json={"latex": "editor's", "expected_version": 1})
    assert fresh.status_code == 200 and fresh.json()["version"] == 2
    # Metadata-only saves never conflict, and saves without a version keep working (single-author clients).
    res_105 = await client.patch(url, headers=people["editor"][1], json={"metadata": {"x": 1}, "expected_version": 0})
    assert res_105.status_code == 200
    res_19 = await client.patch(url, headers=people["owner"][1], json={"latex": "v3"})
    assert res_19.json()["version"] == 3


@pytest.mark.asyncio
async def test_unknown_paper_and_bad_ids(client, collab_db):
    _o, owner = await _user(client, "solo@uni.edu")
    res_20 = await client.get(f"/api/v1/papers/{uuid.uuid4()}", headers=owner)
    assert res_20.status_code == 404
    res_21 = await client.get("/api/v1/papers/not-a-uuid", headers=owner)
    assert res_21.status_code == 400
    res_22 = await client.get(f"/api/v1/papers/{uuid.uuid4()}/collaborators", headers=owner)
    assert res_22.status_code == 404


@pytest.mark.asyncio
async def test_session_routes_respect_metadata_rules(client, team):
    """/sessions must not be a way around the /papers rules: no share link, no one else's chats,
    no rename unless owner, and reads show the same view as GET /papers/{id}."""
    paper_id, people = team
    url = f"/api/v1/papers/{paper_id}"
    await client.post(f"{url}/share", headers=people["owner"][1])
    owner_chat = [{"id": "o", "messages": []}]
    await client.patch(url, headers=people["owner"][1], json={"metadata": {"chat_threads": owner_chat}})

    res = await client.patch(
        f"/api/v1/sessions/{paper_id}",
        headers=people["editor"][1],
        json={
            "name": "Renamed by editor",
            "metadata": {"share": {"token": "x", "enabled": True}, "chat_threads_by_user": {}, "compiler": "xelatex"},
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["name"] != "Renamed by editor"
    assert "share" not in body["metadata"] and "chat_threads_by_user" not in body["metadata"]
    assert body["metadata"]["chat_threads"] == []  # the editor's own (none), not the owner's
    assert body["metadata"]["compiler"] == "xelatex"  # ordinary keys are still written

    status = (await client.get(f"{url}/share", headers=people["owner"][1])).json()
    assert status["token"] != "x"
    owner_md = (await client.get(url, headers=people["owner"][1])).json()["metadata"]
    assert owner_md["chat_threads"] == owner_chat

    viewer = (await client.get(f"/api/v1/sessions/{paper_id}", headers=people["viewer"][1])).json()
    assert "share" not in viewer["metadata"] and viewer["metadata"]["chat_threads"] == []

    # The public share snapshot carries only what a reader needs.
    public = (await client.get(f"/api/v1/share/{status['token']}")).json()
    assert set(public["metadata"]) <= {"files", "mainFile", "compiler", "assets"}


@pytest.mark.asyncio
async def test_the_cover_letter_is_for_people_who_write_the_paper(client, team):
    paper_id, people = team
    url = f"/api/v1/papers/{paper_id}"
    letter = {"study": "What we asked", "notes": "An earlier review said no"}
    saved = await client.patch(url, headers=people["editor"][1], json={"metadata": {"cover_letter": letter}})
    assert saved.status_code == 200 and saved.json()["metadata"]["cover_letter"] == letter
    for path in (url, f"/api/v1/sessions/{paper_id}"):
        for role, seen in (("owner", letter), ("editor", letter), ("commenter", None), ("viewer", None)):
            body = (await client.get(path, headers=people[role][1])).json()
            assert body["metadata"].get("cover_letter") == seen, (path, role)

    # A commenter saving a chat must not take the letter away.
    chat = await client.patch(url, headers=people["commenter"][1], json={"metadata": {"chat_threads": []}})
    assert chat.status_code == 200 and "cover_letter" not in chat.json()["metadata"]
    owner = (await client.get(url, headers=people["owner"][1])).json()
    assert owner["metadata"]["cover_letter"] == letter

    share = (await client.post(f"{url}/share", headers=people["owner"][1])).json()
    public = await client.get(f"/api/v1/share/{share['token']}")
    assert public.status_code == 200 and "earlier review" not in public.text


# --- document history ------------------------------------------------------------------------------


@pytest.mark.asyncio
@pytest.mark.parametrize("role", ROLES)
async def test_matrix_document_history(client, team, role):
    paper_id, people = team
    url = f"/api/v1/papers/{paper_id}/snapshots"
    owner = people["owner"][1]
    first = await client.post(url, headers=owner, json={"label": "Submitted"})
    assert first.status_code == 201, first.text
    sid = first.json()["id"]
    headers = people[role][1]

    listed = await client.get(url, headers=headers)
    assert listed.status_code == _expect({"owner", "editor", "commenter", "viewer"}, role)
    read = await client.get(f"{url}/{sid}", headers=headers)
    assert read.status_code == _expect({"owner", "editor", "commenter", "viewer"}, role)
    if read.status_code == 200:
        assert read.json()["files"][0]["content"] == "\\documentclass{article}"
        assert listed.json()["can_save"] == (role in ("owner", "editor"))
    saved = await client.post(url, headers=headers, json={"label": "Mine"})
    assert saved.status_code == {"owner": 201, "editor": 201}.get(role, _expect(set(), role))
    renamed = await client.patch(f"{url}/{sid}", headers=headers, json={"label": "Camera-ready"})
    assert renamed.status_code == _expect({"owner", "editor"}, role)
    deleted = await client.delete(f"{url}/{sid}", headers=headers)
    assert deleted.status_code == {"owner": 204}.get(role, _expect(set(), role))


@pytest.mark.asyncio
async def test_history_checkpoints_before_edits_and_keeps_versions_private(client, team, monkeypatch):
    from datetime import timedelta

    from src.services import snapshot_service

    paper_id, people = team
    url = f"/api/v1/papers/{paper_id}"
    owner = people["owner"][1]
    # The first content save keeps the text as it was before it.
    res = await client.patch(url, headers=owner, json={"latex": "VERSION 2"})
    assert res.status_code == 200
    versions = (await client.get(f"{url}/snapshots", headers=owner)).json()["snapshots"]
    assert [v["kind"] for v in versions] == ["auto"]
    auto = (await client.get(f"{url}/snapshots/{versions[0]['id']}", headers=owner)).json()
    assert auto["files"][0]["content"] == "\\documentclass{article}"
    # A second save within the interval takes no new checkpoint.
    await client.patch(url, headers=owner, json={"latex": "VERSION 3"})
    assert len((await client.get(f"{url}/snapshots", headers=owner)).json()["snapshots"]) == 1
    # After a quiet spell it does; old automatic ones are pruned, named ones kept.
    monkeypatch.setattr(snapshot_service, "AUTO_INTERVAL", timedelta(0))
    monkeypatch.setattr(snapshot_service, "MAX_AUTO", 2)
    for n in range(4, 8):
        await client.patch(url, headers=owner, json={"latex": f"VERSION {n}"})
    kinds = [v["kind"] for v in (await client.get(f"{url}/snapshots", headers=owner)).json()["snapshots"]]
    assert kinds.count("auto") == 2
    # Naming an automatic version keeps it.
    newest = (await client.get(f"{url}/snapshots", headers=owner)).json()["snapshots"][0]
    named = await client.patch(f"{url}/snapshots/{newest['id']}", headers=owner, json={"label": "Keep"})
    assert named.json()["kind"] == "manual"
    # A version id from another paper is not found through this one.
    other = await _paper(client, people["outsider"][1])
    crossed = await client.get(f"/api/v1/papers/{other}/snapshots/{newest['id']}", headers=people["outsider"][1])
    assert crossed.status_code == 404
    too_long = await client.post(f"{url}/snapshots", headers=owner, json={"label": "x" * 201})
    assert too_long.status_code == 422


@pytest.mark.asyncio
@pytest.mark.parametrize("role", ROLES)
async def test_matrix_word_export(client, team, role):
    paper_id, people = team
    res = await client.get(f"/api/v1/papers/{paper_id}/export/docx?style=apa", headers=people[role][1])
    assert res.status_code == _expect({"owner", "editor", "commenter", "viewer"}, role)
    if res.status_code == 200:
        assert res.headers["content-type"].startswith("application/vnd.openxmlformats")
        assert res.content[:2] == b"PK" and "x-export-warnings" in res.headers
    bad = await client.get(f"/api/v1/papers/{paper_id}/export/docx?style=mla", headers=people[role][1])
    assert bad.status_code in (404, 422)


@pytest.mark.asyncio
async def test_changes_copy_against_a_version(client, team, monkeypatch, tmp_path):
    """Readers can download the marked-up copy (latexdiff) as .tex or PDF; outsiders cannot."""
    import base64
    import stat

    from src.models.schemas import CompileResponse
    from src.services import changes_export

    paper_id, people = team
    owner = people["owner"][1]
    url = f"/api/v1/papers/{paper_id}"
    sid = (await client.post(f"{url}/snapshots", headers=owner, json={"label": "Submitted"})).json()["id"]
    await client.patch(url, headers=owner, json={"latex": "\\begin{document} revised \\end{document}"})

    script = tmp_path / "latexdiff"
    script.write_text('#!/bin/sh\necho DIFF; cat "$3"\n')
    script.chmod(script.stat().st_mode | stat.S_IEXEC)
    monkeypatch.setattr(changes_export, "find_latexdiff", lambda: str(script))
    compiled = {}

    def fake_compile(request, *, owner_key=""):
        compiled["latex"], compiled["owner"] = request.latex, owner_key
        return CompileResponse(success=True, pdf_base64=base64.b64encode(b"%PDF-1.5 marked").decode())

    monkeypatch.setattr("src.api.snapshot_routes.compile_latex", fake_compile)

    tex = await client.get(f"{url}/snapshots/{sid}/changes?format=tex", headers=people["viewer"][1])
    assert tex.status_code == 200, tex.text
    assert "DIFF" in tex.text and "revised" in tex.text
    assert "paper-changes.tex" in tex.headers["content-disposition"]
    pdf = await client.get(f"{url}/snapshots/{sid}/changes", headers=people["commenter"][1])
    assert pdf.status_code == 200 and pdf.content == b"%PDF-1.5 marked"
    assert pdf.headers["content-type"] == "application/pdf"
    assert compiled["owner"] == f"user:{people['commenter'][0]}"

    outsider = await client.get(f"{url}/snapshots/{sid}/changes", headers=people["outsider"][1])
    assert outsider.status_code in (403, 404)
    missing = await client.get(f"{url}/snapshots/00000000-0000-0000-0000-000000000000/changes", headers=owner)
    assert missing.status_code == 404

    def failing_compile(request, *, owner_key=""):
        return CompileResponse(success=False, error="! Undefined control sequence.")

    monkeypatch.setattr("src.api.snapshot_routes.compile_latex", failing_compile)
    failed = await client.get(f"{url}/snapshots/{sid}/changes", headers=owner)
    assert (failed.status_code, failed.json()["detail"]) == (422, "changes_compile_failed")
    monkeypatch.setattr(changes_export, "find_latexdiff", lambda: None)
    unavailable = await client.get(f"{url}/snapshots/{sid}/changes?format=tex", headers=owner)
    assert (unavailable.status_code, unavailable.json()["detail"]) == (503, "latexdiff_unavailable")
