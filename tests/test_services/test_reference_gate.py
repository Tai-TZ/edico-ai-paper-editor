"""Reference safety gate: existence (verifier), retraction (OpenAlex), severities. No network."""

from __future__ import annotations

import pytest

from src.services.research import reference_gate as gate
from src.services.research.openalex_api import ResearchUnavailableError, WorksPage

LATEX = r"\cite{good,retracted} \citep{preprint, fake} \citet{mismatch} \cite{s2only} \cite{ghost} \cite{subtitle}"
BIB = """
@article{good, title={Good Paper}, doi={10.1000/good}}
@article{retracted, title={Retracted Paper}, doi={10.1000/bad}}
@misc{preprint, title={A Preprint}, eprint={2101.00001}}
@article{fake, title={Invented Paper}, year={2024}}
@article{mismatch, title={Claimed Title}, doi={10.1000/real}}
@article{subtitle, title={Robust Parsing: A Study of Edge Cases}, doi={10.1000/sub}}
@article{s2only, title={Found By Title}}
"""

VERIFY = {
    "good": {"status": "verified", "layers": ["crossref"], "metadata": {"title": "Good Paper"}},
    "retracted": {"status": "verified", "layers": ["crossref"], "metadata": {"title": "Retracted Paper"}},
    "preprint": {"status": "verified", "layers": ["arxiv"], "metadata": {"title": "A Preprint"}},
    # A title-only entry: the title search found some unrelated paper.
    "fake": {"status": "possible_mismatch", "layers": ["openalex"], "metadata": {"title": "Unrelated Paper"}},
    "subtitle": {"status": "possible_mismatch", "layers": ["crossref"], "metadata": {"title": "Robust parsing"}},
    "mismatch": {"status": "possible_mismatch", "layers": ["crossref"], "metadata": {"title": "Another Paper"}},
    "s2only": {
        "status": "verified",
        "layers": ["semantic_scholar"],
        "metadata": {"title": "Found By Title", "external_ids": {"DOI": "10.1000/S2"}},
    },
}


@pytest.fixture
def stubbed(monkeypatch):
    seen: dict[str, list] = {"verify": [], "openalex": []}

    async def fake_verify(entries, **_kwargs):
        seen["verify"].append([e["key"] for e in entries])
        return [{"key": e["key"], **VERIFY[e["key"]]} for e in entries]

    async def fake_query(params, *, client=None):
        seen["openalex"].append(params)
        return WorksPage(
            count=3,
            results=[
                {
                    "id": "W1",
                    "display_name": "Retracted Paper",
                    "doi": "https://doi.org/10.1000/bad",
                    "is_retracted": True,
                },
                {
                    "id": "W2",
                    "display_name": "A Preprint",
                    "doi": "https://doi.org/10.1000/journal",
                    "ids": {"arxiv": "https://arxiv.org/abs/2101.00001"},
                    "is_retracted": True,
                },
                {
                    "id": "W3",
                    "display_name": "Good Paper",
                    "doi": "https://doi.org/10.1000/good",
                    "is_retracted": False,
                },
            ],
        )

    monkeypatch.setattr(gate, "verify_citations", fake_verify)
    monkeypatch.setattr(gate, "query_works", fake_query)
    return seen


@pytest.mark.asyncio
async def test_gate_classifies_every_cited_key(stubbed):
    out = await gate.reference_gate(LATEX, BIB)
    status = {item["key"]: item["status"] for item in out["items"]}
    assert status == {
        "good": "ok",
        "retracted": "retracted",
        "preprint": "retracted",  # its merged journal version is retracted
        "fake": "not_found",
        "mismatch": "id_mismatch",
        "s2only": "ok",
        "ghost": "missing_entry",
        "subtitle": "title_differs",
    }
    assert (out["cited"], out["ok"], out["blockers"], out["warnings"]) == (8, 2, 5, 1)
    assert out["retraction_checked"] is True
    assert [i["severity"] for i in out["items"]][:5] == ["blocker"] * 5
    mismatch = next(i for i in out["items"] if i["key"] == "mismatch")
    assert mismatch["found_title"] == "Another Paper" and mismatch["title"] == "Claimed Title"
    # The verifier never sees the key with no .bib entry; OpenAlex gets every known DOI in one batch.
    assert "ghost" not in stubbed["verify"][0]
    requested = stubbed["openalex"][0]["filter"].removeprefix("doi:").split("|")
    assert set(requested) == {
        "10.1000/good",
        "10.1000/bad",
        "10.48550/arxiv.2101.00001",
        "10.1000/real",
        "10.1000/s2",
        "10.1000/sub",
    }


@pytest.mark.asyncio
async def test_gate_still_checks_existence_when_openalex_is_down(stubbed, monkeypatch):
    async def down(params, *, client=None):
        raise ResearchUnavailableError()

    monkeypatch.setattr(gate, "query_works", down)
    out = await gate.reference_gate(LATEX, BIB)
    assert out["retraction_checked"] is False
    assert {i["key"]: i["status"] for i in out["items"]}["retracted"] == "ok"
    assert out["blockers"] == 3  # fake (not found), mismatch (another paper's DOI), ghost (no entry)


@pytest.mark.asyncio
async def test_gate_with_no_citations_makes_no_requests(stubbed):
    out = await gate.reference_gate("No citations here.", BIB)
    assert out["cited"] == 0 and out["items"] == []
    assert stubbed["verify"] == [] and stubbed["openalex"] == []


@pytest.mark.asyncio
async def test_retracted_dois_ignores_non_dois(monkeypatch):
    async def fail(params, *, client=None):  # pragma: no cover - must not be called
        raise AssertionError("no request expected")

    monkeypatch.setattr(gate, "query_works", fail)
    assert await gate.retracted_dois(["", "not a doi"]) == set()


@pytest.mark.parametrize(
    ("a", "b", "similar"),
    [
        ("Robust Parsing", "Robust Parsing: A Study of Edge Cases", True),
        ("Deep residual learning for image recognition", "Deep Residual Learning for Image-Recognition", True),
        ("Learning image recognition deep residual", "Deep residual learning for image recognition", True),
        (
            "A Benchmark Dataset for Parsing",
            "SCUT-AutoALP: A Diverse Benchmark Dataset for Automatic Architectural Layout Parsing",
            False,
        ),
        ("Transformers for Tabular Anomaly Detection", "Deep Residual Learning for Image Recognition", False),
        ("Parsing", "Parsing Natural Language with Grammars", False),  # one generic word is not a title
    ],
)
def test_titles_similar(a, b, similar):
    assert gate.titles_similar(a, b) is similar
