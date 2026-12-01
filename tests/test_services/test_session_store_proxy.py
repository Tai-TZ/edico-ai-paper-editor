"""A commenter or viewer reads through the session store but never writes paper data with it."""

from __future__ import annotations

import pytest

from src.services import sessions
from src.services.paper_access import session_writes_allowed


class _RecordingStore:
    def __init__(self) -> None:
        self.calls: list[str] = []

    def set_citation_registry(self, *_a, **_k):
        self.calls.append("citations")

    def set_logic_audit_report(self, *_a, **_k):
        self.calls.append("audit")


@pytest.mark.parametrize("allowed, expected", [(False, []), (True, ["citations", "audit"])])
def test_paper_writes_follow_the_role(monkeypatch, allowed, expected):
    store = _RecordingStore()
    monkeypatch.setattr(sessions, "get_session_store", lambda: store)
    token = session_writes_allowed.set(allowed)
    try:
        sessions.session_store.set_citation_registry("p", [{"key": "x"}])
        sessions.session_store.set_logic_audit_report("p", {"issues": []}, latex_content_hash="h")
    finally:
        session_writes_allowed.reset(token)
    assert store.calls == expected
