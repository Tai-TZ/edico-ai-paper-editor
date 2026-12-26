from __future__ import annotations

import asyncio
import re
from dataclasses import dataclass, replace
from typing import Literal

from src.config import get_settings
from src.services.chat_context import prepend_conversation_history
from src.services.editor_llm import resolve_editor_aux_llm
from src.services.latex_outline import ManuscriptOutline
from src.services.llm_json import extract_llm_json
from src.services.parser.latex import find_section_for_query
from src.services.prompts import build_system_prompt, render_user_prompt

TargetType = Literal["latex_command", "section", "selection", "substring", "document"]
Operation = Literal["replace_body", "replace_substring", "replace_snippet"]

PLANNER_TIMEOUT_SEC = 20.0

_TITLE_HINTS = re.compile(
    r"tiêu đề|title|đề\s*tài|tên\s*(?:đề\s*)?tài|paper\s*title|project\s*title",
    re.IGNORECASE,
)
_AUTHOR_HINTS = re.compile(
    r"tác\s*giả|author|đổi\s+tên\s+(?:tác\s*giả|người)|thay\s+author",
    re.IGNORECASE,
)
_DOCUMENT_HINTS = re.compile(
    r"toàn\s*b(?:ộ|ài)|cả\s*bài|khắp\s*bài|everywhere|main\.tex|"
    r"(?:whole|entire|full)\s*(?:file|document|manuscript|paper|text|article|thesis)",
    re.IGNORECASE,
)
_VAGUE_EDIT_RE = re.compile(
    r"^(?:/?edit\s*)?"
    r"(?:chỉnh\s*sửa|sửa|edit|chỉnh|revise|rewrite)\s*"
    r"(?:the\s+)?"
    r"(?:bản\s*thảo|manuscript|file|latex|main\.tex|draft|paper|document)?\s*"
    r"[-–—.:!…]*\s*$",
    re.IGNORECASE,
)

VAGUE_EDIT_GUIDANCE = (
    "Please specify what to edit — e.g. «edit Abstract», «change title», "
    "«rewrite Methods». Or select text in the editor and send /edit.\n\n"
    "Hãy nói rõ phần cần sửa — ví dụ: «sửa Abstract», «đổi tiêu đề», "
    "«viết lại Methods». Hoặc bôi đen đoạn trong editor rồi gửi /edit."
)
_MODEL_RE = re.compile(r"efficientnet\s*v?\s*(\d+)", re.IGNORECASE)


@dataclass(frozen=True)
class EditPlan:
    target_type: TargetType
    target_id: str = ""
    operation: Operation = "replace_snippet"
    find: str = ""
    replace: str = ""
    new_body: str = ""
    confidence: float = 1.0
    label: str = ""

    def scope_label(self) -> str:
        if self.label:
            return self.label
        if self.target_type == "latex_command":
            return (
                f"Tiêu đề · \\{self.target_id}{{...}}" if self.target_id == "title" else (f"\\{self.target_id}{{...}}")
            )
        if self.target_type == "section" and self.target_id:
            return f"Phần {self.target_id}"
        if self.target_type == "selection":
            return "Đoạn đã chọn"
        if self.target_type == "document":
            return "Toàn bộ main.tex"
        return "Phạm vi chỉnh sửa"


def _normalize_model(text: str) -> str:
    return re.sub(
        r"efficientnet\s*v?\s*(\d+)",
        lambda m: f"EfficientNetV{m.group(1)}",
        text,
        flags=re.IGNORECASE,
    )


def _model_in_query(query: str) -> str | None:
    match = _MODEL_RE.search(query)
    if not match:
        return None
    return _normalize_model(match.group(0))


def parse_edit_plan_payload(raw: str) -> EditPlan | None:
    data = extract_llm_json(raw, expect=dict)
    if data is None:
        return None

    target_type = str(data.get("target_type", "")).strip().lower()
    if target_type not in {"latex_command", "section", "selection", "substring", "document"}:
        return None

    operation = str(data.get("operation", "replace_snippet")).strip().lower()
    if operation not in {"replace_body", "replace_substring", "replace_snippet"}:
        operation = "replace_snippet"

    confidence = data.get("confidence", 1.0)
    try:
        confidence_f = float(confidence)
    except (TypeError, ValueError):
        confidence_f = 0.5

    return EditPlan(
        target_type=target_type,  # type: ignore[arg-type]
        target_id=str(data.get("target_id", "")).strip(),
        operation=operation,  # type: ignore[arg-type]
        find=str(data.get("find", "")).strip(),
        replace=str(data.get("replace", "")).strip(),
        new_body=str(data.get("new_body", "")).strip(),
        confidence=confidence_f,
        label=str(data.get("label", "")).strip(),
    )


