"""What a paper session holds, apart from the stores that keep it (``sessions``, ``db.paper_repository``)."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import UTC, datetime


def utcnow() -> datetime:
    return datetime.now(UTC)


@dataclass
class RevisionRecord:
    id: str
    section: str
    original: str
    suggestion: str
    action: str = "pending"
    created_at: datetime = field(default_factory=utcnow)


@dataclass
class PaperSession:
    id: str
    name: str
    latex_content: str = ""
    metadata: dict = field(default_factory=dict)
    created_at: datetime = field(default_factory=utcnow)
    updated_at: datetime = field(default_factory=utcnow)
