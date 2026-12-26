from __future__ import annotations

import asyncio
import json
import re

import pytest

from src.models.schemas import ChatRequest
from src.services.agent_timeouts import AGENT_TASK_TIMEOUT_SEC
from src.services.chat_stream import (
    AgentTaskTimeoutError,
    _agent_timeout_message,
    _localize_agent_response,
    _merge_agent_into_done,
    _monitor_long_task,
    _scope_detail,
    stream_chat,
)
from src.services.chat_texts import CONTENT_RESYNC_CODE
from src.services.intent_rules import IntentResult
from src.services.quota_policy import QuotaExceededError
from src.services.stream_i18n import _STATE, _TASK_LABELS


@pytest.fixture(autouse=True)
def _llm_key_configured(monkeypatch):
    """Every LLM node is mocked here; give get_llm() a key so results don't depend on the local .env."""
    monkeypatch.setattr("src.services.llm.get_provider_api_keys", lambda _provider: ["test-key"])


def _parse_sse(chunks: list[str]) -> list[tuple[str, dict]]:
    events: list[tuple[str, dict]] = []
    for chunk in chunks:
        if chunk.startswith(":"):
            continue
        for block in chunk.split("\n\n"):
            block = block.strip()
            if not block:
                continue
            event_type: str | None = None
            data: dict | None = None
            for line in block.split("\n"):
                if line.startswith("event: "):
                    event_type = line[7:].strip()
                elif line.startswith("data: "):
                    data = json.loads(line[6:])
            if event_type and data is not None:
                events.append((event_type, data))
    return events


async def _collect_stream(request: ChatRequest) -> list[tuple[str, dict]]:
    chunks: list[str] = []
    async for chunk in stream_chat(request):
        chunks.append(chunk)
    return _parse_sse(chunks)


def test_merge_agent_includes_revision_id():
    done: dict = {"revision_id": "", "suggestion": ""}
    _merge_agent_into_done(
        done,
        {
            "suggestion": "polished text",
            "original_text": "raw text",
            "apply_mode": "selection",
            "metadata": {"revision_id": "rev-abc-123"},
        },
    )
    assert done["revision_id"] == "rev-abc-123"
    assert done["apply_mode"] == "selection"
    assert done["suggestion"] == "polished text"


def test_localize_agent_response_maps_edit_errors():
    assert "LaTeX" in _localize_agent_response("No LaTeX source available to edit.")
    assert _localize_agent_response("Custom message") == "Custom message"
    assert _localize_agent_response("No edit instruction provided.", "en") == "No edit instruction provided."


def test_scope_detail_for_metadata_title():
    section, detail = _scope_detail(
        {
            "section": "title",
            "original_text": "My Paper",
            "apply_mode": "document",
        }
    )
    assert section == "title"
    assert "\\title" in detail


@pytest.mark.asyncio
async def test_stream_structure_emits_done(monkeypatch):
    async def _mock_classify_intent(*_args, **_kwargs):
        return IntentResult(action="structure")

    async def _mock_structure_node(_state):
        return {
            "structure_suggestions": [{"section": "Methods", "severity": "warning", "message": "Thiếu Methods"}],
            "response": "Gợi ý cấu trúc:\n- [WARNING] Methods: Thiếu Methods",
        }

    monkeypatch.setattr("src.services.chat_stream.classify_intent", _mock_classify_intent)
    monkeypatch.setattr("src.services.chat_stream.structure_node", _mock_structure_node)
    monkeypatch.setattr(
        "src.services.chat_stream.enforce_llm_quota_for_paper",
        lambda *_args, **_kwargs: None,
    )

    latex = r"""
\begin{abstract}Sum\end{abstract}
\section{Introduction}Long enough introduction content here for the parser.
"""
    request = ChatRequest(
        message="/structure",
        session_id="test-session",
        latex_content=latex,
        task="structure",
    )
    events = await _collect_stream(request)
    event_types = [name for name, _ in events]
    assert "done" in event_types
    done = next(data for name, data in events if name == "done")
    assert done["task"] == "structure"
    assert any(s.get("section") == "Methods" for s in done.get("structure_suggestions", []))


