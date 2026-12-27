"""Rule-based intent classification — no LLM / langchain imports."""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Literal

Action = Literal["edit", "style", "structure", "logic", "citation", "template", "chat", "ask", "research"]
Scope = Literal["document", "selection"]

_STYLE_RE = re.compile(
    r"văn\s*phong|viết\s*lại|polish|tone|học\s*thuật|academic|paraphrase|chỉnh\s*lý|làm\s*mượt|rewrite",
    re.IGNORECASE,
)
# Bounded gaps: "\s+.+\s+" let the regex engine try every split of a long message (cubic for
# "đổi … từ … sang"), which froze the worker on a crafted chat message. A rename instruction fits
# in one line of a few hundred characters.
_RENAME_EDIT_RE = re.compile(
    r"đổi\s[^\n]{1,300}?\s(?:thành|sang)|thay\s[^\n]{1,300}?\sbằng|"
    r"(?:sửa|chỉnh)\s[^\n]{1,300}?\sthành|"
    r"replace\s[^\n]{1,300}?\swith|change\s[^\n]{1,300}?\sto",
    re.IGNORECASE,
)
_TITLE_EDIT_RE = re.compile(
    r"tiêu\s*đề|title|đề\s*tài|tên\s*(?:đề\s*)?tài|paper\s*title|project\s*title",
    re.IGNORECASE,
)
_STRUCTURE_RE = re.compile(
    r"cấu\s*trúc|structure|outline|dàn\s*bài|dan\s*bai|imrad|khung\s*bài|review\s*structure",
    re.IGNORECASE,
)
_LOGIC_RE = re.compile(
    r"kiểm\s*tra\s*logic|logic\s*check|consistency|mâu\s*thuẫn|contradiction|"
    r"logic\s*audit|nhất\s*quán|weak\s*claim|lỗ\s*hổng\s*lập\s*luận",
    re.IGNORECASE,
)
_CITATION_RE = re.compile(
    r"trích\s*dẫn|citation|bibliography|reference|verify\s*cite|kiểm\s*tra\s*trích",
    re.IGNORECASE,
)
_TEMPLATE_RE = re.compile(
    r"template|khung\s*bài|imrad\s*skeleton|"
    r"thêm\s+(?:các\s+)?section|bổ\s*sung\s+section|"
    r"section\s+imrad\s+còn\s+thiếu|imrad\s+còn\s+thiếu",
    re.IGNORECASE,
)
_GREETING_CHAT_RE = re.compile(
    r"^(?:h+u+l+o+|"
    r"hello(?:\s+(?:there|everyone|bao))?|"
    r"hi(?:\s+(?:there|everyone|bao))?|"
    r"hey|"
    r"chào(?:\s+(?:bạn|ban|nhé|nhe|anh|chị|chi|em|"
    r"mọi\s+người|moi\s+nguoi))?|"
    r"chao|xin\s*chào|yo|"
    r"hú|hu|hì|helo|good\s*(?:morning|afternoon|evening)|"
    r"thanks?|thank\s*you|cảm\s*ơn|cam\s*on|"
    r"ok(?:ay)?|oke|ừ|uh|ah|"
    r"test|thử|thu)\s*[!?.…]*$",
    re.IGNORECASE,
)
_ACKNOWLEDGMENT_CHAT_RE = re.compile(
    r"^(?:rất\s+tốt|rat\s+tot|good(?:\s+(?:job|work))?|nice|great|perfect|"
    r"tuyệt|tuyet|ổn|on|được|duoc)\s*[!?.…]*$",
    re.IGNORECASE,
)
_EDIT_FOLLOWUP_SIGNAL_RE = re.compile(
    r"chỉnh|sửa|\bedit\b|viết\s+lại|rewrite|thử\s+lại|try\s+again|continue|tiếp",
    re.IGNORECASE,
)
_CONVERSATIONAL_CHAT_RE = re.compile(
    r"bạn\s+là\s+ai|who\s+are\s+you|what\s+can\s+you\s+do|"
    r"giúp\s+tôi\s+gì|"
    r"^(?:help\s+me|what\s+can\s+you\s+help(?:\s+me)?\s+with)\s*\?*$|"
    r"bạn\s+biết\s+gì",
    re.IGNORECASE,
)
_IMPROVE_RE = re.compile(
    r"hay\s+hơn|tốt\s+hơn|ngắn\s+hơn|dài\s+hơn|cải\s+thiện|"
    r"improve|better|polish|làm\s+mượt|clearer",
    re.IGNORECASE,
)
_MANUSCRIPT_SECTION_RE = re.compile(
    r"abstract|tóm\s*tắt|introduction|giới\s*thiệu|method|phương\s*pháp|"
    r"result|kết\s*quả|discussion|thảo\s*luận|conclusion|kết\s*luận|"
    r"section|phần|đoạn",
    re.IGNORECASE,
)
_FOLLOWUP_SHORT_RE = re.compile(
    r"^(?:ngắn\s+hơn|dài\s+hơn|lại|thử\s+lại|tiếp|nữa|ok|được|"
    r"sửa\s+tiếp|chỉnh\s+tiếp|hay\s+hơn|tốt\s+hơn|mượt\s+hơn|"
    r"shorter|longer|again|retry|continue)\b",
    re.IGNORECASE,
)
_SHORTEN_RE = re.compile(
    r"rút\s*gọn|shorten|condense|trim\s+down|cut\s+down|"
    r"cắt\s*bớt|làm\s*ngắn|giảm\s*độ\s*dài|make\s+(?:it\s+)?shorter",
    re.IGNORECASE,
)
_EXPAND_RE = re.compile(
    r"mở\s*rộng|expand|lengthen|làm\s*dài|extend|make\s+(?:it\s+)?longer",
    re.IGNORECASE,
)
_EDIT_VERB_RE = re.compile(
    r"\bsửa\b|\bchỉnh\b|\bedit\b|\bfix\b|\bupdate\b|\bchange\b|"
    r"viết\s+lại|rewrite|rephrase|đổi|thay",
    re.IGNORECASE,
)
_HELP_ME_EDIT_RE = re.compile(
    r"giúp\s+tôi\s+(?:rút|sửa|chỉnh|viết|đổi|thay|bổ|thêm|xóa|bỏ|làm)|"
    r"help\s+me\s+(?:shorten|edit|fix|rewrite|update|change|trim|condense|expand)",
    re.IGNORECASE,
)
# "Why did you change the title?" wants a reason, whatever else it mentions; "why not change it?" does not.
_ASKS_WHY_RE = re.compile(
    r"^(?:why(?!\s+(?:not|don'?t)\b)|explain|giải\s+thích|(?:tại|vì)\s+sao(?!\s+không\b))\b",
    re.IGNORECASE,
)
_ASKS_WHAT_RE = re.compile(
    r"^(?:what|how|who|when|where|tell\s+me|thế\s+nào\s+là)\b|\blà\s+gì\s*[?.!]*$",
    re.IGNORECASE,
)
_NEW_TEXT_RE = re.compile(
    r"\b(?:add|insert|write|include|more\s+detail)\b|thêm|chèn|viết|bổ\s*sung|(?:chi\s+tiết|rõ)\s+hơn",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class IntentResult:
    action: Action = "chat"
    scope: Scope = "document"


def is_casual_chat(query: str) -> bool:
    q = query.strip()
    if not q:
        return True
    if _GREETING_CHAT_RE.match(q):
        return True
    if _ACKNOWLEDGMENT_CHAT_RE.match(q):
        return True
    return _CONVERSATIONAL_CHAT_RE.search(q) is not None


def is_plain_question(query: str) -> bool:
    """A question to answer in the chat, not a change to make or a check to run.

    Words such as "title", "academic" or "template" only name what it is about.
    """
    q = query.strip()
    if _ASKS_WHY_RE.search(q):
        return True
    return bool(_ASKS_WHAT_RE.search(q)) and not any(
        asked.search(q)
        for asked in (
            _EDIT_VERB_RE,
            _RENAME_EDIT_RE,
            _IMPROVE_RE,
            _SHORTEN_RE,
            _EXPAND_RE,
            _NEW_TEXT_RE,
            _CITATION_RE,
            _LOGIC_RE,
        )
    )


def _has_edit_followup_signal(query: str) -> bool:
    q = query.strip()
    if not q:
        return False
    if _FOLLOWUP_SHORT_RE.match(q):
        return True
    if _IMPROVE_RE.search(q):
        return True
    return _EDIT_FOLLOWUP_SIGNAL_RE.search(q) is not None


def _turn_content(turn: object) -> str:
    if hasattr(turn, "content"):
        return str(turn.content or "").strip()
    if isinstance(turn, dict):
        return str(turn.get("content", "")).strip()
    return ""


def _turn_role(turn: object) -> str:
    if hasattr(turn, "role"):
        return str(turn.role or "")
    if isinstance(turn, dict):
        return str(turn.get("role", ""))
    return ""


def _last_user_turn_was_edit(history: list | None) -> bool:
    if not history:
        return False
    for turn in reversed(history[-8:]):
        if _turn_role(turn) != "user":
            continue
        lower = _turn_content(turn).lower()
        return bool(
            "/edit" in lower
            or re.search(r"chỉnh\s*sửa|sửa\s+phần|\bedit\b", lower)
            or _IMPROVE_RE.search(lower)
            or _SHORTEN_RE.search(lower)
            or _HELP_ME_EDIT_RE.search(lower)
        )
    return False


def looks_like_manuscript_edit_request(query: str) -> bool:
    """Natural-language edit requests without slash commands (e.g. shorten a section)."""
    q = query.strip()
    if not q:
        return False
    if _SHORTEN_RE.search(q) or _EXPAND_RE.search(q):
        return True
    if _HELP_ME_EDIT_RE.search(q):
        return True
    if _MANUSCRIPT_SECTION_RE.search(q) and _EDIT_VERB_RE.search(q):
        return True
    return False


def looks_like_edit_followup(query: str, history: list | None) -> bool:
    if is_casual_chat(query) or is_plain_question(query):
        return False
    if not history:
        return False
    q = query.strip()
    if not q:
        return False
    if _FOLLOWUP_SHORT_RE.match(q):
        return True
    if _last_user_turn_was_edit(history) and (
        _IMPROVE_RE.search(q)
        or _MANUSCRIPT_SECTION_RE.search(q)
        or _FOLLOWUP_SHORT_RE.match(q)
        or _EDIT_FOLLOWUP_SIGNAL_RE.search(q)
    ):
        return True
    last_assistant = ""
    for turn in history[-6:]:
        if _turn_role(turn) == "assistant":
            last_assistant = _turn_content(turn)
    if not last_assistant:
        return False
    lower = last_assistant.lower()
    if any(
        hint in lower
        for hint in (
            "accept/reject",
            "xem diff",
            "review the diff",
            "review it, then accept",
            "đã cập nhật",
            "đã đề xuất",
            "gợi ý",
            "proposed",
            "biên tập",
            "chỉnh sửa",
        )
    ):
        return _has_edit_followup_signal(q)
    return False


def infer_followup_intent(
    query: str,
    history: list | None,
    *,
    has_selection: bool,
) -> IntentResult | None:
    if is_casual_chat(query):
        return None
    if not looks_like_edit_followup(query, history):
        return None
    q = query.strip().lower()
    scope: Scope = "selection" if has_selection else "document"
    if _STYLE_RE.search(q) or re.search(
        r"ngắn\s+hơn|dài\s+hơn|mượt|hay\s+hơn|polish|viết\s+lại",
        q,
        re.IGNORECASE,
    ):
        return IntentResult(action="style", scope=scope)
    return IntentResult(action="edit", scope=scope)


def rule_intent(query: str, has_latex: bool, has_selection: bool) -> IntentResult | None:
    """What the words of a message settle on their own; None when it takes a model to tell."""
    q = query.strip().lower()
    if not has_latex or is_plain_question(query):
        return IntentResult(action="chat")

    if looks_like_manuscript_edit_request(query):
        return IntentResult(
            action="style" if _STYLE_RE.search(q) else "edit",
            scope="selection" if has_selection else "document",
        )

    if is_casual_chat(query):
        return IntentResult(action="chat")

    if _STYLE_RE.search(q):
        return IntentResult(action="style", scope="selection" if has_selection else "document")

    if _TITLE_EDIT_RE.search(q):
        return IntentResult(action="edit", scope="selection")

    if _RENAME_EDIT_RE.search(q):
        return IntentResult(action="edit", scope="selection" if has_selection else "document")

    if re.search(r"chỉnh\s*sửa", q, re.IGNORECASE):
        return IntentResult(action="edit", scope="selection" if has_selection else "document")

    if _CITATION_RE.search(q):
        return IntentResult(action="citation")

    if _TEMPLATE_RE.search(q):
        return IntentResult(action="template")

    if _LOGIC_RE.search(q):
        return IntentResult(action="logic")

    if _STRUCTURE_RE.search(q):
        return IntentResult(action="structure")

    if q.endswith("?"):
        if re.search(
            r"sửa|chỉnh|viết\s*lại|đổi|thay|rewrite|polish|edit|fix",
            q,
            re.IGNORECASE,
        ):
            return IntentResult(
                action="style" if _STYLE_RE.search(q) else "edit",
                scope="selection" if has_selection else "document",
            )
        if _IMPROVE_RE.search(q) and _MANUSCRIPT_SECTION_RE.search(q):
            return IntentResult(
                action="style" if _STYLE_RE.search(q) else "edit",
                scope="selection" if has_selection else "document",
            )
        return IntentResult(action="chat")

    if has_selection and _IMPROVE_RE.search(q) and not _NEW_TEXT_RE.search(q):
        return IntentResult(action="style", scope="selection")

    return None


def fallback_intent(query: str, has_latex: bool, has_selection: bool) -> IntentResult:
    """The rules, and a guess where they say nothing."""
    known = rule_intent(query, has_latex, has_selection)
    if known:
        return known
    if has_selection:
        return IntentResult(action="style", scope="selection")
    return IntentResult(action="chat")
