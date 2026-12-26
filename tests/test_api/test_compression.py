import json

import pytest
from fastapi import FastAPI, Response
from fastapi.responses import StreamingResponse
from httpx import ASGITransport, AsyncClient

from src.compression import TextCompressionMiddleware

TEXT = {"latex": "We measure how saving a long paper behaves. " * 200}
IMAGE = {**TEXT, "metadata": {"assets": [{"name": "a.png", "dataUrl": f"data:image/png;base64,{'QUJD' * 500}"}]}}

app = FastAPI()
app.add_middleware(TextCompressionMiddleware)


@app.get("/{name:path}")
def answer(name: str):
    async def pieces():
        yield json.dumps(TEXT).encode()
        yield b"\n"

    return {
        "small": {"ok": True},
        "image": IMAGE,
        "events": StreamingResponse(pieces(), media_type="text/event-stream"),
        "json in pieces": StreamingResponse(pieces(), media_type="application/json"),
        "page": Response("<p>text</p>" * 200, media_type="text/html"),
    }.get(name, TEXT)


async def _get(path: str, accept: str) -> tuple[bytes, dict[str, str]]:
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        res = await client.get(f"/{path}", headers={"Accept-Encoding": accept})
    assert res.status_code == 200
    return res.content, dict(res.headers)


@pytest.mark.asyncio
async def test_text_is_compressed_for_a_client_that_asks():
    plain, before = await _get("api/v1/papers/1", "identity")
    unpacked, after = await _get("api/v1/papers/1", "gzip, deflate, br")
    assert unpacked == plain and json.loads(plain) == TEXT
    assert "content-encoding" not in before
    assert after["content-encoding"] == "gzip" and after["vary"] == "Accept-Encoding"
    assert int(after["content-length"]) < int(before["content-length"]) / 4


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "path",
    ["small", "image", "events", "json in pieces", "page", "api/v1/auth/login", "api/v1/compile"],
)
async def test_the_rest_is_sent_as_it_is(path):
    plain, before = await _get(path, "identity")
    same, after = await _get(path, "gzip")
    assert same == plain and after == before
    assert "content-encoding" not in after
