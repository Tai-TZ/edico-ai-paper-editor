"""DOI / arXiv ID → BibTeX entry. HTTP is mocked with httpx.MockTransport (no network)."""

from __future__ import annotations

import httpx
import pytest

from src.services.citations import lookup
from src.services.citations.lookup import (
    LookupResult,
    find_duplicate,
    lookup_reference,
    make_cite_key,
    parse_identifier,
    to_bibtex,
)
from src.services.parser.latex import parse_bib_entries, parse_bib_records

_REAL_ASYNC_CLIENT = httpx.AsyncClient

CROSSREF_WORK = {
    "message": {
        "type": "proceedings-article",
        "title": ["Deep Residual Learning for Image Recognition"],
        "container-title": ["2016 IEEE Conference on Computer Vision and Pattern Recognition (CVPR)"],
        "author": [
            {"given": "Kaiming", "family": "He"},
            {"given": "Xiangyu", "family": "Zhang"},
        ],
        "page": "770-778",
        "published-print": {"date-parts": [[2016, 6]]},
        "publisher": "IEEE",
        "DOI": "10.1109/CVPR.2016.90",
    }
}

DATACITE_RECORD = {
    "data": {
        "attributes": {
            "doi": "10.5281/zenodo.123",
            "titles": [{"title": "A Benchmark Dataset for Parsing & Tagging"}],
            "creators": [{"name": "Open Data Lab"}, {"familyName": "Nguyễn", "givenName": "Thành"}],
            "publisher": "Zenodo",
            "publicationYear": 2024,
            "types": {"resourceTypeGeneral": "Dataset"},
        }
    }
}

ARXIV_ATOM = """<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xmlns:arxiv="http://arxiv.org/schemas/atom">
  <entry>
    <id>http://arxiv.org/abs/1706.03762v7</id>
    <published>2017-06-12T17:57:34Z</published>
    <title>Attention Is All
      You Need</title>
    <author><name>Ashish Vaswani</name></author>
    <author><name>Noam Shazeer</name></author>
    <arxiv:primary_category term="cs.CL"/>
  </entry>
</feed>"""


def _install(monkeypatch, handler) -> list[httpx.Request]:
    seen: list[httpx.Request] = []

    def recording(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return handler(request)

    def factory(*args, **kwargs):
        kwargs["transport"] = httpx.MockTransport(recording)
        return _REAL_ASYNC_CLIENT(*args, **kwargs)

    monkeypatch.setattr(lookup.httpx, "AsyncClient", factory)
    return seen


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("10.1109/CVPR.2016.90", ("doi", "10.1109/CVPR.2016.90")),
        ("https://doi.org/10.1109/CVPR.2016.90", ("doi", "10.1109/CVPR.2016.90")),
        ("doi: 10.5281/zenodo.123.", ("doi", "10.5281/zenodo.123")),
        ("1706.03762", ("arxiv", "1706.03762")),
        ("arXiv:1706.03762v7", ("arxiv", "1706.03762")),
        ("https://arxiv.org/abs/1706.03762v2", ("arxiv", "1706.03762")),
        ("https://arxiv.org/pdf/1706.03762.pdf", ("arxiv", "1706.03762")),
        ("hep-th/9901001", ("arxiv", "hep-th/9901001")),
    ],
)
def test_parse_identifier(text, expected):
    assert parse_identifier(text) == expected


@pytest.mark.parametrize("text", ["", "not an id", "https://example.com/10.1/x", "10.12/x", "17.06"])
def test_parse_identifier_rejects(text):
    assert parse_identifier(text) is None


@pytest.mark.asyncio
async def test_doi_from_crossref(monkeypatch):
    seen = _install(
        monkeypatch,
        lambda r: httpx.Response(200, json=CROSSREF_WORK) if r.url.host == "api.crossref.org" else httpx.Response(404),
    )
    result = await lookup_reference("https://doi.org/10.1109/CVPR.2016.90", mailto="lab@example.org")
    assert result.found and result.source == "crossref"
    assert result.entry_type == "inproceedings"
    assert result.fields["booktitle"].startswith("2016 IEEE Conference")
    assert result.fields["pages"] == "770--778"
    assert (result.fields["year"], result.fields["month"]) == ("2016", "jun")
    assert result.authors == [("He", "Kaiming"), ("Zhang", "Xiangyu")]
    assert [r.url.host for r in seen] == ["api.crossref.org"]
    assert seen[0].url.params["mailto"] == "lab@example.org"


