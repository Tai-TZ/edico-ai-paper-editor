from types import SimpleNamespace

import pytest
from langchain_core.messages import AIMessage

from src.services.chat_stream import _preview_edit_scope
from src.services.intent_router import _fallback_intent, classify_intent
from src.services.intent_rules import infer_followup_intent


def test_fallback_intent_vietnamese_edit():
    result = _fallback_intent("Chỉnh sửa THUAN HO HAI thành NGUYEN THANH TAI", True, False)
    assert result.action == "edit"
    assert result.scope == "document"


def test_fallback_intent_doi_tu_sang():
    result = _fallback_intent(
        "Đổi đề tài từ EfficientNetV2 sang V3 giúp tôi nhé",
        True,
        False,
    )
    assert result.action == "edit"
    assert result.scope == "selection"


def test_fallback_intent_title_edit():
    result = _fallback_intent(
        "Sửa tiêu đề bài báo thành model EfficietNetV3 nhé",
        True,
        False,
    )
    assert result.action == "edit"
    assert result.scope == "selection"


def test_fallback_style_beats_edit_for_abstract_polish():
    query = "Chỉnh sửa lại phần Abstract để cho văn phong học thuật hơn nữa nhé"
    result = _fallback_intent(query, True, False)
    assert result.action == "style"


def test_fallback_intent_shorten_introduction_section():
    result = _fallback_intent(
        "giúp tôi rút gọn phần introduction nhé, trông nó khá dài",
        True,
        False,
    )
    assert result.action == "edit"
    assert result.scope == "document"


def test_fallback_intent_help_me_shorten_english():
    result = _fallback_intent("help me shorten the introduction section", True, False)
    assert result.action == "edit"
    assert result.scope == "document"


def test_preview_edit_scope_for_title():
    latex = "\\title{Vietnamese herbariums Species Classification with EfficientNetV2}\n"
    _, detail = _preview_edit_scope(
        "Sửa tiêu đề bài báo thành model EfficientNetV3 nhé",
        latex,
    )
    assert "title" in detail.lower() or "Tiêu đề" in detail
    assert "Toàn bộ main.tex" not in detail


def test_rename_detection_stays_fast_on_crafted_messages():
    """A message of repeated "đổi từ " made the old `đổi\\s+.+\\s+từ\\s+.+\\s+sang` cubic (seconds per KB)."""
    import time

    from src.services.direct_edit import _RENAME_PATTERNS
    from src.services.edit_planner import infer_edit_plan_rules  # noqa: F401  (imports the planner regex)
    from src.services.intent_rules import _RENAME_EDIT_RE

    hostile = ["đổi từ " * 1500, "change" + " " * 10000 + "x", "đổi " + "a " * 5000]
    start = time.perf_counter()
    for text in hostile:
        _RENAME_EDIT_RE.search(text)
        for pattern in _RENAME_PATTERNS:
            pattern.search(text)
    assert time.perf_counter() - start < 1.0
    # Ordinary instructions still match.
    assert _RENAME_EDIT_RE.search("đổi tiêu đề từ A sang B")
    assert _RENAME_EDIT_RE.search("change the title to Something")


@pytest.mark.parametrize(
    "question",
    [
        "What does the title mean?",
        "What is an academic tone",
        "How long should a title be?",
        "Tell me about this template",
        "Template là gì?",
        "Why did you change the introduction?",
        "Explain this paragraph",
        "Giải thích vì sao bạn viết lại đoạn này",
    ],
)
def test_a_question_is_answered_and_edits_nothing(question):
    after_an_edit = [{"role": "user", "content": "/edit the introduction"}, {"role": "assistant", "content": "Done"}]

    assert infer_followup_intent(question, after_an_edit, has_selection=False) is None
    assert _fallback_intent(question, True, False).action == "chat"


@pytest.mark.parametrize(
    ("message", "action"),
    [
        ("Why not shorten the abstract?", "edit"),
        ("How can I make the abstract better?", "edit"),
        ("Làm sao sửa tiêu đề?", "edit"),
        ("What contradictions are in my paper?", "logic"),
        ("Tell me whether my citations are right", "citation"),
    ],
)
def test_a_question_that_asks_for_work_still_gets_it(message, action):
    assert _fallback_intent(message, True, False).action == action


@pytest.fixture
def router_model(monkeypatch):
    """A small model that always answers "edit"; the list holds what it was asked."""
    asked: list = []

    class Model:
        async def ainvoke(self, messages):
            asked.append(messages)
            return AIMessage(content='{"action": "edit", "scope": "document"}')

    monkeypatch.setattr("src.services.llm.get_llm", lambda **_: Model())
    monkeypatch.setattr("src.services.intent_router.resolve_editor_aux_llm", lambda: ("google", None))
    monkeypatch.setattr("src.services.intent_router.get_settings", lambda: SimpleNamespace(app_env="production"))
    return asked


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("message", "has_selection", "action"),
    [
        ("Explain this paragraph", True, "chat"),
        ("what is a loss function", False, "chat"),
        ("Make this clearer", True, "style"),
        ("Verify the citations", False, "citation"),
    ],
)
async def test_the_model_is_not_asked_what_the_words_already_say(router_model, message, has_selection, action):
    intent = await classify_intent(message, has_latex=True, has_selection=has_selection)

    assert intent.action == action
    assert router_model == []


@pytest.mark.asyncio
@pytest.mark.parametrize("has_selection", [False, True])
async def test_the_model_decides_where_the_words_do_not(router_model, has_selection):
    intent = await classify_intent("Add a better paragraph about limits", has_latex=True, has_selection=has_selection)

    assert intent.action == "edit"
    assert len(router_model) == 1