def test_progress_labels_exist_in_both_languages():
    assert _STATE["en"].keys() == _STATE["vi"].keys()
    assert _TASK_LABELS["en"].keys() == _TASK_LABELS["vi"].keys()


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("task", "node", "result"),
    [
        ("structure", "structure_node", {"structure_suggestions": [], "response": "Outline looks fine."}),
        ("citation", "citation_node", {"citation_results": [{"status": "verified"}], "response": "Checked."}),
        ("edit", "edit_node", {"error": "Could not resolve edit scope."}),
        ("edit", "edit_node", {}),
        ("style", "style_node", {"suggestion": "Better text", "original_text": "Text"}),
    ],
)
async def test_english_progress_has_no_vietnamese(monkeypatch, task, node, result):
    async def _node(_state, **_kwargs):
        return result

    async def _slow_monitor(coro, on_tick, **_kwargs):
        state_evt, act_evt = on_tick(2.0)
        yield state_evt
        yield act_evt
        yield await coro

    monkeypatch.setattr(f"src.services.chat_stream.{node}", _node)
    monkeypatch.setattr("src.services.chat_stream._monitor_long_task", _slow_monitor)
    monkeypatch.setattr("src.services.chat_stream.enforce_llm_quota_for_paper", lambda *_a, **_k: None)

    request = ChatRequest(
        message=f"/{task} shorten the introduction",
        task=task,
        latex_content="\\begin{document}\\section{Introduction}Some text \\cite{a}.\\end{document}",
        locale="en",
    )
    events = await _collect_stream(request)
    names = [name for name, _ in events]
    assert "error" not in names
    assert names[-1] == "done"
    for name, data in events:
        text = json.dumps(data, ensure_ascii=False)
        assert not re.search(r"[À-ỹ]", text.replace("·", "")), (name, text)


@pytest.mark.asyncio
async def test_stream_missing_provider_key_emits_friendly_error(monkeypatch):
    """Regression: a nested import used to shadow friendly_llm_error, so this path raised UnboundLocalError."""

    async def _mock_classify_intent(*_args, **_kwargs):
        return IntentResult(action="structure")

    def _no_key(*_args, **_kwargs):
        raise ValueError("No API key configured for provider 'zai'.")

    monkeypatch.setattr("src.services.chat_stream.classify_intent", _mock_classify_intent)
    monkeypatch.setattr("src.services.chat_stream.get_llm", _no_key)
    monkeypatch.setattr("src.services.chat_stream.enforce_llm_quota_for_paper", lambda *_args, **_kwargs: None)

    request = ChatRequest(
        message="/structure", session_id="no-key", latex_content=r"\section{Intro}Text.", task="structure"
    )
    events = await _collect_stream(request)
    error = next((data for name, data in events if name == "error"), None)
    assert error is not None
    assert error["message"]


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("locale", "told"),
    [(None, "Đã dùng hết lượt AI hôm nay."), ("vi", "Đã dùng hết lượt AI hôm nay."), ("en", "No AI left today.")],
)
async def test_stream_quota_error_emits_error(monkeypatch, locale, told):
    def _raise_quota(*_args, **_kwargs):
        raise QuotaExceededError("Đã dùng hết lượt AI hôm nay.", "No AI left today.")

    monkeypatch.setattr("src.services.chat_stream.enforce_llm_quota_for_paper", _raise_quota)

    request = ChatRequest(message="hello", session_id="quota-test", locale=locale)
    events = await _collect_stream(request)
    error = next((data for name, data in events if name == "error"), None)
    assert error is not None
    assert error["message"] == told


@pytest.mark.asyncio
async def test_stream_scope_guard_blocks_before_manuscript_parse(monkeypatch):
    classify_called = False

    async def _mock_classify(*_args, **_kwargs):
        nonlocal classify_called
        classify_called = True
        return IntentResult(action="edit")

    monkeypatch.setattr("src.services.chat_stream.classify_intent", _mock_classify)
    monkeypatch.setattr(
        "src.services.chat_stream.enforce_llm_quota_for_paper",
        lambda *_args, **_kwargs: None,
    )

    latex = r"\begin{document}body\end{document}"
    request = ChatRequest(
        message="code python function sort",
        session_id="guard-early-test",
        latex_content=latex,
    )
    events = await _collect_stream(request)
    assert not classify_called
    parse_states = [data for name, data in events if name == "state" and data.get("step_id") == "parse"]
    assert parse_states == []
    done = next(data for name, data in events if name == "done")
    assert done["task"] == "chat"
    assert "EDICO" in done["response"]


