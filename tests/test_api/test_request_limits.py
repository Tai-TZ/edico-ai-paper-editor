"""Limits that keep one caller from using up the server."""

from __future__ import annotations

import pytest
from fastapi import FastAPI, Request
from httpx import ASGITransport, AsyncClient

from src.api import routes, share_routes
from src.body_limit import BodyLimitMiddleware


@pytest.fixture
def small_app():
    app = FastAPI()
    app.add_middleware(BodyLimitMiddleware, limit=100)

    @app.post("/json")
    async def read_json(body: dict):
        return body

    @app.post("/raw")
    async def read_raw(request: Request):
        return len(await request.body())

    return AsyncClient(transport=ASGITransport(app=app), base_url="http://test")


async def _chunks(count: int):
    for _ in range(count):
        yield b" " * 50


@pytest.mark.asyncio
@pytest.mark.parametrize("path", ["/json", "/raw"])
async def test_a_body_over_the_limit_is_refused(small_app, path):
    json_type = {"content-type": "application/json"}
    declared = await small_app.post(path, content=b" " * 101, headers=json_type)
    chunked = await small_app.post(path, content=_chunks(3), headers=json_type)
    assert (declared.status_code, chunked.status_code) == (413, 413)
    assert (await small_app.post(path, content=b'{"a": 1}', headers=json_type)).status_code == 200


@pytest.mark.asyncio
async def test_synctex_lookups_are_limited_per_caller(client, monkeypatch):
    monkeypatch.setattr(routes, "parse_synctex_inverse_disambiguated", lambda *_a, **_k: None)
    body = {"cache_id": "p", "page": 1}
    codes = [(await client.post("/api/v1/compile/synctex", json=body)).status_code for _ in range(121)]
    assert codes == [200] * 120 + [429]


@pytest.mark.asyncio
async def test_a_synctex_lookup_uses_the_callers_own_workspace(client, monkeypatch):
    seen: list[tuple] = []
    monkeypatch.setattr(routes, "parse_synctex_inverse_disambiguated", lambda *_a, **_k: {"line": 3})
    monkeypatch.setattr(routes, "resolve_synctex_line_from_request", lambda *args: (seen.append(args), 7)[1])
    res = await client.post("/api/v1/compile/synctex", json={"cache_id": "p", "page": 1})
    assert res.json()["line"] == 7
    assert seen[0][0] == "p" and seen[0][-1].startswith("ip:")


@pytest.mark.asyncio
async def test_share_links_are_limited_per_address(client, monkeypatch):
    monkeypatch.setattr(share_routes, "get_shared_paper", lambda *_a: None)
    client._transport.app.dependency_overrides[share_routes.DB_SESSION.dependency] = lambda: None
    try:
        codes = [(await client.get("/api/v1/share/x")).status_code for _ in range(61)]
    finally:
        client._transport.app.dependency_overrides.clear()
    assert codes == [404] * 60 + [429]


def test_a_huge_pdf_page_is_drawn_small(monkeypatch):
    from PIL import Image

    from src.services.document_import import pdf_adapter

    drawn: list[float] = []

    class Page:
        width = height = 14_400  # 200 inches, the most a PDF page may have
        images = [{"x0": 0, "top": 0, "x1": 14_400, "bottom": 14_400}]

        def crop(self, _box):
            return self

        def to_image(self, *, resolution):
            drawn.append(resolution)
            return type("Drawn", (), {"original": Image.new("RGB", (4, 4))})()

    assert len(pdf_adapter._page_images(Page(), 0, 5)) == 1
    assert (200 * drawn[0]) ** 2 <= pdf_adapter.MAX_PAGE_PIXELS
    Page.width, Page.height = 612, 792
    pdf_adapter._page_images(Page(), 0, 5)
    assert drawn[1] == pdf_adapter.FIGURE_DPI
