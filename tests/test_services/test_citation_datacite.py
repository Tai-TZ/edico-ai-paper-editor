"""DataCite fallback: a DOI CrossRef does not register (datasets, Zenodo, arXiv DOIs) still verifies.

HTTP is mocked with httpx.MockTransport — nothing here touches the network.
"""

from __future__ import annotations

import httpx
import pytest

from src.services.citations import verifier
from src.services.citations.verifier import clear_verification_cache, verify_single_citation

_REAL_ASYNC_CLIENT = httpx.AsyncClient


@pytest.fixture(autouse=True)
def _fresh_cache():
    clear_verification_cache()
    yield
    clear_verification_cache()


def _install(monkeypatch, handler) -> list[str]:
    hosts: list[str] = []

    def recording(request: httpx.Request) -> httpx.Response:
        hosts.append(request.url.host)
        return handler(request)

    def factory(*args, **kwargs):
        kwargs["transport"] = httpx.MockTransport(recording)
        return _REAL_ASYNC_CLIENT(*args, **kwargs)

    monkeypatch.setattr(verifier.httpx, "AsyncClient", factory)
    return hosts


def _datacite_only(request: httpx.Request) -> httpx.Response:
    if request.url.host == "api.datacite.org":
        return httpx.Response(
            200,
            json={
                "data": {
                    "attributes": {
                        "doi": "10.5281/zenodo.123",
                        "titles": [{"title": "A Benchmark Dataset for Parsing"}],
                        "publicationYear": 2024,
                    }
                }
            },
        )
    return httpx.Response(404)


@pytest.mark.asyncio
async def test_datacite_verifies_a_doi_crossref_does_not_know(monkeypatch):
    hosts = _install(monkeypatch, _datacite_only)
    entry = {
        "key": "ds",
        "title": "A Benchmark Dataset for Parsing",
        "doi": "10.5281/zenodo.123",
        "eprint": "",
        "raw": "",
    }
    result = await verify_single_citation(entry)
    assert result["status"] == "verified"
    assert result["layers"] == ["datacite"]
    assert result["metadata"]["source"] == "datacite"
    assert result["metadata"]["year"] == "2024"
    assert "DataCite" in result["message"]
    assert hosts[:2] == ["api.crossref.org", "api.datacite.org"]


@pytest.mark.asyncio
async def test_datacite_title_mismatch_is_flagged(monkeypatch):
    _install(monkeypatch, _datacite_only)
    entry = {"key": "ds", "title": "Something Else Entirely", "doi": "10.5281/zenodo.123", "eprint": "", "raw": ""}
    result = await verify_single_citation(entry)
    assert result["status"] == "possible_mismatch"
    assert result["layers"] == ["datacite"]


@pytest.mark.asyncio
async def test_crossref_hit_skips_datacite(monkeypatch):
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.host == "api.crossref.org":
            return httpx.Response(200, json={"message": {"title": ["Known Paper"], "DOI": "10.1000/x"}})
        return httpx.Response(500)

    hosts = _install(monkeypatch, handler)
    entry = {"key": "p", "title": "Known Paper", "doi": "10.1000/x", "eprint": "", "raw": ""}
    result = await verify_single_citation(entry)
    assert result["layers"] == ["crossref"]
    assert "api.datacite.org" not in hosts


@pytest.mark.asyncio
async def test_datacite_error_falls_through_quietly(monkeypatch):
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.host == "api.datacite.org":
            return httpx.Response(503)
        return httpx.Response(404)

    _install(monkeypatch, handler)
    entry = {"key": "p", "title": "", "doi": "10.1000/nowhere", "eprint": "", "raw": ""}
    result = await verify_single_citation(entry)
    assert "datacite" not in result["layers"]
    assert result["status"] != "verified"
