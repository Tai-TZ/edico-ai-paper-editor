"""POST /api/v1/citations/format — deterministic, no DB/LLM/network."""

from __future__ import annotations

import pytest

LATEX = r"Deep nets \cite{he2016} and attention \citep{vaswani2017, ghost}."
BIB = (
    "@inproceedings{he2016, author={Kaiming He and Jian Sun}, title={Deep Residual Learning}, "
    "booktitle={CVPR}, year={2016}}\n"
    "@article{vaswani2017, author={Vaswani, Ashish}, title={Attention Is All You Need}, journal={NeurIPS}, year={2017}}\n"
    "@article{spare, author={Doe, Jane}, title={Spare}, journal={J}, year={2001}}\n"
)


@pytest.mark.asyncio
async def test_format_endpoint_numbers_in_citation_order(client):
    res = await client.post(
        "/api/v1/citations/format", json={"style": "ieee", "latex_content": LATEX, "bib_content": BIB}
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["bibtex_style"] == "IEEEtran"
    assert [r["key"] for r in body["references"]] == ["he2016", "vaswani2017"]
    assert body["references"][0]["label"] == "[1]"
    assert body["missing_keys"] == ["ghost"]
    assert body["thebibliography"].startswith(r"\begin{thebibliography}")


@pytest.mark.asyncio
async def test_format_endpoint_apa_with_uncited(client):
    res = await client.post(
        "/api/v1/citations/format",
        json={"style": "apa", "latex_content": LATEX, "bib_content": BIB, "include_uncited": True},
    )
    assert res.status_code == 200, res.text
    keys = [r["key"] for r in res.json()["references"]]
    assert keys == ["spare", "he2016", "vaswani2017"]


@pytest.mark.asyncio
async def test_format_endpoint_rejects_unknown_style(client):
    res = await client.post("/api/v1/citations/format", json={"style": "mla", "bib_content": BIB})
    assert res.status_code == 422


@pytest.mark.asyncio
async def test_lookup_endpoint_builds_an_entry_and_flags_duplicates(client, monkeypatch):
    from src.services.citations import lookup

    async def fake_lookup(text, **_kwargs):
        return lookup.LookupResult(
            True,
            "doi",
            "10.1109/CVPR.2016.90",
            "crossref",
            "inproceedings",
            {"title": "Deep Residual Learning", "booktitle": "CVPR", "year": "2016", "doi": "10.1109/CVPR.2016.90"},
            [("He", "Kaiming")],
        )

    monkeypatch.setattr("src.api.routes.lookup_reference", fake_lookup)
    asked: list[list[str]] = []

    async def fake_retracted(dois):
        asked.append(dois)
        return set()

    monkeypatch.setattr("src.api.routes.retracted_dois", fake_retracted)
    bib = "@inproceedings{he2016deep, title={X}, doi={10.1109/CVPR.2016.90}}"
    res = await client.post("/api/v1/citations/lookup", json={"identifier": "10.1109/CVPR.2016.90", "bib_content": bib})
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["found"] is True
    assert body["key"] == "he2016deepa"  # he2016deep is taken
    assert body["duplicate_key"] == "he2016deep"
    assert body["bibtex"].startswith("@inproceedings{he2016deepa,")
    assert body["authors"] == ["Kaiming He"]
    assert body["container"] == "CVPR"
    assert body["is_retracted"] is False
    assert asked == [["10.1109/CVPR.2016.90"]]


@pytest.mark.asyncio
async def test_lookup_endpoint_flags_a_retracted_work_and_unknown_status(client, monkeypatch):
    from src.services.citations import lookup

    async def fake_lookup(text, **_kwargs):
        return lookup.LookupResult(True, "arxiv", "2101.00001", "arxiv", "misc", {"title": "T", "year": "2021"}, [])

    monkeypatch.setattr("src.api.routes.lookup_reference", fake_lookup)

    async def retracted(dois):
        assert dois == ["10.48550/arxiv.2101.00001"]
        return {"10.48550/arxiv.2101.00001"}

    monkeypatch.setattr("src.api.routes.retracted_dois", retracted)
    body = (await client.post("/api/v1/citations/lookup", json={"identifier": "2101.00001"})).json()
    assert body["is_retracted"] is True

    async def unavailable(dois):
        return None

    monkeypatch.setattr("src.api.routes.retracted_dois", unavailable)
    body = (await client.post("/api/v1/citations/lookup", json={"identifier": "2101.00001"})).json()
    assert body["is_retracted"] is None


@pytest.mark.asyncio
async def test_lookup_endpoint_reports_invalid_identifier(client):
    res = await client.post("/api/v1/citations/lookup", json={"identifier": "hello"})
    assert res.status_code == 200
    assert res.json() == {**res.json(), "found": False, "reason": "invalid_identifier"}


@pytest.mark.asyncio
async def test_format_endpoint_sentence_case(client):
    res = await client.post(
        "/api/v1/citations/format",
        json={"style": "apa", "latex_content": LATEX, "bib_content": BIB, "sentence_case": True},
    )
    texts = [r["text"] for r in res.json()["references"]]
    assert any("Attention is all you need." in t for t in texts)
