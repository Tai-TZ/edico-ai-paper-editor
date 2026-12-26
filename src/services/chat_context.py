from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass, field

from src.services.guardrails.prompt_injection import wrap_untrusted_user_text
from src.services.intent_rules import is_casual_chat
from src.services.paper_passages import Passage, cut_passages, find_passages, outline
from src.services.prompts import render_user_prompt
from src.services.research.manuscript import manuscript_title
from src.services.source_numbers import without_source_numbers

_MANUSCRIPT_TASKS = frozenset({"edit", "style", "structure", "logic", "citation", "template"})

_MAX_SELECTION_CHARS = 4000
_MAX_PASSAGES_CHARS = 6000  # about 1500 tokens
_MAX_BESIDE_SELECTION_CHARS = 2000
_MAX_OUTLINE_CHARS = 600
_FOLLOW_UP_WORDS = 8  # a question shorter than this may lean on the one before it


def task_needs_manuscript(task: str) -> bool:
    return task in _MANUSCRIPT_TASKS


def format_conversation_history_for_router(history: list) -> str:
    """Compact recent turns for intent-router context."""
    return format_conversation_history_block(history, max_turns=6)


def format_conversation_history_block(history: list, *, max_turns: int = 4) -> str:
    lines: list[str] = []
    for turn in history[-max_turns:]:
        role = turn.role if hasattr(turn, "role") else turn.get("role")
        content = (turn.content if hasattr(turn, "content") else turn.get("content", "")).strip()
        if not content:
            continue
        label = "User" if role == "user" else "Assistant"
        lines.append(f"{label}: {content[:800]}")
    if not lines:
        return ""
    return "Recent conversation:\n" + "\n".join(lines) + "\n\n"


def prepend_conversation_history(user_content: str, history: list, *, max_turns: int = 4) -> str:
    block = format_conversation_history_block(history, max_turns=max_turns)
    return f"{block}{user_content}" if block else user_content


def build_chat_llm_messages(
    *,
    system: str,
    history: list,
    user_content: str,
) -> list:
    from langchain_core.messages import AIMessage, HumanMessage, SystemMessage

    messages: list = [SystemMessage(content=system)]
    for turn in history[-6:]:
        role = turn.role if hasattr(turn, "role") else turn.get("role")
        content = (turn.content if hasattr(turn, "content") else turn.get("content", "")).strip()
        if not content:
            continue
        if role == "user":
            messages.append(HumanMessage(content=content))
        elif role == "assistant":
            messages.append(AIMessage(content=without_source_numbers(content)))
    messages.append(HumanMessage(content=user_content))
    return messages


@dataclass(frozen=True)
class ChatPrompt:
    content: str
    passages: list[Passage] = field(default_factory=list)  # what [1], [2]... in the answer point at


def _earlier_question(question: str, history: list) -> str:
    if len(question.split()) >= _FOLLOW_UP_WORDS:
        return ""
    for turn in reversed(history):
        role = turn.role if hasattr(turn, "role") else turn.get("role")
        if role == "user":
            return (turn.content if hasattr(turn, "content") else turn.get("content", ""))[:500]
    return ""


def _paper_block(files: Mapping[str, str], shown: list[Passage]) -> str:
    """The title and headings of the paper, then the passages the answer may point at."""
    title, headings = manuscript_title("\n".join(files.values())), outline(files, max_chars=_MAX_OUTLINE_CHARS)
    about = "\n".join(f"{name}: {value}" for name, value in (("Title", title), ("Sections", headings)) if value)
    blocks = [wrap_untrusted_user_text(about, label="paper")] if about else []
    if shown:
        blocks.append(f"Passages of the paper, numbered 1 to {len(shown)}:")
    for number, passage in enumerate(shown, start=1):
        place = f"[{number}] {passage.section or passage.file}"
        blocks.append(f"{place}\n{wrap_untrusted_user_text(passage.text, label=f'passage_{number}')}")
    return "\n\n".join(blocks)


def build_chat_prompt(
    question: str, *, selection: str = "", files: Mapping[str, str] | None = None, history: list | None = None
) -> ChatPrompt:
    """What the chat model reads: the selected text, and the passages of the paper about the question.

    ``files`` holds the .tex files of the paper in reading order, the main one first. A greeting gets
    none of it.
    """
    selection = selection.strip()
    parts = [f"Selected text:\n{selection[:_MAX_SELECTION_CHARS]}"] if selection else []
    shown: list[Passage] = []
    if files and not is_casual_chat(question):
        every = cut_passages(files)
        room = _MAX_BESIDE_SELECTION_CHARS if selection else _MAX_PASSAGES_CHARS
        shown = find_passages(question, every, max_chars=room, earlier=_earlier_question(question, history or []))
        if not shown and not selection:
            # Nothing in the paper has these words: its abstract at least says what it is about.
            shown = [p for p in every if p.section == "Abstract"][:2] or every[:2]
        parts.append(_paper_block(files, shown))

    wrapped_question = wrap_untrusted_user_text(question)
    context = "\n\n".join(part for part in parts if part)
    rendered = render_user_prompt("chat", context_block=context, query=wrapped_question)
    if not rendered:
        rendered = f"{context}\n\nUser request:\n{wrapped_question}" if context else wrapped_question
    return ChatPrompt(rendered, shown)
