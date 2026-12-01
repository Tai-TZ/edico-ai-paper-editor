"""Schemas for document history (saved versions of a paper's text files)."""

from __future__ import annotations

from pydantic import BaseModel, Field


class SnapshotAuthor(BaseModel):
    id: str
    name: str | None = None


class SnapshotSummary(BaseModel):
    id: str
    label: str | None = None
    kind: str
    author: SnapshotAuthor | None = None
    main_file: str
    file_count: int
    size_bytes: int
    created_at: str | None = None


class SnapshotFile(BaseModel):
    path: str
    content: str


class SnapshotDetail(SnapshotSummary):
    files: list[SnapshotFile]


class SnapshotsResponse(BaseModel):
    snapshots: list[SnapshotSummary]
    can_save: bool
    can_delete: bool


class SnapshotCreate(BaseModel):
    label: str | None = Field(default=None, max_length=200)


class SnapshotUpdate(BaseModel):
    label: str | None = Field(default=None, max_length=200)
