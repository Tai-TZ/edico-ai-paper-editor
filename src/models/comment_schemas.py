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
    suggestion: str | None = None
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
    # May be empty when the comment is a suggestion (the suggested text says it all).
    body: str = Field(default="", max_length=5000)
    file: str | None = Field(default=None, max_length=512)
    anchor_start: str | None = Field(default=None, max_length=512)
    anchor_end: str | None = Field(default=None, max_length=512)
    quote: str = Field(default="", max_length=2000)
    parent_id: str | None = None
    suggestion: str | None = Field(default=None, max_length=20000)
    # Ids of the people the comment mentions (picked in the composer); each gets an e-mail.
    mentions: list[str] = Field(default_factory=list, max_length=20)


class CommentUpdate(BaseModel):
    body: str | None = Field(default=None, max_length=5000)
    suggestion: str | None = Field(default=None, max_length=20000)
    resolved: bool | None = None


class FileMove(BaseModel):
    old: str = Field(..., min_length=1, max_length=512)
    new: str = Field(..., min_length=1, max_length=512)


class CommentsMove(BaseModel):
    moves: list[FileMove] = Field(..., min_length=1, max_length=1000)
