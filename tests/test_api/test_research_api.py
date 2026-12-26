"""POST /api/v1/research/{related,landscape,references}: auth, validation, rate limit, OpenAlex outage.

Same throwaway-sqlite + real bearer token pattern as ``tests/test_preflight/test_api.py``. OpenAlex
is never contacted: ``query_works`` is replaced in the service module.
"""

from __future__ import annotations

import os

import pytest

from src.api import research_routes
from src.config import get_settings
from src.db.engine import init_db, reset_db_state
from src.services.research import service
from src.services.research.openalex_api import ResearchUnavailableError, WorksPage
from tests.test_api.auth_helpers import register_user_via_verification


@pytest.fixture
def research_db(monkeypatch):
    db_path = os.path.join(os.path.dirname(__file__), "_test_research.db")
    if os.path.exists(db_path):
        os.remove(db_path)
    url = f"sqlite:///{db_path}"
    monkeypatch.setenv("DATABASE_URL", url)
    monkeypatch.setenv("DIRECT_DATABASE_URL", url)
    monkeypatch.setenv("AUTH_SECRET_KEY", "test-secret-key-for-jwt-signing-32chars")
    monkeypatch.setenv("APP_ENV", "test")
    for name in ("SMTP_HOST", "SMTP_FROM", "SMTP_USER", "SMTP_PASSWORD"):
        monkeypatch.setenv(name, "")
    get_settings.cache_clear()
    reset_db_state()
    init_db()
    research_routes.reset_research_rate_limit()
    yield
    research_routes.reset_research_rate_limit()
    reset_db_state()
    get_settings.cache_clear()
    import src.services.sessions as sessions_mod

    sessions_mod._store = None
    if os.path.exists(db_path):
        try:
            os.remove(db_path)
        except OSError:
            pass


async def _headers(client) -> dict[str, str]:
    body = await register_user_via_verification(
        client, name="Research Tester", email="research-test@example.com", password="SecurePass1"
    )
    return {"Authorization": f"Bearer {body['access_token']}"}


def _page(*titles: str) -> WorksPage:
    return WorksPage(
        count=len(titles),
        results=[{"id": f"https://openalex.org/W{i}", "display_name": t} for i, t in enumerate(titles, 1)],
    )


@pytest.fixture
def fake_openalex(monkeypatch):
    calls: list[dict] = []

    async def fake(params, *, client=None):
        calls.append(params)
        return _page("Graph networks for molecules")

    monkeypatch.setattr(service, "query_works", fake)
    return calls


@pytest.mark.asyncio
async def test_requires_auth(client, research_db):
    res = await client.post("/api/v1/research/related", json={"query": "x"})
    assert res.status_code == 401


