from __future__ import annotations

import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime

from src.db.engine import db_is_ready, is_db_enabled


def _utcnow() -> datetime:
    return datetime.now(UTC)


@dataclass
class RevisionRecord:
    id: str
    section: str
    original: str
    suggestion: str
    action: str = "pending"
    created_at: datetime = field(default_factory=_utcnow)


@dataclass
class PaperSession:
    id: str
    name: str
    latex_content: str = ""
    metadata: dict = field(default_factory=dict)
    created_at: datetime = field(default_factory=_utcnow)
    updated_at: datetime = field(default_factory=_utcnow)


class InMemorySessionStore:
    """Fallback when DATABASE_URL is not configured."""

    def __init__(self) -> None:
        self._sessions: dict[str, PaperSession] = {}
        self._revisions: dict[str, list[RevisionRecord]] = {}
        self._citations: dict[str, list[dict]] = {}

    def create(
        self,
        session_id: str | None = None,
        name: str = "Untitled",
        latex_content: str = "",
        metadata: dict | None = None,
    ) -> PaperSession:
        sid = session_id or str(uuid.uuid4())
        session = PaperSession(
            id=sid,
            name=name,
            latex_content=latex_content,
            metadata=metadata or {},
        )
        self._sessions[sid] = session
        self._revisions[sid], self._citations[sid] = [], []
        return session

    def get(self, session_id: str, *, with_assets: bool = False) -> PaperSession | None:
        return self._sessions.get(session_id)

    def get_revisions(self, session_id: str) -> list[RevisionRecord] | None:
        return self._revisions.get(session_id)

    def get_citation_registry(self, session_id: str) -> list[dict] | None:
        return self._citations.get(session_id)

    def get_or_create(
        self,
        session_id: str,
        name: str = "Untitled",
        latex_content: str = "",
        metadata: dict | None = None,
    ) -> PaperSession:
        existing = self.get(session_id)
        if existing:
            if latex_content and not existing.latex_content:
                existing.latex_content = latex_content
            return existing
        return self.create(session_id, name, latex_content, metadata)

    def update(
        self,
        session_id: str,
        name: str | None = None,
        latex_content: str | None = None,
        metadata: dict | None = None,
    ) -> bool:
        """Whether there is such a session."""
        session = self.get(session_id)
        if not session:
            return False
        if name is not None:
            session.name = name
        if latex_content is not None:
            session.latex_content = latex_content
        if metadata is not None:
            merged = {**(session.metadata or {}), **metadata}
            session.metadata = merged
        session.updated_at = _utcnow()
        return True

    def add_revision(
        self,
        session_id: str,
        section: str,
        original: str,
        suggestion: str,
    ) -> RevisionRecord | None:
        session = self.get(session_id)
        if not session:
            return None
        record = RevisionRecord(
            id=str(uuid.uuid4()),
            section=section,
            original=original,
            suggestion=suggestion,
        )
        self._revisions[session_id].append(record)
        session.updated_at = _utcnow()
        return record

    def set_revision_action(self, session_id: str, revision_id: str, action: str) -> RevisionRecord | None:
        session = self.get(session_id)
        if not session:
            return None
        for record in self._revisions[session_id]:
            if record.id == revision_id:
                record.action = action
                session.updated_at = _utcnow()
                return record
        return None

    def set_citation_registry(self, session_id: str, registry: list[dict]) -> None:
        session = self.get(session_id)
        if session:
            self._citations[session_id] = registry
            session.updated_at = _utcnow()

    def set_logic_audit_report(
        self,
        session_id: str,
        report: dict,
        latex_fingerprint: str | None = None,
    ) -> None:
        session = self.get(session_id)
        if not session:
            return
        audit_mode = (report.get("meta") or {}).get("audit_mode")
        key = "logic_gate_audit_report" if audit_mode == "gate" else "logic_audit_report"
        meta = {**(session.metadata or {}), key: report}
        if audit_mode == "gate" and latex_fingerprint:
            meta["logic_gate_audit_fingerprint"] = latex_fingerprint
        session.metadata = meta
        session.updated_at = _utcnow()


def _build_store():
    if is_db_enabled() and db_is_ready():
        from src.db.paper_repository import DatabaseSessionStore

        return DatabaseSessionStore()
    return InMemorySessionStore()


_store: InMemorySessionStore | object | None = None


def get_session_store():
    """Return DB-backed store when available (lazy rebind after startup)."""
    global _store
    if is_db_enabled() and db_is_ready():
        from src.db.paper_repository import DatabaseSessionStore

        if not isinstance(_store, DatabaseSessionStore):
            _store = DatabaseSessionStore()
    elif _store is None:
        _store = InMemorySessionStore()
    return _store


class SessionStoreProxy:
    """The active store. Requests whose actor may not write paper content (a commenter or viewer
    chatting with Dico; see ``paper_access.session_writes_allowed``) read through it but never
    write latex, name or metadata: the database store would otherwise save them on the paper.

    A save can wait up to 40 s for a lock on the paper (``retry_on_lock_timeout``), so async code
    calls it through ``asyncio.to_thread``: on the event loop every other request would wait too."""

    def __getattr__(self, name: str):
        return getattr(get_session_store(), name)

    @staticmethod
    def _writes_allowed() -> bool:
        from src.services.paper_access import session_writes_allowed

        return session_writes_allowed.get()

    def create(self, session_id: str | None = None, *args, **kwargs):
        store = get_session_store()
        if self._writes_allowed() or not session_id:
            return store.create(session_id, *args, **kwargs)
        return store.get(session_id) or store.get_or_create(session_id)

    def get_or_create(self, session_id: str, *args, **kwargs):
        store = get_session_store()
        if self._writes_allowed():
            return store.get_or_create(session_id, *args, **kwargs)
        return store.get(session_id) or store.get_or_create(session_id)

    def update(self, session_id: str, *args, **kwargs) -> bool:
        if not self._writes_allowed():
            return True  # the actor has a role on the paper, so there is one
        return get_session_store().update(session_id, *args, **kwargs)

    def set_revision_action(self, session_id: str, revision_id: str, action: str):
        if not self._writes_allowed():
            return None
        return get_session_store().set_revision_action(session_id, revision_id, action)

    # Both are saved on the paper (its citation table, the audit report in metadata), so a
    # commenter or viewer running a check reads the result but does not overwrite the paper's.
    def set_citation_registry(self, session_id: str, *args, **kwargs):
        if not self._writes_allowed():
            return None
        return get_session_store().set_citation_registry(session_id, *args, **kwargs)

    def set_logic_audit_report(self, session_id: str, *args, **kwargs):
        if not self._writes_allowed():
            return None
        return get_session_store().set_logic_audit_report(session_id, *args, **kwargs)


session_store = SessionStoreProxy()


def refresh_session_store() -> None:
    """Rebind global store after DB init (app startup / tests)."""
    global _store
    _store = _build_store()