def infer_edit_plan_rules(
    query: str,
    outline: ManuscriptOutline,
    *,
    has_selection: bool,
) -> EditPlan | None:
    if has_selection:
        return EditPlan(
            target_type="selection",
            operation="replace_snippet",
            confidence=1.0,
            label="Đoạn đã chọn",
        )

    if _DOCUMENT_HINTS.search(query):
        return EditPlan(
            target_type="document",
            operation="replace_snippet",
            confidence=0.9,
            label="Toàn bộ main.tex",
        )

    # Title / đề tài — highest priority; never fall through to document.
    if _TITLE_HINTS.search(query):
        title_cmd = outline.get_command("title")
        new_model = _model_in_query(query)
        if title_cmd and new_model:
            old_model_match = _MODEL_RE.search(title_cmd.preview) or _MODEL_RE.search(title_cmd.full_text)
            if old_model_match:
                return EditPlan(
                    target_type="latex_command",
                    target_id="title",
                    operation="replace_substring",
                    find=_normalize_model(old_model_match.group(0)),
                    replace=new_model,
                    confidence=0.99,
                    label="Tiêu đề · \\title{...}",
                )
        if title_cmd:
            return EditPlan(
                target_type="latex_command",
                target_id="title",
                operation="replace_snippet",
                confidence=0.95,
                label="Tiêu đề · \\title{...}",
            )
        # Outline missed \\title — still target title command in source.
        return EditPlan(
            target_type="latex_command",
            target_id="title",
            operation="replace_snippet",
            confidence=0.9,
            label="Tiêu đề · \\title{...}",
        )

    author_cmd = outline.get_command("author")
    if author_cmd and _AUTHOR_HINTS.search(query):
        return EditPlan(
            target_type="latex_command",
            target_id="author",
            operation="replace_snippet",
            confidence=0.85,
            label="Tác giả · \\author{...}",
        )

    # rename patterns: đổi X thành Y / từ X sang Y
    rename = re.search(
        r"(?:đổi|thay|sửa|chỉnh|replace|change)\s{1,10}([^\n]{1,300}?)\s{1,10}"
        r"(?:thành|sang|bằng|with|to)\s{1,10}([^\n]{1,2000})",
        query,
        re.IGNORECASE,
    )
    if rename:
        old_text = rename.group(1).strip()
        new_text = rename.group(2).strip()
        if old_text and new_text and len(old_text) < 80:
            return EditPlan(
                target_type="substring",
                operation="replace_substring",
                find=old_text,
                replace=new_text,
                confidence=0.8,
                label=f"Thay '{old_text[:40]}'",
            )

    section_dicts = [{"name": sec.name, "content": sec.preview, "kind": sec.kind} for sec in outline.sections]
    matched = find_section_for_query(query, section_dicts)
    if matched:
        return EditPlan(
            target_type="section",
            target_id=str(matched.get("name", "")),
            operation="replace_snippet",
            confidence=0.8,
            label=f"Phần {matched.get('name', '')}",
        )

    return None


def is_vague_edit_query(query: str) -> bool:
    """True when the user did not specify what to edit (unsafe to guess scope)."""
    q = (query or "").strip()
    if not q:
        return True
    if re.match(r"^/edit\s*$", q, re.IGNORECASE):
        return True
    return bool(_VAGUE_EDIT_RE.match(q))


async def plan_edit(
    query: str,
    outline: ManuscriptOutline,
    *,
    has_selection: bool,
    conversation_history: list | None = None,
) -> EditPlan | None:
    """Where the request wants its change; None when neither its words nor the model can say."""
    from langchain_core.messages import HumanMessage, SystemMessage

    from src.services.llm import extract_llm_text, get_llm

    ruled = infer_edit_plan_rules(query, outline, has_selection=has_selection)
    if ruled:
        return ruled

    system = build_system_prompt("edit_planner")
    if get_settings().app_env == "test" or not system.strip():
        return None

    context = render_user_prompt(
        "edit_planner",
        query=query.strip(),
        has_selection=str(has_selection).lower(),
        outline=outline.to_planner_json(),
    )
    if not context:
        context = (
            f"User request:\n{query.strip()}\n\n"
            f"text_selected: {has_selection}\n\n"
            f"Manuscript outline:\n{outline.to_planner_json()}"
        )
    context = prepend_conversation_history(context, conversation_history or [])
    messages = [SystemMessage(content=system), HumanMessage(content=context)]

    provider, model = resolve_editor_aux_llm()
    llm = get_llm(provider=provider, model=model, temperature=0)
    try:
        response = await asyncio.wait_for(llm.ainvoke(messages), timeout=PLANNER_TIMEOUT_SEC)
    except Exception:
        await asyncio.sleep(2.0)
        try:
            response = await asyncio.wait_for(llm.ainvoke(messages), timeout=PLANNER_TIMEOUT_SEC)
        except Exception:
            return None

    plan = parse_edit_plan_payload(extract_llm_text(response))
    # The rules above already took every request for the whole file: here "document" is a guess.
    if plan is None or plan.confidence < 0.5 or plan.target_type == "document":
        return None
    return plan if plan.label else replace(plan, label=plan.scope_label())
