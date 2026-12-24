"""A save of the session store can wait up to 40 s for someone else's lock on the paper (``retry_on_lock_timeout``).
Async code must hand it to a thread: on the event loop, every other request would wait with it."""

from __future__ import annotations

import asyncio

import pytest
from langchain_core.messages import AIMessage

from src.agents.nodes import academic_nodes as nodes
from src.api import routes
from src.models.schemas import ChatRequest
from src.services.chat_stream import stream_chat
from src.services.edit_planner import EditPlan
from src.services.sessions import InMemorySessionStore

PAPER = "paper-1"
TEXT = "Deep learning has transformed computer vision research in the last decade \\cite{a}."
LATEX = f"\\documentclass{{article}}\n\\begin{{document}}\n\\section{{Intro}}\n{TEXT}\n\\end{{document}}\n"
STATE = {"session_id": PAPER, "latex": LATEX, "query": "Make the introduction shorter"}


@pytest.fixture
def saves(monkeypatch):
    """The saves so far, each with whether it ran on the event loop."""
    made: list[tuple[str, bool]] = []

    def watch(name: str) -> None:
        save = getattr(InMemorySessionStore, name)

        def watched(*args, **kwargs):
            made.append((name, asyncio._get_running_loop() is not None))
            return save(*args, **kwargs)

        monkeypatch.setattr(InMemorySessionStore, name, watched)

    for name in ("create", "update", "add_revision", "set_citation_registry", "set_logic_audit_report"):
        watch(name)
    return made


@pytest.fixture(autouse=True)
def instant_answers(monkeypatch):
    """Models and registries answer at once."""

    class Model:
        async def ainvoke(self, _messages):
            return AIMessage("Deep learning has changed computer vision research.")

    async def agent(_state):
        return {"response": "ok"}

    async def verified(entries, **_kwargs):
        return [{"key": entry["key"], "status": "verified"} for entry in entries]

    async def audited(**_kwargs):
        return {"response": "ok", "logic_audit_report": {"sections": []}}

    async def plan(*_args, **_kwargs):
        return EditPlan(target_type="section", target_id="Intro", operation="replace_snippet", label="Intro")

    async def rewritten(*_args, **_kwargs):
        return "\\section{Intro}\nDeep learning has changed computer vision research \\cite{a}."

    monkeypatch.setattr("src.services.llm.get_provider_api_keys", lambda _provider: ["test-key"])
    monkeypatch.setattr(routes.agent, "ainvoke", agent)
    monkeypatch.setattr(routes, "verify_citations", verified)
    monkeypatch.setattr(nodes, "verify_citations", verified)
    monkeypatch.setattr("src.services.logic_audit.runner.run_logic_audit", audited)
    monkeypatch.setattr(nodes, "get_llm", lambda **_kwargs: Model())
    monkeypatch.setattr(nodes, "plan_edit", plan)
    monkeypatch.setattr(nodes, "execute_edit_plan", rewritten)


def _post(url: str, **body):
    async def call(client):
        res = await client.post(f"/api/v1{url}", json={"session_id": PAPER, **body})
        assert res.status_code == 200, res.text

    return call


async def _verify_citations(client):
    await asyncio.to_thread(routes.session_store.create, PAPER, latex_content=LATEX)
    await _post("/citations/verify")(client)


async def _logic_stream(_client):
    open_file = {"active_file": "method.tex", "active_file_content": TEXT}
    request = ChatRequest(message="/logic", task="logic", session_id=PAPER, latex_content=LATEX, **open_file)
    async for _event in stream_chat(request):
        pass


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("run", "made"),
    [
        pytest.param(lambda _: nodes.parse_node(STATE), {"create", "update"}, id="parse"),
        pytest.param(lambda _: nodes.edit_node(STATE), {"add_revision"}, id="edit"),
        pytest.param(lambda _: nodes.style_node({**STATE, "selection": TEXT}), {"add_revision"}, id="style"),
        pytest.param(lambda _: nodes.citation_node(STATE), {"set_citation_registry"}, id="citation"),
        pytest.param(lambda _: nodes.logic_node(STATE), {"set_logic_audit_report"}, id="logic"),
        pytest.param(_logic_stream, {"create", "update", "set_logic_audit_report"}, id="logic stream"),
        pytest.param(_post("/chat", message="Hello", latex_content=LATEX), {"create", "update"}, id="chat"),
        pytest.param(_post("/edit/style", text=TEXT), {"create"}, id="edit style"),
        pytest.param(_verify_citations, {"set_citation_registry"}, id="verify citations"),
        pytest.param(_post("/citations/relevance"), {"create"}, id="citation relevance"),
    ],
)
async def test_async_code_saves_in_a_thread(client, saves, run, made):
    await run(client)
    assert made <= {name for name, _ in saves}
    assert not made & {name for name, on_the_loop in saves if on_the_loop}
