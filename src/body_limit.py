"""An upper bound on request bodies (pure ASGI, so SSE streaming is untouched).

FastAPI reads a whole JSON body into memory before any field limit applies, so without this one request
could take all the memory there is.
"""

from __future__ import annotations

from fastapi import HTTPException
from starlette.datastructures import Headers
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

# The most /compile accepts (a paper with all its images); nothing else needs more.
MAX_BODY_BYTES = 64 * 1024 * 1024
TOO_LARGE = f"The request is too large (limit {MAX_BODY_BYTES // (1024 * 1024)} MB)."


class BodyLimitMiddleware:
    def __init__(self, app: ASGIApp, *, limit: int = MAX_BODY_BYTES) -> None:
        self.app = app
        self.limit = limit

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        declared = Headers(scope=scope).get("content-length", "")
        if declared.isdigit() and int(declared) > self.limit:
            await JSONResponse({"detail": TOO_LARGE}, status_code=413)(scope, receive, send)
            return

        received = 0

        async def receive_bounded() -> Message:  # a chunked body declares no length
            nonlocal received
            message = await receive()
            received += len(message.get("body", b""))
            if received > self.limit:
                raise HTTPException(status_code=413, detail=TOO_LARGE)
            return message

        await self.app(scope, receive_bounded, send)
