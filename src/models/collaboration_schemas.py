"""Schemas for paper collaborators and invitations (collaboration Phase A)."""

from __future__ import annotations

import re
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

InviteRole = Literal["editor", "commenter", "viewer"]
PersonRole = Literal["editor", "commenter", "viewer"]

# Bounded, no nested quantifiers (CodeQL py/polynomial-redos): local@domain.tld, at most 254 chars.
_EMAIL_RE = re.compile(r"[^@\s]{1,64}@[^@\s.]{1,63}(?:\.[^@\s.]{1,63}){1,8}")


class InviteRequest(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    role: InviteRole = "editor"

    @field_validator("email")
    @classmethod
    def _email(cls, value: str) -> str:
        address = value.strip().lower()
        if not _EMAIL_RE.fullmatch(address):
            raise ValueError("invalid e-mail address")
        return address


class RoleChangeRequest(BaseModel):
    role: PersonRole


class InviteCreated(BaseModel):
    id: str
    delivered: bool
    # Only when e-mail is not configured in development: the link that would have been sent.
    dev_invite_url: str | None = None


class Person(BaseModel):
    user_id: str
    name: str
    email: str = ""


class Collaborator(Person):
    role: PersonRole
    since: datetime


class PendingInvite(BaseModel):
    id: str
    email: str
    role: InviteRole
    expires_at: datetime


class CollaboratorsResponse(BaseModel):
    owner: Person
    collaborators: list[Collaborator]
    invites: list[PendingInvite]
    limit: int
    your_role: Literal["owner", "editor", "commenter", "viewer"]


class InviteDetails(BaseModel):
    paper_title: str
    inviter: str
    role: InviteRole
    email_matches: bool
    expires_at: datetime


class InviteAccepted(BaseModel):
    paper_id: str
