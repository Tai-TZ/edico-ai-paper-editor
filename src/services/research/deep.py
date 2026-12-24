"""``/research``: a short cited report on a topic.

A small model splits the topic into sub-questions, each one gets a single search, and the chat model
writes the report from the abstracts found. Searching, source numbering and streaming are those of
``/ask`` (``ask.py``); what differs is the plan, the size and the time limit. The Related Work draft
written from a finished report lives in ``draft.py``.
"""

from __future__ import annotations

import time
from collections.abc import AsyncIterator, Callable
from dataclasses import dataclass, replace
from typing import Any

from langchain_core.messages import HumanMessage, SystemMessage

from src.config import LLMProvider
from src.services.chat_context import format_conversation_history_block
from src.services.guardrails.prompt_injection import wrap_untrusted_user_text
from src.services.parser.latex import parse_bib_records
from src.services.prompts import get_prompt, render_user_prompt
from src.services.rate_window import RateLimitedError, SlidingWindow
from src.services.research.ask import (
    AskError,
    AskEvent,
    AskResult,
    AskStep,
    AskText,
    StoppedError,
    Written,
    chat_llm,
    clean_queries,
    find_sources,
    library_dois,
    numbered_sources,
    search_library,
    small_model_json,
    sourced_result,
    until_stopped,
    write_from_sources,
)
from src.services.research.manuscript import Manuscript, extract_manuscript
from src.services.research.openalex_api import ResearchUnavailableError
from src.services.stream_i18n import UiLocale, state_label

MAX_PARTS = 5  # one search each
MAX_SOURCES = 15
MAX_TOPIC_CHARS = 1000
TIME_LIMIT_SEC = 180.0
REGISTRY_BUDGET_SEC = 40.0  # Crossref answers one search at a time

RESEARCH_LIMIT = SlidingWindow(limit=5, window_sec=3600.0)


def reset_research_limits() -> None:
    RESEARCH_LIMIT.reset()


@dataclass(frozen=True)
class ResearchPlan:
    topic: str  # understandable without the conversation
    parts: list[tuple[str, str]]  # (sub-question, search query)
    tokens: int = 0

    @property
    def queries(self) -> list[str]:
        return [query for _question, query in self.parts]


def _parts(value: Any) -> list[tuple[str, str]]:
    found: dict[str, tuple[str, str]] = {}
    for item in value if isinstance(value, list) else []:
        if not isinstance(item, dict):
            continue
        question = item.get("question")
        query = next(iter(clean_queries([item.get("query")])), "")
        if query and isinstance(question, str) and question.strip():
            found.setdefault(query.casefold(), (" ".join(question.split())[:300], query))
    return list(found.values())[:MAX_PARTS]


async def plan_topic(topic: str, manuscript: Manuscript, history: list) -> ResearchPlan:
    """The sub-questions to search for; the topic itself when the model is no help."""
    user = render_user_prompt(
        "research_plan",
        history=format_conversation_history_block(history),
        title=manuscript.title or "(none)",
        abstract=manuscript.abstract[:800] or "(none)",
        topic=wrap_untrusted_user_text(topic, label="topic"),
    )
    data, tokens = await small_model_json(get_prompt("research_plan", "system"), user)
    standalone = data.get("topic")
    if not isinstance(standalone, str) or not standalone.strip():
        standalone = topic
    return ResearchPlan(
        topic=" ".join(standalone.split())[:MAX_TOPIC_CHARS],
        parts=_parts(data.get("parts")) or [(topic, query) for query in clean_queries([topic])],
        tokens=tokens,
    )


def _report_messages(asked: str, plan: ResearchPlan, works: list[dict[str, Any]]) -> list:
    user = render_user_prompt(
        "research_report",
        topic=wrap_untrusted_user_text(asked, label="topic"),
        standalone=plan.topic,
        parts="\n".join(f"- {question}" for question, _query in plan.parts),
        count=len(works),
        sources=numbered_sources(works),
    )
    return [SystemMessage(content=get_prompt("research_report", "system")), HumanMessage(content=user)]


async def research_topic(
    topic: str,
    *,
    latex: str,
    bib: str,
    library_only: bool,
    from_year: int | None,
    history: list,
    locale: UiLocale,
    provider: LLMProvider,
    model: str | None,
    temperature: float,
    limit_key: str,
    cancelled: Callable[[], bool] = lambda: False,
) -> AsyncIterator[AskEvent]:
    """Same events as ``answer_question``. ``AskResult.topic`` is set when the report is complete."""

    def text(key: str) -> str:
        return state_label(locale, key)

    records = parse_bib_records(bib)
    if library_only and not library_dois(records):
        yield AskResult(text("ask_empty_library"))
        return
    try:
        RESEARCH_LIMIT.check(limit_key)
    except RateLimitedError as exc:
        raise AskError(text("research_too_many")) from exc

    deadline = time.monotonic() + TIME_LIMIT_SEC

    def stopped() -> bool:
        return cancelled() or time.monotonic() > deadline

    written: Written | None = None
    try:
        yield AskStep("research-plan", text("research_plan"))
        plan = await until_stopped(plan_topic(topic, extract_manuscript(latex), history), stopped)
        questions = " · ".join(question for question, _query in plan.parts)
        yield AskStep("research-plan", text("research_plan"), done=True, detail=questions)

        yield AskStep("ask-search", text("ask_search"))
        if library_only:
            search = search_library(plan.topic, plan.queries, records, MAX_SOURCES)
        else:
            search = find_sources(plan.queries, from_year, limit=MAX_SOURCES, registry_budget_sec=REGISTRY_BUDGET_SEC)
        works = await until_stopped(search, stopped)
        yield AskStep("ask-search", text("ask_search"), done=True, detail=f"{len(works)} {text('ask_papers')}")
        if not works:
            yield AskResult(text("ask_no_sources_library" if library_only else "ask_no_sources"), tokens=plan.tokens)
            return

        yield AskStep("research-write", text("research_write"))
        messages = _report_messages(topic, plan, works)
        written = Written(len(works))
        async for piece in write_from_sources(chat_llm(provider, model, temperature), messages, written, stopped):
            yield piece
    except ResearchUnavailableError as exc:
        raise AskError(text("ask_search_busy" if exc.reason == "rate_limited" else "ask_search_down")) from exc
    except StoppedError as exc:
        if cancelled():
            return
        if written is None or not written.answer:
            raise AskError(text("research_out_of_time")) from exc
        yield AskText(written.show(f"\n\n{text('research_cut_short')}"))
        tokens = plan.tokens + written.tokens(messages)
        yield sourced_result(written, works, records, locale=locale, tokens=tokens)
        return

    yield AskStep("research-write", text("research_write"), done=True)
    tokens = plan.tokens + written.tokens(messages)
    result = sourced_result(written, works, records, locale=locale, tokens=tokens)
    yield replace(result, topic=plan.topic if any(source["cited"] for source in result.sources) else "")
