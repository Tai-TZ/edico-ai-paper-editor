"""Gzip for JSON answers that are mostly text, such as a paper without images.

Starlette's ``GZipMiddleware`` compresses anything large enough. The largest answers here are base64, a
compiled PDF or the images of a paper: gzip takes a quarter off them, for about six times the CPU that the
same amount of text costs. Those are sent as they are, and so are the answers that carry an access token.
"""

from __future__ import annotations

import zlib

from starlette.concurrency import run_in_threadpool
from starlette.datastructures import Headers, MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send

LEVEL = 1  # LaTeX shrinks to less than a quarter; level 6 saves a third more for six times the CPU
SMALLEST = 1000  # bytes; anything shorter fits in one packet as it is
SENT_AS_IS = ("/api/v1/auth/", "/api/v1/compile")
EMBEDDED_FILE = b";base64,"
GZIP_FORMAT = 31  # the ``wbits`` that make zlib write a gzip header


class TextCompressionMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if (
            scope["type"] != "http"
            or scope["path"].startswith(SENT_AS_IS)
            or "gzip" not in Headers(scope=scope).get("accept-encoding", "")
        ):
            await self.app(scope, receive, send)
            return

        start: Message | None = None

        async def send_compressed(message: Message) -> None:
            nonlocal start
            if message["type"] == "http.response.start" and _is_json(message):
                start = message  # held back: its headers depend on the body
                return
            if start is not None:
                body = message.get("body", b"")
                whole = not message.get("more_body", False)
                if whole and len(body) >= SMALLEST and EMBEDDED_FILE not in body:
                    message["body"] = await run_in_threadpool(zlib.compress, body, LEVEL, GZIP_FORMAT)
                    headers = MutableHeaders(scope=start)
                    headers["Content-Encoding"] = "gzip"
                    headers["Content-Length"] = str(len(message["body"]))
                    headers.add_vary_header("Accept-Encoding")
                await send(start)
                start = None
            await send(message)

        await self.app(scope, receive, send_compressed)


def _is_json(start: Message) -> bool:
    return Headers(raw=start["headers"]).get("content-type", "").startswith("application/json")
