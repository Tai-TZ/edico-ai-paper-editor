import uuid

from src.services.sessions import session_store


def test_create_and_get_paper_session():
    session_id = str(uuid.uuid4())
    created = session_store.create(
        session_id=session_id,
        name="Test Paper",
        latex_content="\\documentclass{article}",
        metadata={"journal": "Nature"},
    )
    assert created.id == session_id
    assert created.name == "Test Paper"
    assert "documentclass" in created.latex_content

    fetched = session_store.get(session_id)
    assert fetched is not None
    assert fetched.name == "Test Paper"
    assert fetched.metadata["journal"] == "Nature"


def test_update_paper_session():
    session_id = str(uuid.uuid4())
    session_store.create(session_id=session_id, name="Draft")
    assert session_store.update(session_id, name="Final", latex_content="updated latex")
    updated = session_store.get(session_id)
    assert updated.name == "Final"
    assert updated.latex_content == "updated latex"


def test_revision_and_citation_registry():
    session_id = str(uuid.uuid4())
    session_store.create(session_id=session_id)

    revision = session_store.add_revision(session_id, section="intro", original="old text", suggestion="new text")
    assert revision is not None
    assert revision.action == "pending"

    resolved = session_store.set_revision_action(session_id, revision.id, "accepted")
    assert resolved is not None
    assert resolved.action == "accepted"

    registry = [
        {
            "key": "smith2024",
            "status": "verified",
            "layers": [{"source": "crossref"}],
            "metadata": {"title": "A Paper", "doi": "10.1234/example"},
            "message": "OK",
        }
    ]
    session_store.set_citation_registry(session_id, registry)

    assert [row["key"] for row in session_store.get_citation_registry(session_id)] == ["smith2024"]
    assert [record.action for record in session_store.get_revisions(session_id)] == ["accepted"]


def test_set_logic_audit_report_persists_in_metadata():
    session_id = str(uuid.uuid4())
    session_store.create(session_id=session_id)
    report = {
        "summary": "test",
        "sections": [{"section": "Introduction", "conflicts": [], "weak_claims": []}],
        "cross_section_conflicts": [],
    }
    session_store.set_logic_audit_report(session_id, report)

    session = session_store.get(session_id)
    assert session is not None
    assert session.metadata["logic_audit_report"]["sections"][0]["section"] == "Introduction"


def test_set_logic_gate_audit_report_uses_dedicated_key():
    session_id = str(uuid.uuid4())
    session_store.create(session_id=session_id)
    report = {
        "summary": "gate",
        "sections": [{"section": "Abstract", "conflicts": [], "weak_claims": []}],
        "cross_section_conflicts": [],
        "meta": {"audit_mode": "gate"},
    }
    session_store.set_logic_audit_report(session_id, report, latex_fingerprint="abc123")

    session = session_store.get(session_id)
    assert session is not None
    assert "logic_gate_audit_report" in session.metadata
    assert session.metadata["logic_gate_audit_report"]["meta"]["audit_mode"] == "gate"
    assert session.metadata["logic_gate_audit_fingerprint"] == "abc123"
    assert "logic_audit_report" not in session.metadata
