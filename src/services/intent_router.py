from __future__ import annotations

import asyncio
from typing import Literal

from src.config import LLMProvider, get_settings
from src.services.editor_llm import resolve_editor_aux_llm
from src.services.intent_rules import (
    IntentResult,
    fallback_intent,
    infer_followup_intent,
    is_casual_chat,
    rule_intent,
)
from src.services.llm_json import extract_llm_json
from src.services.prompts import (
    build_router_system_prompt,
    render_user_prompt,
)

Action = Literal["edit", "style", "structure", "logic", "citation", "template", "chat", "ask", "research"]
Scope = Literal["document", "selection"]

_VALID_ACTIONS: frozenset[str] = frozenset({"edit", "style", "structure", "logic", "citation", "template", "chat"})
_VALID_SCOPES: frozenset[str] = frozenset({"document", "selection"})

ROUTER_LLM_TIMEOUT_SEC = 20.0

# Backward-compatible alias for tests and internal callers
_fallback_intent = fallback_intent
_is_casual_chat = is_casual_chat


def parse_intent_payload(raw: str) -> IntentResult | None:
    data = extract_llm_json(raw, expect=dict)
    if data is None:
        return None

    action = str(data.get("action", "chat")).lower().strip()
    scope = str(data.get("scope", "document")).lower().strip()

    if action not in _VALID_ACTIONS:
        return None
    if scope not in _VALID_SCOPES:
        scope = "document"

    return IntentResult(action=action, scope=scope)  # type: ignore[arg-type]


async def classify_intent(
    query: str,
    *,
    has_latex: bool,
    has_selection: bool,
    explicit_task: str | None = None,
    provider: LLMProvider | None = None,
    model: str | None = None,
    conversation_history: list | None = None,
) -> IntentResult:
    from langchain_core.messages import HumanMessage, SystemMessage

    from src.services.chat_context import format_conversation_history_for_router
    from src.services.guardrails.prompt_injection import wrap_untrusted_user_text
    from src.services.llm import extract_llm_text, get_llm

    if explicit_task == "chat":
        return IntentResult(action="chat")

    if explicit_task and explicit_task != "chat":
        scope: Scope = "selection" if has_selection and explicit_task in ("style", "edit") else "document"
        return IntentResult(action=explicit_task, scope=scope)  # type: ignore[arg-type]

    followup = infer_followup_intent(
        query,
        conversation_history,
        has_selection=has_selection,
    )
    if followup:
        return followup

    known = rule_intent(query, has_latex, has_selection)
    if known:
        return known

    system = build_router_system_prompt()
    if get_settings().app_env == "test" or not system.strip():
        return fallback_intent(query, has_latex, has_selection)

    history_block = format_conversation_history_for_router(conversation_history or [])
    wrapped_query = wrap_untrusted_user_text(query.strip())
    context = render_user_prompt(
        "router",
        query=wrapped_query,
        has_latex=str(has_latex).lower(),
        has_selection=str(has_selection).lower(),
    )
    if not context:
        context = (
            f"User message:\n{wrapped_query}\n\n"
            f"Editor context:\n"
            f"- manuscript_open: {has_latex}\n"
            f"- text_selected: {has_selection}\n"
        )
    if history_block:
        context = history_block + context

    router_provider, router_model = resolve_editor_aux_llm()

    llm = get_llm(provider=router_provider, model=router_model, temperature=0)
    try:
        response = await asyncio.wait_for(
            llm.ainvoke(
                [
                    SystemMessage(content=system),
                    HumanMessage(content=context),
                ]
            ),
            timeout=ROUTER_LLM_TIMEOUT_SEC,
        )
    except Exception:
        return fallback_intent(query, has_latex, has_selection)

    parsed = parse_intent_payload(extract_llm_text(response))
    if parsed:
        if parsed.scope == "selection" and not has_selection:
            return IntentResult(action=parsed.action, scope="document")
        return parsed

    return fallback_intent(query, has_latex, has_selection)
