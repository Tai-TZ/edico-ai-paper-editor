"""``/research``: planning, search budget, stopping, and the Related Work draft written from a report.

As in ``test_ask.py``, nothing here reaches the network or a model.
"""

from __future__ import annotations

import asyncio
import json
import time

import pytest

from src.models.research_schemas import ResearchDraftRequest
from src.models.schemas import AskOptions, ChatRequest
from src.services.citations.lookup import LookupResult
from src.services.research import ask, deep, draft
from src.services.research.manuscript import Manuscript
from src.services.research.openalex_api import WorksPage
from src.services.sessions import InMemorySessionStore
from tests.test_services.ask_fakes import FakeLlm as _FakeLlm
from tests.test_services.ask_fakes import done_payload as _done
from tests.test_services.ask_fakes import error_message as _error
from tests.test_services.ask_fakes import fake_papers
from tests.test_services.ask_fakes import stream_events as _events
from tests.test_services.ask_fakes import work as _work

BIB = "@article{known, title={Known paper about retrieval}, doi={10.1000/known}, year={2021}}"


@pytest.fixture
def setup(monkeypatch):
    return fake_papers(monkeypatch)


PLAN = json.dumps(
    {
        "topic": "retrieval augmented generation",
        "parts": [{"question": f"Question {i}?", "query": f"query {word}"} for i, word in enumerate("abcdefg")],
    }
)


def _pages(per_query: int = 4) -> dict[str, WorksPage]:
    return {
        f"query {word}": WorksPage(
            per_query, [_work(f"W{q}{i}", f"Paper {word} number {i}") for i in range(1, per_query + 1)]
        )
        for q, word in enumerate("abcde", start=1)
    }


def _request(message: str = "RAG", **extra) -> ChatRequest:
    return ChatRequest(message=message, task="research", locale="en", **extra)


@pytest.mark.asyncio
async def test_a_run_makes_five_searches_and_keeps_papers_from_each(setup):
    llm = _FakeLlm(PLAN, ["Overall [1].\n\n### Question 0?\nIt works [2][99]."])
    seen = setup(llm, _pages())
    done = _done(await _events(_request()))
    assert [params["search"] for params in seen] == [f"query {w}" for w in "abcde"]
    assert len(done["sources"]) == deep.MAX_SOURCES
    # Three from every sub-question: no single query fills the report.
    assert sorted({s["id"][:2] for s in done["sources"]}) == ["W1", "W2", "W3", "W4", "W5"]
    assert done["response"].endswith("It works [2].")
    assert done["research_topic"] == "retrieval augmented generation"
    assert "Question 4?" in llm.answer_messages[1].content


@pytest.mark.asyncio
@pytest.mark.parametrize("plan", [RuntimeError("down"), "not json", '{"parts": [{"question": 3}, "x"]}'])
async def test_the_topic_is_searched_as_is_when_planning_fails(setup, plan):
    setup(_FakeLlm(plan), {})
    made = await deep.plan_topic("graph networks?", Manuscript(), [])
    assert (made.topic, made.queries) == ("graph networks?", ["graph networks"])


@pytest.mark.asyncio
async def test_a_report_that_cites_nothing_offers_no_draft(setup):
    setup(_FakeLlm(PLAN, ["Nothing fits."]), _pages())
    assert _done(await _events(_request()))["research_topic"] == ""


@pytest.mark.asyncio
async def test_library_scope_searches_nothing_new(setup):
    works = [_work("W1", "Known paper about retrieval", doi="https://doi.org/10.1000/known")]
    seen = setup(_FakeLlm(PLAN, ["Known [1]."]), WorksPage(1, works))
    done = _done(await _events(_request("retrieval", ask_options=AskOptions(scope="library", bib_content=BIB))))
    assert [s["in_bib_key"] for s in done["sources"]] == ["known"]
    assert all("search" not in params for params in seen)


@pytest.mark.asyncio
async def test_five_runs_an_hour(setup):
    setup(_FakeLlm(PLAN, ["Yes [1]."]), _pages())
    for _ in range(5):
        _done(await _events(_request()))
    assert "5 times in an hour" in _error(await _events(_request()))


def _run(stop, **extra):
    options = {"latex": "", "bib": "", "library_only": False, "from_year": None, "history": [], "locale": "en"}
    options |= {"provider": "google", "model": None, "temperature": 0.0, "limit_key": "me"}
    return deep.research_topic("RAG", **{**options, **extra}, cancelled=stop)


