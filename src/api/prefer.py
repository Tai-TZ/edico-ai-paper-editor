"""``Prefer: return=minimal`` (RFC 7240): the client only needs to know that its save worked, so the answer
leaves out the paper it just sent. Without the header the whole paper comes back, as before."""

from __future__ import annotations

from fastapi import Header

MINIMAL = "return=minimal"
MINIMAL_HEADERS = {"Preference-Applied": MINIMAL}


async def prefers_minimal(prefer: str = Header(default="")) -> bool:
    return any(preference.split(";")[0].strip().lower() == MINIMAL for preference in prefer.split(","))