@pytest.mark.asyncio
async def test_related(client, research_db, fake_openalex):
    headers = await _headers(client)
    res = await client.post(
        "/api/v1/research/related",
        headers=headers,
        json={"latex_content": "\\title{Graph networks}\\keywords{molecules}", "limit": 10},
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["manuscript"] == {"title": "Graph networks", "has_abstract": False, "keywords": ["molecules"]}
    assert body["query"] == "Graph networks molecules"
    assert body["works"][0]["title"] == "Graph networks for molecules"
    assert body["works"][0]["overlap"] in ("high", "moderate", "low")
    assert fake_openalex[0]["per-page"] == "10"


@pytest.mark.asyncio
async def test_related_needs_a_title_abstract_or_query(client, research_db, fake_openalex):
    headers = await _headers(client)
    res = await client.post("/api/v1/research/related", headers=headers, json={"latex_content": "prose only"})
    assert res.status_code == 422
    assert res.json()["detail"] == "no_title_or_abstract"
    assert fake_openalex == []


@pytest.mark.asyncio
async def test_landscape_validates_terms(client, research_db, fake_openalex):
    headers = await _headers(client)
    res = await client.post("/api/v1/research/landscape", headers=headers, json={"terms": ["one"]})
    assert res.status_code == 422
    ok = await client.post("/api/v1/research/landscape", headers=headers, json={"terms": ["graph", "molecule"]})
    assert ok.status_code == 200, ok.text
    assert [t["term"] for t in ok.json()["terms"]] == ["graph", "molecule"]
    assert len(fake_openalex) == 3


@pytest.mark.asyncio
async def test_references_need_entries(client, research_db, fake_openalex):
    headers = await _headers(client)
    res = await client.post("/api/v1/research/references", headers=headers, json={"bib_content": "no entries"})
    assert res.status_code == 422
    ok = await client.post(
        "/api/v1/research/references",
        headers=headers,
        json={"bib_content": "@article{a, title={T}, doi={10.1000/x}, year={2020}}"},
    )
    assert ok.status_code == 200, ok.text
    assert ok.json()["checked"] == 1


@pytest.mark.asyncio
async def test_openalex_outage_is_a_503(client, research_db, monkeypatch):
    async def down(params, *, client=None):
        raise ResearchUnavailableError("rate_limited")

    monkeypatch.setattr(service, "query_works", down)
    headers = await _headers(client)
    res = await client.post("/api/v1/research/related", headers=headers, json={"query": "graph"})
    assert res.status_code == 503
    assert res.json()["detail"] == "openalex_rate_limited"


@pytest.mark.asyncio
async def test_rate_limited_per_user(client, research_db, fake_openalex, monkeypatch):
    monkeypatch.setattr(research_routes, "RATE_LIMIT", 2)
    headers = await _headers(client)
    for _ in range(2):
        assert (await client.post("/api/v1/research/related", headers=headers, json={"query": "g"})).status_code == 200
    res = await client.post("/api/v1/research/related", headers=headers, json={"query": "g"})
    assert res.status_code == 429


@pytest.mark.asyncio
async def test_reference_gate_endpoint(client, research_db, monkeypatch):
    from src.services.research import reference_gate as gate

    async def fake_verify(entries, **_kwargs):
        return [{"key": e["key"], "status": "verified", "layers": ["crossref"], "metadata": {}} for e in entries]

    async def fake_query(params, *, client=None):
        return WorksPage(count=0)

    monkeypatch.setattr(gate, "verify_citations", fake_verify)
    monkeypatch.setattr(gate, "query_works", fake_query)
    assert (await client.post("/api/v1/research/reference-gate", json={})).status_code == 401
    headers = await _headers(client)
    res = await client.post(
        "/api/v1/research/reference-gate",
        headers=headers,
        json={"latex_content": "\\cite{a,missing}", "bib_content": "@article{a, title={T}, doi={10.1000/a}}"},
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert (body["cited"], body["ok"], body["blockers"], body["retraction_checked"]) == (2, 1, 1, True)
    assert body["items"][0] == {
        "key": "missing",
        "title": "",
        "status": "missing_entry",
        "severity": "blocker",
        "doi": "",
        "found_title": "",
        "sources": [],
    }


@pytest.mark.asyncio
async def test_cite_suggestions_endpoint(client, research_db, fake_openalex):
    headers = await _headers(client)
    short = await client.post(
        "/api/v1/research/cite-suggestions", headers=headers, json={"sentence": "GNNs \\cite{x}."}
    )
    assert short.status_code == 422
    assert short.json()["detail"] == "sentence_too_short"
    assert fake_openalex == []
    res = await client.post(
        "/api/v1/research/cite-suggestions",
        headers=headers,
        json={"sentence": "Graph networks model molecules well \\cite{old}.", "context": "Drug discovery.", "limit": 3},
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert "old" not in body["query"]  # the existing \cite key is not search text
    assert body["works"][0]["title"] == "Graph networks for molecules"


@pytest.mark.asyncio
async def test_journals_endpoint(client, research_db, monkeypatch):
    async def fake_sources(params, *, client=None):
        return WorksPage(count=0)

    async def fake_works(params, *, client=None):
        return WorksPage(count=0)

    monkeypatch.setattr(service, "query_works", fake_works)
    monkeypatch.setattr(service, "query_sources", fake_sources)
    headers = await _headers(client)
    assert (await client.post("/api/v1/research/journals", headers=headers, json={})).status_code == 422
    res = await client.post("/api/v1/research/journals", headers=headers, json={"query": "graph networks"})
    assert res.status_code == 200, res.text
    assert res.json()["venues"] == []


@pytest.mark.asyncio
async def test_watch_endpoint_validates_and_filters_seen_ids(client, research_db, fake_openalex):
    headers = await _headers(client)
    bad = await client.post("/api/v1/research/watch", headers=headers, json={"query": "g", "since": "yesterday"})
    assert bad.status_code == 422
    res = await client.post(
        "/api/v1/research/watch",
        headers=headers,
        json={"query": "graph networks", "since": "2026-11-01", "seen_ids": ["W1", "evil|filter", 3]},
    )
    assert res.status_code == 200, res.text
    assert res.json()["works"] == []  # W1 (the only result) was already seen
    fresh = await client.post(
        "/api/v1/research/watch", headers=headers, json={"query": "graph networks", "since": "2026-11-01"}
    )
    assert [w["id"] for w in fresh.json()["works"]] == ["W1"]


# --- the Related Work draft ----------------------------------------------------------------------


async def _paper(client, headers) -> str:
    body = {"name": "Draft Paper", "latex": "\\documentclass{article}"}
    res = await client.post("/api/v1/papers", headers=headers, json=body)
    assert res.status_code == 201, res.text
    return res.json()["id"]


def _draft_body(paper_id: str, **extra) -> dict:
    return {"session_id": paper_id, "topic": "RAG", "sources": [{"n": 1, "id": "W1"}], **extra}


@pytest.fixture
def draft_world(monkeypatch):
    """One readable paper with a registry record, and a model that cites it."""
    from src.services.citations.lookup import LookupResult
    from src.services.research import ask, draft
    from tests.test_services.ask_fakes import FakeLlm, fake_papers, work

    paper = work("W1", "Dense methods", doi="https://doi.org/10.1/a")
    fake_papers(monkeypatch)(FakeLlm(answer=["It works [1]."]), WorksPage(1, [paper]))

    async def record(identifier, **_kw):
        return LookupResult(True, "doi", identifier, "crossref", "article", {"title": "Dense methods"}, [("Lee", "A")])

    monkeypatch.setattr(draft, "lookup_reference", record)
    return ask


@pytest.mark.asyncio
async def test_draft_is_recorded_as_a_pending_ai_suggestion(client, research_db, draft_world):
    headers = await _headers(client)
    paper_id = await _paper(client, headers)
    res = await client.post("/api/v1/research/draft", headers=headers, json=_draft_body(paper_id))
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["text"] == "It works~\\cite{leedense}."
    assert body["bib_entries"].startswith("@article{leedense,")
    done = await client.post(
        f"/api/v1/revisions/{paper_id}/{body['revision_id']}", headers=headers, json={"action": "accepted"}
    )
    assert done.status_code == 200
    report = (await client.get(f"/api/v1/papers/{paper_id}/ai-disclosure", headers=headers)).json()
    row = next(r for r in report["by_task"] if r["task"] == "research")
    assert (row["interactions"], row["accepted"]) == (1, 1)


@pytest.mark.asyncio
async def test_draft_needs_an_editor_and_valid_sources(client, research_db, draft_world):
    headers = await _headers(client)
    paper_id = await _paper(client, headers)
    other = await register_user_via_verification(
        client, name="Someone Else", email="research-other@example.com", password="SecurePass1"
    )
    stranger = {"Authorization": f"Bearer {other['access_token']}"}
    url = "/api/v1/research/draft"
    assert (await client.post(url, json=_draft_body(paper_id))).status_code == 401
    assert (await client.post(url, headers=stranger, json=_draft_body(paper_id))).status_code == 404
    for sources in ([], [{"n": 1, "id": "W1|W2"}], [{"n": 0, "id": "W1"}]):
        res = await client.post(url, headers=headers, json=_draft_body(paper_id, sources=sources))
        assert res.status_code == 422


@pytest.mark.asyncio
@pytest.mark.parametrize(("locale", "told"), [("vi", "Chưa cấu hình API key"), ("en", "No API key is set up")])
async def test_draft_failure_of_the_ai_is_told_in_the_language_of_the_interface(
    client, research_db, draft_world, monkeypatch, locale, told
):
    def no_key(**_kw):
        raise ValueError("No API key configured for provider 'zai'.")

    headers = await _headers(client)
    paper_id = await _paper(client, headers)
    monkeypatch.setattr(draft_world, "get_llm", no_key)
    res = await client.post("/api/v1/research/draft", headers=headers, json=_draft_body(paper_id, locale=locale))
    assert res.status_code == 502
    assert res.json()["detail"]["code"] == "llm_error"
    assert res.json()["detail"]["message"].startswith(told)


@pytest.mark.asyncio
async def test_draft_outage_is_an_error_code(client, research_db, draft_world, monkeypatch):
    async def down(*_a, **_k):
        raise ResearchUnavailableError()

    headers = await _headers(client)
    paper_id = await _paper(client, headers)
    monkeypatch.setattr(draft_world, "query_works", down)
    res = await client.post("/api/v1/research/draft", headers=headers, json=_draft_body(paper_id))
    assert (res.status_code, res.json()["detail"]) == (503, "openalex_unavailable")
