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