@pytest.mark.asyncio
async def test_stop_cancels_a_search_that_is_still_running(setup, monkeypatch):
    setup(_FakeLlm(PLAN), {})
    state = {"stop": False, "cancelled": False}

    async def slow(*_a, **_k):
        state["stop"] = True
        try:
            await asyncio.sleep(30)
        except asyncio.CancelledError:
            state["cancelled"] = True
            raise

    monkeypatch.setattr(deep, "find_sources", slow)
    started = time.monotonic()
    events = [e async for e in _run(lambda: state["stop"])]
    assert time.monotonic() - started < 2
    assert state["cancelled"]
    assert not any(isinstance(e, ask.AskResult) for e in events)


class _SilentLlm(_FakeLlm):
    """Writes ``answer`` and then says nothing more."""

    closed = False

    async def astream(self, messages):
        try:
            async for chunk in super().astream(messages):
                yield chunk
            await asyncio.sleep(30)
        finally:
            type(self).closed = True


@pytest.mark.asyncio
async def test_the_time_limit_keeps_what_was_written(setup, monkeypatch):
    setup(_SilentLlm(PLAN, ["Overall this holds [1]. And"]), _pages())
    monkeypatch.setattr(deep, "TIME_LIMIT_SEC", 0.5)
    events = [e async for e in _run(lambda: False)]
    result = events[-1]
    assert result.response.startswith("Overall this holds [1].")
    assert "3 minute limit" in result.response
    assert result.sources and not result.topic
    assert _SilentLlm.closed


@pytest.mark.asyncio
async def test_the_time_limit_is_explained_when_nothing_was_written(setup, monkeypatch):
    setup(_SilentLlm(PLAN), _pages())
    monkeypatch.setattr(deep, "TIME_LIMIT_SEC", 0.5)
    with pytest.raises(ask.AskError, match="3 minute limit"):
        [e async for e in _run(lambda: False)]


# --- the draft -----------------------------------------------------------------------------------


def test_numbers_become_keys_and_the_rest_is_escaped():
    text = "## Related Work\nGains of 5% [1][3]. A & B \\input{x} hold [2] [1].\n\nIn [0] and **bold** text."
    latex = draft.to_latex(text, {1: "a2020", 2: "b2021", 3: "a2020"}, "citep")
    first, second = latex.split("\n\n")
    assert first.startswith(r"Gains of 5\%~\citep{a2020}. A \& B ")
    assert first.endswith(r"hold~\citep{b2021,a2020}.")
    assert "\\input{" not in latex
    assert second == "In [0] and bold text."


def test_characters_the_classic_font_encoding_prints_wrong_are_spelled_out():
    # Without \\usepackage[T1]{fontenc}, a plain "<" comes out as an inverted exclamation mark.
    latex = draft.to_latex('The "gold" set (p < 0.05, a|b, r > 0.9) helps ([1]).', {1: "a2020"})
    assert latex == (r"The ``gold'' set (p \textless{} 0.05, a\textbar{}b, r \textgreater{} 0.9) helps (\cite{a2020}).")


def test_to_latex_stays_fast_on_hostile_input():
    started = time.perf_counter()
    for text in (" " * 50_000, "[1" * 50_000, "[1] " * 20_000, "#" * 50_000, "\n" * 50_000, '"' + "a" * 50_000):
        draft.to_latex(text, {1: "k"})
    assert time.perf_counter() - started < 2


def _draft_request(ids: list[str], **extra) -> ResearchDraftRequest:
    sources = [{"n": n, "id": i} for n, i in enumerate(ids, start=1)]
    return ResearchDraftRequest(session_id="s", topic="RAG", sources=sources, **extra)


@pytest.fixture
def registry(monkeypatch):
    """Registry records by DOI; anything else is not found. No quota, no database."""

    def install(records: dict[str, tuple[str, str]]) -> list[str]:
        asked: list[str] = []

        async def fake(identifier, **_kw):
            asked.append(identifier)
            if identifier not in records:
                return LookupResult(False, "doi", identifier, reason="not_found")
            family, title = records[identifier]
            fields = {"title": title, "year": "2023", "doi": identifier}
            return LookupResult(True, "doi", identifier, "crossref", "article", fields, [(family, "A.")])

        monkeypatch.setattr(draft, "lookup_reference", fake)
        monkeypatch.setattr(draft, "enforce_llm_quota_for_paper", lambda *_a, **_k: None)
        return asked

    return install