@pytest.mark.asyncio
async def test_stream_edit_vague_query_returns_guidance(monkeypatch):
    async def _mock_classify_intent(*_args, **_kwargs):
        return IntentResult(action="edit")

    async def _mock_edit_node(_state):
        return {
            "edits": [],
            "response": (
                "Hãy nói rõ phần cần sửa — ví dụ: «sửa Abstract», «đổi tiêu đề», "
                "«viết lại phần Methods». Hoặc bôi đen đoạn trong editor rồi gửi /edit."
            ),
        }

    monkeypatch.setattr("src.services.chat_stream.classify_intent", _mock_classify_intent)
    monkeypatch.setattr("src.services.chat_stream.edit_node", _mock_edit_node)
    monkeypatch.setattr(
        "src.services.chat_stream.enforce_llm_quota_for_paper",
        lambda *_args, **_kwargs: None,
    )

    request = ChatRequest(message="/edit", task="edit", latex_content="\\begin{document}x\\end{document}")
    events = await _collect_stream(request)
    done = next(data for name, data in events if name == "done")
    assert "nói rõ" in done["response"].lower()
    assert not done.get("edits")


@pytest.mark.asyncio
async def test_stream_edit_no_latex_returns_vietnamese(monkeypatch):
    async def _mock_classify_intent(*_args, **_kwargs):
        return IntentResult(action="edit")

    async def _mock_edit_node(_state):
        return {"error": "No LaTeX source available to edit."}

    monkeypatch.setattr("src.services.chat_stream.classify_intent", _mock_classify_intent)
    monkeypatch.setattr("src.services.chat_stream.edit_node", _mock_edit_node)
    monkeypatch.setattr("src.services.chat_stream.prepare_edit_target", lambda state, _msg: state)
    monkeypatch.setattr(
        "src.services.chat_stream.enforce_llm_quota_for_paper",
        lambda *_args, **_kwargs: None,
    )

    request = ChatRequest(message="/edit sửa abstract", task="edit", latex_content="")
    events = await _collect_stream(request)
    done = next(data for name, data in events if name == "done")
    assert "LaTeX" in done["response"]


@pytest.mark.asyncio
async def test_agent_timeout_message_mentions_task():
    vi = _agent_timeout_message("edit", AGENT_TASK_TIMEOUT_SEC, "vi")
    en = _agent_timeout_message("edit", AGENT_TASK_TIMEOUT_SEC, "en")
    assert "chỉnh sửa" in vi.lower() and "timed out" not in vi
    assert "timed out" in en and "quá thời gian" not in en
    assert "120" in vi and "120" in en


@pytest.mark.asyncio
async def test_monitor_long_task_raises_on_timeout():
    async def _slow():
        await asyncio.sleep(5)
        return {"ok": True}

    with pytest.raises(AgentTaskTimeoutError):
        async for _event in _monitor_long_task(
            _slow(),
            lambda _e: ("", ""),
            interval=0.05,
            timeout_sec=0.15,
            timeout_task="edit",
        ):
            pass


@pytest.mark.asyncio
async def test_stream_edit_timeout_emits_error(monkeypatch):
    async def _mock_classify_intent(*_args, **_kwargs):
        return IntentResult(action="edit")

    async def _slow_edit(_state):
        await asyncio.sleep(10)
        return {}

    monkeypatch.setattr("src.services.chat_stream.classify_intent", _mock_classify_intent)
    monkeypatch.setattr("src.services.chat_stream.edit_node", _slow_edit)
    monkeypatch.setattr("src.services.chat_stream.prepare_edit_target", lambda state, _msg: state)
    monkeypatch.setattr(
        "src.services.chat_stream.enforce_llm_quota_for_paper",
        lambda *_args, **_kwargs: None,
    )
    monkeypatch.setattr(
        "src.services.chat_stream.compute_agent_task_timeout_sec",
        lambda *_a, **_k: 0.2,
    )

    request = ChatRequest(
        message="/edit sửa abstract",
        task="edit",
        latex_content="\\begin{document}\\section{A}Text\\end{document}",
    )
    events = await _collect_stream(request)
    error = next((data for name, data in events if name == "error"), None)
    assert error is not None
    assert "chỉnh sửa" in error["message"].lower()
    assert "quá thời gian" in error["message"].lower()


