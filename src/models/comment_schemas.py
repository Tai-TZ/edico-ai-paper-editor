"""Schemas for comments on a shared paper (collaboration Phase C)."""

from __future__ import annotations

from pydantic import BaseModel, Field


class CommentAuthor(BaseModel):
    id: str
    name: str


class Comment(BaseModel):
    id: str
    parent_id: str | None = None
    file: str
    anchor_start: str | None = None
    anchor_end: str | None = None
    quote: str = ""
    body: str
    resolved: bool = False
    author: CommentAuthor | None = None
    created_at: str | None = None
    updated_at: str | None = None
    can_edit: bool = False
    can_delete: bool = False
    can_resolve: bool = False


class CommentThread(Comment):
    replies: list[Comment] = Field(default_factory=list)


class CommentsResponse(BaseModel):
    comments: list[CommentThread]
    can_comment: bool


class CommentCreate(BaseModel):
    body: str = Field(min_length=1, max_length=5000)
    file: str | None = Field(default=None, max_length=512)
    anchor_start: str | None = Field(default=None, max_length=512)
    anchor_end: str | None = Field(default=None, max_length=512)
    quote: str = Field(default="", max_length=2000)
    parent_id: str | None = None


class CommentUpdate(BaseModel):
    body: str | None = Field(default=None, min_length=1, max_length=5000)
    resolved: bool | None = None
