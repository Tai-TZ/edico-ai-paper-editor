"""A fake model and a fake OpenAlex for the tests of ``/ask`` and ``/research``."""

from __future__ import annotations

import json

from langchain_core.messages import AIMessage, AIMessageChunk

from src.models.schemas import ChatRequest
from src.services.chat_stream import stream_chat
from src.services.research import ask
from src.services.research.openalex_api import WorksPage


def work(wid: str, title: str, **extra) -> dict:
    words = extra.pop("abstract", f"abstract of {title}").split()
    return {
        "id": f"https://openalex.org/{wid}",
        "display_name": title,
        "publication_year": extra.pop("year", 2023),
        "cited_by_count": extra.pop("cited", 5),
        "doi": extra.pop("doi", None),
        "is_retracted": extra.pop("retracted", False),
        "authorships": [{"author": {"display_name": "Ada Lovelace"}}],
        "open_access": {"oa_url": None},
        "abstract_inverted_index": {w: [i] for i, w in enumerate(words)} if words else None,
    }


class FakeLlm:
    """``ainvoke`` answers the planner, ``astream`` the answer; both keep the messages they got."""

    def __init__(self, plan: str | Exception = "", answer: list[str] | None = None) -> None:
        self.plan, self.answer = plan, answer or []
        self.plan_messages: list = []
        self.answer_messages: list = []

    async def ainvoke(self, messages):
        self.plan_messages = messages
        if isinstance(self.plan, Exception):
            raise self.plan
        return AIMessage(content=self.plan)

    async def astream(self, messages):
        self.answer_messages = messages
        for piece in self.answer:
            yield AIMessageChunk(content=piece)


def fake_papers(monkeypatch):
    """Install a fake model and fake OpenAlex; returns the requests OpenAlex received.

    Crossref and arXiv are unreachable unless a test replaces ``search_dois`` itself.
    """

    def install(llm: FakeLlm, pages: WorksPage | Exception | dict[str, WorksPage | Exception]) -> list[dict]:
        seen: list[dict] = []

        async def fake_query(params, *, client=None):
            seen.append(params)
            page = pages.get(params.get("search", ""), WorksPage(0)) if isinstance(pages, dict) else pages
            if isinstance(page, Exception):
                raise page
            return page

        async def no_registry(_queries, **_kw):
            return None

        monkeypatch.setattr(ask, "query_works", fake_query)
        monkeypatch.setattr(ask, "search_dois", no_registry)
        monkeypatch.setattr(ask, "get_llm", lambda **_kw: llm)
        monkeypatch.setattr("src.services.chat_stream.get_llm", lambda **_kw: llm)
        monkeypatch.setattr("src.services.chat_stream.enforce_llm_quota_for_paper", lambda *_a, **_k: None)
        return seen

    return install


async def stream_events(request: ChatRequest) -> list[tuple[str, dict]]:
    out = []
    async for chunk in stream_chat(request):
        for block in chunk.split("\n\n"):
            lines = dict(line.split(": ", 1) for line in block.split("\n") if ": " in line and not line.startswith(":"))
            if "event" in lines:
                out.append((lines["event"], json.loads(lines["data"])))
    return out


def done_payload(events) -> dict:
    return next(data for name, data in events if name == "done")


def error_message(events) -> str:
    return next(data["message"] for name, data in events if name == "error")