@pytest.mark.asyncio
async def test_stream_logic_audit_timeout_emits_error(monkeypatch):
    async def _slow_logic_audit(**_kwargs):
        await asyncio.sleep(10)
        return {"response": "done", "logic_audit_report": {"sections": []}}

    monkeypatch.setattr(
        "src.services.logic_audit.runner.run_logic_audit",
        _slow_logic_audit,
    )
    monkeypatch.setattr(
        "src.services.chat_stream.enforce_llm_quota_for_paper",
        lambda *_args, **_kwargs: None,
    )
    monkeypatch.setattr(
        "src.services.logic_audit.config.compute_logic_audit_timeout_sec",
        lambda *_args, **_kwargs: 0.2,
    )

    request = ChatRequest(
        message="/logic",
        task="logic",
        latex_content="\\begin{document}\\section{A}Text\\end{document}",
        logic_audit_mode="quick",
        locale="en",
    )
    events = await _collect_stream(request)
    error = next((data for name, data in events if name == "error"), None)
    assert error is not None
    assert "logic" in error["message"].lower()
    assert "timed out" in error["message"].lower()


@pytest.mark.asyncio
async def test_stream_logic_audit_rejects_concurrent_session(monkeypatch):
    gate = asyncio.Event()

    async def _slow_logic_audit(**_kwargs):
        await gate.wait()

    monkeypatch.setattr(
        "src.services.logic_audit.runner.run_logic_audit",
        _slow_logic_audit,
    )
    monkeypatch.setattr(
        "src.services.chat_stream.enforce_llm_quota_for_paper",
        lambda *_args, **_kwargs: None,
    )

    request = ChatRequest(
        message="/logic",
        task="logic",
        session_id="busy-session-1",
        latex_content="\\begin{document}\\section{A}Text\\end{document}",
        logic_audit_mode="quick",
    )

    async def _first():
        return await _collect_stream(request)

    first = asyncio.create_task(_first())
    await asyncio.sleep(0.05)
    events = await _collect_stream(request)
    gate.set()
    await first
    error = next((data for name, data in events if name == "error"), None)
    assert error is not None
    assert "đang chạy" in error["message"].lower()


@pytest.mark.asyncio
async def test_stream_hash_only_empty_session_emits_resync(monkeypatch):
    monkeypatch.setattr(
        "src.services.chat_stream.enforce_llm_quota_for_paper",
        lambda *_args, **_kwargs: None,
    )

    request = ChatRequest(
        message="hello",
        session_id="stream-resync-test",
        latex_content="",
        latex_content_hash="abc123",
    )
    events = await _collect_stream(request)
    error = next((data for name, data in events if name == "error"), None)
    assert error is not None
    assert error.get("code") == CONTENT_RESYNC_CODE


@pytest.mark.asyncio
async def test_a_message_sent_again_for_its_text_counts_once(monkeypatch):
    checks: list[str] = []
    monkeypatch.setattr(
        "src.services.chat_stream.enforce_llm_quota_for_paper", lambda paper, **_kwargs: checks.append(paper)
    )
    unchanged = ChatRequest(message="hello", session_id="counted-once", latex_content_hash="abc123")

    events = await _collect_stream(unchanged)

    assert [data["code"] for name, data in events if name == "error"] == [CONTENT_RESYNC_CODE]
    assert checks == []


@pytest.mark.asyncio
async def test_editing_an_empty_file_does_not_touch_the_main_file(monkeypatch):
    monkeypatch.setattr("src.services.chat_stream.enforce_llm_quota_for_paper", lambda *_args, **_kwargs: None)

    events = await _collect_stream(
        ChatRequest(
            message="Shorten the introduction",
            task="edit",
            session_id="empty-file",
            latex_content="\\section{Introduction}\nThe main file.",
            latex_content_hash="m1",
            main_file="main.tex",
            active_file="new.tex",
            active_file_content="",
            active_file_content_hash="1505",
            locale="en",
        )
    )

    done = next(data for name, data in events if name == "done")
    assert done["response"] == "No LaTeX source available to edit."
    assert not done["suggestion"]