@pytest.mark.asyncio
async def test_doi_falls_back_to_datacite(monkeypatch):
    _install(
        monkeypatch,
        lambda r: (
            httpx.Response(200, json=DATACITE_RECORD) if r.url.host == "api.datacite.org" else httpx.Response(404)
        ),
    )
    result = await lookup_reference("10.5281/zenodo.123")
    assert result.found and result.source == "datacite"
    assert result.entry_type == "misc"
    assert result.fields["howpublished"] == "Dataset"
    assert result.authors == [("Open Data Lab", ""), ("Nguyễn", "Thành")]


@pytest.mark.asyncio
async def test_arxiv_from_atom(monkeypatch):
    seen = _install(monkeypatch, lambda r: httpx.Response(200, text=ARXIV_ATOM))
    result = await lookup_reference("arXiv:1706.03762v7")
    assert result.found and result.source == "arxiv"
    assert result.fields["title"] == "Attention Is All You Need"
    assert result.fields["eprint"] == "1706.03762"
    assert result.fields["primaryclass"] == "cs.CL"
    assert result.fields["year"] == "2017"
    assert result.authors[0] == ("Vaswani", "Ashish")
    assert seen[0].url.host == "export.arxiv.org"
    assert seen[0].url.params["id_list"] == "1706.03762"


@pytest.mark.asyncio
async def test_not_found_vs_unavailable(monkeypatch):
    _install(monkeypatch, lambda r: httpx.Response(404))
    assert (await lookup_reference("10.1000/missing")).reason == "not_found"
    _install(monkeypatch, lambda r: httpx.Response(503))
    assert (await lookup_reference("10.1000/missing")).reason == "unavailable"
    # DataCite knows nothing of a Crossref DOI, so its 404 does not settle what Crossref refused to say.
    _install(monkeypatch, lambda r: httpx.Response(429 if r.url.host == "api.crossref.org" else 404))
    assert (await lookup_reference("10.1000/missing")).reason == "unavailable"


@pytest.mark.asyncio
async def test_invalid_identifier_makes_no_request(monkeypatch):
    seen = _install(monkeypatch, lambda r: httpx.Response(200))
    result = await lookup_reference("http://169.254.169.254/latest/meta-data")
    assert result.reason == "invalid_identifier"
    assert seen == []


def test_cite_key_is_unique_and_ascii():
    result = LookupResult(
        found=True, fields={"year": "2024", "title": "The Ångström Effect"}, authors=[("Nguyễn", "Thành")]
    )
    assert make_cite_key(result, set()) == "nguyen2024angstrom"
    assert make_cite_key(result, {"Nguyen2024angstrom"}) == "nguyen2024angstroma"


def test_bibtex_round_trips_through_the_parser():
    result = LookupResult(
        found=True,
        entry_type="article",
        fields={
            "title": "Parsing & Tagging at 100% {scale",
            "journal": "J. Data_Sci.",
            "year": "2024",
            "month": "jun",
            "doi": "10.1000/x_y",
        },
        authors=[("He", "Kaiming"), ("World Health Organization", "")],
    )
    text = to_bibtex(result, "he2024parsing")
    entry = parse_bib_entries(text)["he2024parsing"]
    assert entry["type"] == "article"
    assert entry["title"] == r"Parsing \& Tagging at 100\% {scale}"
    assert entry["doi"] == "10.1000/x_y"
    assert "month = jun," in text
    assert entry["author"] == "He, Kaiming and {World Health Organization}"


def test_find_duplicate_by_doi_or_eprint():
    records = parse_bib_records(
        "@article{a, doi={https://doi.org/10.1109/CVPR.2016.90}}\n@misc{b, eprint={1706.03762v3}}\n"
    )
    assert find_duplicate(LookupResult(True, fields={"doi": "10.1109/cvpr.2016.90"}), records) == "a"
    assert find_duplicate(LookupResult(True, fields={"eprint": "1706.03762"}), records) == "b"
    assert find_duplicate(LookupResult(True, fields={"doi": "10.1/zz"}), records) == ""


def test_cite_key_skips_a_retraction_notice_prefix():
    from src.services.citations.lookup import LookupResult, make_cite_key

    result = LookupResult(
        True,
        "doi",
        "10.1016/x",
        "crossref",
        "article",
        {"title": "RETRACTED: Hydroxychloroquine or chloroquine", "year": "2020"},
        [("Mehra", "Mandeep R")],
    )
    assert make_cite_key(result, set()) == "mehra2020hydroxychloroquine"