WORKS = WorksPage(
    4,
    [
        _work("W4", "Known paper about retrieval", doi="https://doi.org/10.1000/known"),
        _work("W3", "Untraceable work", doi="https://doi.org/10.1/none"),
        _work("W2", "Dense methods again", doi="https://doi.org/10.1/b"),
        _work("W1", "Dense methods", doi="https://doi.org/10.1/a", abstract="recall rose 12 percent"),
    ],
)


@pytest.mark.asyncio
async def test_a_draft_cites_only_papers_with_a_registry_record(setup, registry):
    llm = _FakeLlm(answer=["Recall rose 12 percent [1]. Others follow [2][3][9].\n\nThe rest is open."])
    setup(llm, WORKS)
    asked = registry({"10.1/a": ("Lee", "Dense methods"), "10.1/b": ("Lee", "Dense methods again")})
    request = _draft_request(["W1", "W2", "W3", "W4"], bib_content=BIB, report="First [1], third [3], last [4].")
    out = await draft.write_draft(request, user_id=None)
    # Two works that would share a key get their own; the known one keeps the key it has.
    assert out.new_keys == ["lee2023dense", "lee2023densea"]
    assert out.papers == 3
    assert out.text.startswith(r"Recall rose 12 percent~\cite{lee2023dense}.")
    assert r"\cite{lee2023densea,known}" in out.text
    assert out.bib_entries.count("@article{") == 2
    assert out.skipped == ["Untraceable work"]
    assert out.flags == []
    assert "10.1000/known" not in asked
    # The report's numbers follow the sources the model gets: W3 is gone and W4 is now source 3.
    assert "First [1], third , last [3]." in llm.answer_messages[1].content


@pytest.mark.asyncio
async def test_a_draft_is_saved_in_a_thread(setup, registry, monkeypatch):
    """As in ``test_saves_off_the_event_loop.py``: a save can wait for a lock on the paper."""
    on_the_loop = []
    monkeypatch.setattr(
        InMemorySessionStore,
        "add_revision",
        lambda *_args: on_the_loop.append(asyncio._get_running_loop() is not None),
    )
    setup(_FakeLlm(answer=["Recall rose 12 percent [1]."]), WORKS)
    registry({"10.1/a": ("Lee", "Dense methods")})
    await draft.write_draft(_draft_request(["W1"]), user_id=None)
    assert on_the_loop == [False]


@pytest.mark.asyncio
async def test_a_figure_no_abstract_contains_is_flagged(setup, registry):
    setup(_FakeLlm(answer=["Recall rose 47 percent [1]."]), WORKS)
    registry({"10.1/a": ("Lee", "Dense methods")})
    out = await draft.write_draft(_draft_request(["W1"]), user_id=None)
    assert [f.code for f in out.flags] == ["numeric_drift"]
    assert out.flags[0].message == "47"


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("ids", "answer", "code"),
    [(["W3"], "Unused", "draft_no_sources"), (["W1"], "No source at all.", "draft_uncited")],
)
async def test_no_draft_without_real_citations(setup, registry, ids, answer, code):
    setup(_FakeLlm(answer=[answer]), WORKS)
    registry({"10.1/a": ("Lee", "Dense methods")})
    with pytest.raises(draft.DraftError) as failure:
        await draft.write_draft(_draft_request(ids), user_id=None)
    assert failure.value.code == code


@pytest.mark.asyncio
async def test_a_paper_the_registry_refused_once_is_asked_again(setup, registry, monkeypatch):
    setup(_FakeLlm(answer=["Dense wins [1]."]), WORKS)
    registry({"10.1/a": ("Lee", "Dense methods")})
    answer = draft.lookup_reference
    refusals = [LookupResult(False, "doi", "10.1/a", reason="unavailable")]

    async def refused_once(identifier, **kw):
        return refusals.pop() if refusals else await answer(identifier, **kw)

    monkeypatch.setattr(draft, "lookup_reference", refused_once)
    monkeypatch.setattr(draft, "LOOKUP_RETRY_SEC", 0)
    out = await draft.write_draft(_draft_request(["W1"]), user_id=None)
    assert out.new_keys == ["lee2023dense"]
    assert out.skipped == []
