"""Research assistant: manuscript extraction, lexical similarity, OpenAlex client and the three features.

No test reaches the network: the OpenAlex client gets an ``httpx.MockTransport``, and the feature
tests replace ``query_works`` with a fake that answers by filter.
"""

from __future__ import annotations

import datetime as dt
import json
import time
from types import SimpleNamespace

import httpx
import pytest

from src.services.research import openalex_api, service
from src.services.research.manuscript import extract_manuscript
from src.services.research.openalex_api import (
    ResearchUnavailableError,
    WorksPage,
    arxiv_id_of,
    clear_research_cache,
    parse_work,
    plain_query,
    query_works,
    quote_phrase,
)
from src.services.research.service import (
    BibIndex,
    age_profile,
    bib_entry_ids,
    find_related,
    overlap_level,
    pair_level,
    reference_health,
    related_query,
    topic_landscape,
    trend,
)
from src.services.research.text_similarity import compare, key_terms, profile


@pytest.fixture(autouse=True)
def _fresh_cache():
    clear_research_cache()
    yield
    clear_research_cache()


def _work(wid: str, title: str, **extra) -> dict:
    """A raw OpenAlex work object."""
    words = (extra.pop("abstract", "") or "").split()
    work = {
        "id": f"https://openalex.org/{wid}",
        "display_name": title,
        "publication_year": extra.pop("year", 2022),
        "cited_by_count": extra.pop("cited", 10),
        "doi": extra.pop("doi", None),
        "ids": extra.pop("ids", {}),
        "type": extra.pop("type", "article"),
        "is_retracted": extra.pop("retracted", False),
        "authorships": [{"author": {"display_name": "Ada Lovelace"}}],
        "primary_location": {"source": extra.pop("source", None)},
        "open_access": {"oa_url": extra.pop("oa_url", None)},
        "topics": [],
        "abstract_inverted_index": {w: [i] for i, w in enumerate(words)} if words else None,
        "referenced_works": [f"https://openalex.org/{r}" for r in extra.pop("refs", [])],
    }
    work.update(extra)
    return work


# --- manuscript ---------------------------------------------------------------------------------


def test_extracts_title_abstract_and_keywords():
    src = r"""
\documentclass{article}
% \title{Commented out}
\title[Short]{Graph Networks for \emph{Molecular} Property Prediction}
\begin{document}
\begin{abstract}
We study graph networks \cite{a,b} for molecules $x^2$ (see Fig.~\ref{f}).
\end{abstract}
\begin{IEEEkeywords}
graph networks, molecules; drug discovery
\end{IEEEkeywords}
\end{document}
"""
    m = extract_manuscript(src)
    assert m.title == "Graph Networks for Molecular Property Prediction"
    assert m.abstract.startswith("We study graph networks for molecules")
    assert "\\cite" not in m.abstract and "x^2" not in m.abstract
    assert m.keywords == ["graph networks", "molecules", "drug discovery"]


def test_keywords_from_elsevier_env_command_and_abstract_tail():
    assert extract_manuscript(r"\begin{keyword} alpha \sep beta gamma \end{keyword}").keywords == [
        "alpha",
        "beta gamma",
    ]
    assert extract_manuscript(r"\keywords{one, two}").keywords == ["one", "two"]
    tail = extract_manuscript("\\begin{abstract}Body text.\n\n\\textbf{Keywords:} x-ray, imaging\\end{abstract}")
    assert tail.abstract == "Body text."
    assert tail.keywords == ["x-ray", "imaging"]


def test_empty_manuscript():
    assert extract_manuscript("Just prose.").empty


def test_huge_abstract_is_cut_before_latex_conversion():
    """A 1 MB abstract must not reach pylatexenc whole (it would take seconds)."""
    src = "\\begin{abstract}" + "Index      " * 100_000 + "\\end{abstract}"
    start = time.perf_counter()
    m = extract_manuscript(src)
    assert time.perf_counter() - start < 2.0
    assert 0 < len(m.abstract) <= 6000


def test_manuscript_patterns_stay_fast_on_hostile_input():
    hostile = "\\title[" * 20_000 + "\\keywords{" + ",," * 20_000 + "$" * 20_000 + "%" * 5000 + "Index " * 5000
    start = time.perf_counter()
    extract_manuscript(hostile)
    extract_manuscript("\\begin{abstract}" + "Index      " * 20_000 + "\\end{abstract}")
    assert time.perf_counter() - start < 1.0


# --- similarity ---------------------------------------------------------------------------------


def test_profile_folds_plurals_and_breaks_bigrams_on_stopwords():
    prof = profile("Graph networks of molecules")
    assert "network" in prof.counts and "molecule" in prof.counts
    assert "graph network" in prof.counts
    assert "network molecule" not in prof.counts  # "of" breaks the bigram
    assert prof.display("graph network") == "graph networks"


def test_compare_ranks_near_duplicate_first_and_explains_it():
    mine = profile("Graph neural networks for molecular property prediction", weight=2)
    profile("We predict molecular properties with message passing graph neural networks.", into=mine)
    near = profile("Molecular property prediction with graph neural networks", weight=2)
    profile("Message passing graph neural networks predict molecular properties.", into=near)
    far = profile("Federated learning for mobile keyboards", weight=2)
    sims = compare(mine, [near, far])
    assert sims[0].score > 0.5 > sims[1].score
    assert sims[1].score == 0.0 and sims[1].shared == []
    assert "graph neural" in sims[0].shared
    assert "graph" not in sims[0].shared  # covered by the bigram


def test_key_terms_prefer_author_keywords_then_title_phrases():
    title = "Graph Neural Networks for Molecular Property Prediction"
    abstract = "Graph neural networks predict molecules. Our message passing model is fast; message passing scales."
    assert key_terms(title, abstract, []) == [
        "graph neural networks",
        "molecular property prediction",
        "message passing",
    ]
    terms = key_terms(title, abstract, ["Graph neural networks", "drug discovery"])
    assert terms[:2] == ["graph neural networks", "drug discovery"]
    assert "neural networks" not in terms  # covered by a keyword


def test_word_pattern_stays_fast_on_hostile_input():
    start = time.perf_counter()
    profile("a-" * 50_000 + "x" * 50_000)
    key_terms("", "-" * 50_000 + "ab-" * 30_000, [])
    assert time.perf_counter() - start < 2.0


# --- OpenAlex client ----------------------------------------------------------------------------


def test_parse_work_shape():
    raw = _work(
        "W1",
        "A Title",
        doi="https://doi.org/10.1001/ABC",
        ids={"arxiv": "https://arxiv.org/abs/2101.00001v2"},
        source={"id": "https://openalex.org/S9", "display_name": "J. Things", "type": "journal", "is_oa": True},
        oa_url="javascript:alert(1)",
        abstract="hello world",
        refs=["W2", "bogus"],
    )
    work = parse_work(raw)
    assert work["id"] == "W1" and work["doi"] == "10.1001/abc" and work["arxiv_id"] == "2101.00001"
    assert work["venue"] == "J. Things" and work["venue_type"] == "journal" and work["venue_is_oa"]
    assert work["oa_url"] == ""  # only http(s) links are passed on
    assert work["url"] == "https://doi.org/10.1001/abc"
    assert work["abstract"] == "hello world"
    assert work["referenced_works"] == ["W2"]
    assert parse_work({"id": "W1"}) is None
    assert arxiv_id_of({"doi": "https://doi.org/10.48550/arXiv.1810.04805"}) == "1810.04805"


def test_query_text_cannot_inject_filter_syntax():
    assert quote_phrase('graph "nets" OR x|y, z') == '"graph nets x y z"'
    assert plain_query("a,b:c|d (e) AND f") == "a b c d e f"


@pytest.mark.asyncio
async def test_query_works_caches_and_sends_key(monkeypatch):
    calls: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        return httpx.Response(200, json={"meta": {"count": 7}, "results": [_work("W1", "T")]})

    monkeypatch.setattr(
        openalex_api, "get_settings", lambda: SimpleNamespace(openalex_mailto="", openalex_api_key="k1")
    )
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        first = await query_works({"search": "x"}, client=client)
        second = await query_works({"search": "x"}, client=client)
    assert first.count == 7 and second is first
    assert len(calls) == 1
    assert calls[0].url.params["api_key"] == "k1"
    assert calls[0].url.host == "api.openalex.org"


@pytest.mark.asyncio
@pytest.mark.parametrize(("status", "reason"), [(429, "rate_limited"), (500, "unavailable")])
async def test_query_works_failures(status, reason):
    async with httpx.AsyncClient(transport=httpx.MockTransport(lambda r: httpx.Response(status))) as client:
        with pytest.raises(ResearchUnavailableError) as info:
            await query_works({"search": "y"}, client=client)
    assert info.value.reason == reason


# --- bib index ------------------------------------------------------------------------------------


def test_bib_entry_identifiers():
    e = bib_entry_ids({"key": "k", "fields": {"title": "T", "year": "2019", "doi": "https://doi.org/10.1001/X"}})
    assert (e.doi, e.arxiv_id, e.year, e.lookup_doi) == ("10.1001/x", "", 2019, "10.1001/x")
    p = bib_entry_ids({"key": "p", "fields": {"journal": "arXiv preprint arXiv:1609.02907"}})
    assert p.is_preprint and p.lookup_doi == "10.48550/arxiv.1609.02907"
    q = bib_entry_ids({"key": "q", "fields": {"doi": "10.48550/arXiv.2101.00001"}})
    assert q.arxiv_id == "2101.00001" and q.is_preprint


def test_bib_index_matches_by_doi_arxiv_or_title():
    index = BibIndex.build(
        [
            {"key": "a", "fields": {"doi": "10.1001/a"}},
            {"key": "b", "fields": {"eprint": "2101.00001"}},
            {"key": "c", "fields": {"title": "Deep {R}esidual Learning for Image Recognition"}},
        ]
    )
    assert index.match({"doi": "10.1001/a"}) == "a"
    assert index.match({"arxiv_id": "2101.00001"}) == "b"
    assert index.match({"title": "Deep residual learning for image recognition"}) == "c"
    assert index.match({"title": "Something else entirely"}) == ""


# --- features ---------------------------------------------------------------------------------------


def _fake_query(pages: dict[str, WorksPage], seen: list[dict]):
    async def fake(params, *, client=None):
        seen.append(params)
        for marker, page in pages.items():
            if marker in json.dumps(params):
                return page
        return WorksPage(count=0)

    return fake


@pytest.mark.asyncio
async def test_find_related_ranks_flags_and_counts_venues(monkeypatch):
    journal = {"id": "S1", "display_name": "J. Chem", "type": "journal"}
    repo = {"id": "S2", "display_name": "arXiv", "type": "repository"}
    results = [
        _work("W1", "Federated keyboards", abstract="mobile keyboard federated training", source=journal),
        _work(
            "W2",
            "Graph neural networks for molecular property prediction",
            abstract="message passing graph neural networks predict molecular properties",
            source=journal,
            doi="https://doi.org/10.1001/cited",
        ),
        _work("W3", "Molecular graphs", abstract="graph neural networks for molecules", source=repo),
    ]
    seen: list[dict] = []
    monkeypatch.setattr(service, "query_works", _fake_query({"search": WorksPage(count=3, results=results)}, seen))
    m = extract_manuscript(
        "\\title{Graph neural networks for molecular property prediction}"
        "\\begin{abstract}We predict molecular properties with message passing graph neural networks.\\end{abstract}"
    )
    out = await find_related(m, [{"key": "mine", "fields": {"doi": "10.1001/cited"}}], from_year=2020)
    assert seen[0]["search"] == "Graph neural networks for molecular property prediction"
    assert seen[0]["filter"] == "from_publication_date:2020-01-01"
    top = out["works"][0]
    assert top["id"] == "W2" and top["same_title"] and top["in_bib_key"] == "mine"
    assert top["overlap"] == "high"
    assert out["works"][-1]["id"] == "W1" and out["works"][-1]["overlap"] == "low"
    assert out["venues"] == [{"name": "J. Chem", "count": 2, "is_oa": False, "in_doaj": False}]
    assert "abstract" not in top and "referenced_works" not in top
    assert out["key_terms"][0] == "graph neural networks"


def test_related_query_prefers_user_text_then_title_and_keywords():
    m = extract_manuscript("\\title{T one}\\keywords{k1, k2}")
    assert related_query(m) == "T one k1 k2"
    assert related_query(m, "  custom (query) ") == "custom query"


def test_levels_and_trend():
    assert overlap_level(0.5) == "high" and overlap_level(0.2) == "moderate" and overlap_level(0.01) == "low"
    assert pair_level(5, 2000) == "rare"
    assert pair_level(60, 2000) == "emerging"
    assert pair_level(400, 2000) == "common"
    assert pair_level(0, 40) == "emerging"  # too small a topic to call a gap
    yearly = {2020: 10, 2021: 10, 2022: 10, 2023: 20, 2024: 20, 2025: 20}
    assert trend(yearly, 2026) == 1.0
    assert trend({2025: 3}, 2026) is None


@pytest.mark.asyncio
async def test_topic_landscape_makes_n_plus_pairs_requests(monkeypatch):
    seen: list[dict] = []

    async def fake(params, *, client=None):
        seen.append(params)
        f = params["filter"]
        if " AND " in f:
            return WorksPage(count=3 if "federated" in f else 900, results=[_work("W9", "Both")])
        if "federated" in f:
            return WorksPage(count=5000, groups=[{"key": "2025", "count": 900}])
        return WorksPage(count=2000, groups=[{"key": "2024", "count": 100}, {"key": "bad", "count": 1}])

    monkeypatch.setattr(service, "query_works", fake)
    out = await topic_landscape(
        ["graph networks", "molecules", "federated learning", "graph networks"], today=dt.date(2026, 6, 1)
    )
    assert [t["term"] for t in out["terms"]] == ["graph networks", "molecules", "federated learning"]
    assert len(seen) == 3 + 3
    assert out["pairs"][0]["level"] == "rare" and "federated learning" in (out["pairs"][0]["a"], out["pairs"][0]["b"])
    assert out["pairs"][-1]["level"] == "common"
    assert out["pairs"][0]["examples"][0]["title"] == "Both"
    series = out["terms"][0]["series"]
    assert series[0]["year"] == 2017 and series[-1]["year"] == 2026
    assert any(p["filter"].startswith('title_and_abstract.search:"graph networks" AND "molecules"') for p in seen)


@pytest.mark.asyncio
async def test_topic_landscape_needs_two_terms(monkeypatch):
    monkeypatch.setattr(service, "query_works", _fake_query({}, []))
    assert (await topic_landscape(["only one"]))["pairs"] == []


@pytest.mark.asyncio
async def test_reference_health(monkeypatch):
    refs = [
        _work("W1", "Retracted study", doi="https://doi.org/10.1001/r", retracted=True, refs=["W10", "W11"]),
        _work(
            "W2",
            "Preprint now in a journal",
            doi="https://doi.org/10.1002/journal",
            ids={"arxiv": "https://arxiv.org/abs/2012.07397"},
            source={"id": "S1", "display_name": "Neurocomputing", "type": "journal"},
            refs=["W10", "W11", "W12"],
        ),
        _work("W3", "Third", doi="https://doi.org/10.1003/t", refs=["W10"]),
    ]
    pages = {
        '"filter": "doi:': WorksPage(count=3, results=refs),
        '"filter": "openalex:': WorksPage(
            count=2, results=[_work("W10", "Foundation", cited=999), _work("W11", "Third")]
        ),
        '"filter": "cites:': WorksPage(
            count=2,
            results=[
                _work("W20", "Recent follow-up", year=2025, refs=["W1", "W2"]),
                _work("W21", "Cites one only", year=2025, refs=["W1"]),
            ],
        ),
    }
    seen: list[dict] = []
    monkeypatch.setattr(service, "query_works", _fake_query(pages, seen))
    bib = [
        {"key": "ret", "fields": {"doi": "10.1001/r", "year": "2015"}},
        {"key": "pre", "fields": {"eprint": "2012.07397", "year": "2020"}},
        {"key": "third", "fields": {"doi": "10.1003/t", "title": "Third", "year": "2024"}},
        {"key": "book", "fields": {"title": "A Book", "year": "1990"}},
    ]
    out = await reference_health(bib, today=dt.date(2026, 1, 1))
    assert (out["total"], out["checked"], out["found"], out["retracted"], out["published_versions"]) == (4, 3, 3, 1, 1)
    assert out["entries"][0]["key"] == "ret" and out["entries"][0]["is_retracted"]
    assert out["entries"][1]["published_version"] == {"doi": "10.1002/journal", "venue": "Neurocomputing", "year": 2022}
    assert {e["key"]: e["status"] for e in out["entries"]}["book"] == "no_identifier"
    assert [w["id"] for w in out["foundational"]] == ["W10"]  # W11 is "Third", already in the .bib
    assert out["foundational"][0]["shared_by"] == 3  # W1, W2 and W3 all cite it
    assert [w["id"] for w in out["building_on"]] == ["W20"]
    assert out["age"]["median_year"] == 2017 and out["age"]["old_share"] == 0.25
    assert "10.48550/arxiv.2012.07397" in seen[0]["filter"]
    assert len(seen) == 3


def test_age_profile_without_years():
    assert age_profile([], 2026)["median_year"] is None


@pytest.mark.asyncio
async def test_reference_health_title_fallback_and_coupling_rank(monkeypatch):
    refs = [
        _work("W1", "One", doi="https://doi.org/10.1001/one"),
        _work("W2", "Two", doi="https://doi.org/10.1002/two"),
    ]
    pages = {
        '"filter": "doi:': WorksPage(count=2, results=refs),
        '"filter": "title.search:': WorksPage(
            count=2,
            results=[
                _work("W8", "Attention is not all you need", year=2017),
                _work("W5", "Attention is all you need", year=2017, doi="https://doi.org/10.1005/attn"),
            ],
        ),
        '"filter": "cites:': WorksPage(
            count=2,
            results=[
                _work(
                    "W30", "Huge survey", cited=99_999, refs=["W1", "W2", "W5", *[f"W{900 + i}" for i in range(300)]]
                ),
                _work("W31", "Focused follow-up", cited=5, refs=["W1", "W2", "W5", "W40", "W41"]),
                _work("W32", "Cites one", cited=50, refs=["W1"]),
            ],
        ),
    }
    seen: list[dict] = []
    monkeypatch.setattr(service, "query_works", _fake_query(pages, seen))
    bib = [
        {"key": "one", "fields": {"doi": "10.1001/one"}},
        {"key": "two", "fields": {"doi": "10.1002/two"}},
        {"key": "attn", "fields": {"title": "Attention Is All You Need", "year": "2017"}},
    ]
    out = await reference_health(bib, today=dt.date(2026, 1, 1))
    attn = next(e for e in out["entries"] if e["key"] == "attn")
    assert attn["status"] == "found" and attn["matched_by"] == "title"
    assert attn["doi_suggestion"] == "10.1005/attn"
    assert out["checked"] == 3 and out["found"] == 3
    assert [w["id"] for w in out["building_on"]] == ["W31", "W30"]  # focused beats popular; W32 dropped
    assert seen[1]["filter"] == "title.search:Attention Is All You Need"


def test_claim_terms_take_runs_longest_first():
    from src.services.research.text_similarity import claim_terms

    sentence = (
        "Graph neural networks have recently achieved state-of-the-art accuracy on molecular "
        "property prediction benchmarks such as MoleculeNet."
    )
    assert claim_terms(sentence) == [
        "molecular property prediction benchmarks",
        "graph neural networks",
        "state-of-the-art accuracy",
        "moleculenet",
    ]
    assert claim_terms("a very long run of content words without any stop words in between here")[0].count(" ") <= 3
    assert claim_terms("") == []


@pytest.mark.asyncio
async def test_cite_suggestions_rank_mark_and_skip_retracted(monkeypatch):
    results = [
        _work("W1", "Unrelated keyboards", abstract="mobile keyboard typing"),
        _work(
            "W2",
            "Graph neural networks for molecular property prediction",
            abstract="graph neural networks predict molecular properties on MoleculeNet",
            doi="https://doi.org/10.1001/gnn",
        ),
        _work("W3", "Graph neural networks retracted", abstract="graph neural networks molecular", retracted=True),
        _work("W4", "Molecular graphs", abstract="graph neural networks for molecules"),
    ]
    seen: list[dict] = []
    monkeypatch.setattr(service, "query_works", _fake_query({"search": WorksPage(count=4, results=results)}, seen))
    out = await service.cite_suggestions(
        "Graph neural networks predict molecular properties on MoleculeNet.",
        "We study drug toxicity.",
        [{"key": "gnn2020", "fields": {"doi": "10.1001/gnn"}}],
        from_year=2018,
        limit=5,
    )
    assert seen[0]["search"].startswith("graph neural networks predict")
    assert seen[0]["filter"] == "from_publication_date:2018-01-01"
    ids = [w["id"] for w in out["works"]]
    assert ids[0] == "W2" and "W3" not in ids and "W1" not in ids  # retracted and zero-overlap dropped
    assert out["works"][0]["in_bib_key"] == "gnn2020"
    assert out["works"][0]["shared_terms"]


@pytest.mark.asyncio
async def test_cite_suggestions_without_terms_make_no_request(monkeypatch):
    seen: list[dict] = []
    monkeypatch.setattr(service, "query_works", _fake_query({}, seen))
    out = await service.cite_suggestions("the of and", "", [])
    assert out["works"] == [] and seen == []


def test_word_pattern_is_linear_on_a_long_run_of_one_letter():
    from src.services.research.text_similarity import claim_terms

    start = time.perf_counter()
    profile("a" * 200_000)
    claim_terms("a" * 200_000)
    key_terms("", "a" * 200_000, [])
    assert time.perf_counter() - start < 2.0


def test_parse_source_shape():
    from src.services.research.openalex_api import parse_source

    source = parse_source(
        {
            "id": "https://openalex.org/S1",
            "display_name": "J.  Things",
            "type": "journal",
            "host_organization_name": "Pub",
            "issn_l": "1234-5678",
            "homepage_url": "javascript:alert(1)",
            "is_in_doaj": True,
            "apc_usd": 1500,
            "summary_stats": {"h_index": 40, "2yr_mean_citedness": 3.456},
            "works_count": 900,
        }
    )
    assert source["name"] == "J. Things" and source["homepage"] == ""
    assert (source["apc_usd"], source["h_index"], source["mean_citedness_2yr"]) == (1500, 40, 3.46)
    assert parse_source({"id": "S1"}) is None


@pytest.mark.asyncio
async def test_find_journals_ranks_venues_by_summed_overlap(monkeypatch):
    jchem = {"id": "https://openalex.org/S1", "display_name": "J. Chem", "type": "journal"}
    other = {"id": "https://openalex.org/S2", "display_name": "Other Letters", "type": "journal"}
    arxiv = {"id": "https://openalex.org/S3", "display_name": "arXiv", "type": "repository"}
    gnn = "graph neural networks predict molecular properties"
    works = [
        _work("W1", "Graph neural networks for molecular property prediction", abstract=gnn, source=jchem),
        _work("W2", "Molecular property prediction with graph networks", abstract=gnn, source=jchem),
        _work("W3", "Keyboards", abstract="mobile keyboard typing", source=other),
        _work("W4", "Graph neural networks preprint", abstract=gnn, source=arxiv),
    ]
    seen: list[dict] = []

    async def fake_works(params, *, client=None):
        seen.append(params)
        return WorksPage(count=4, results=works)

    async def fake_sources(params, *, client=None):
        seen.append(params)
        return WorksPage(
            count=2,
            results=[
                {"id": "https://openalex.org/S1", "display_name": "J. Chem", "type": "journal", "apc_usd": 2000},
                {"id": "https://openalex.org/S2", "display_name": "Other Letters", "type": "journal"},
            ],
        )

    monkeypatch.setattr(service, "query_works", fake_works)
    monkeypatch.setattr(service, "query_sources", fake_sources)
    m = extract_manuscript(
        "\\title{Graph neural networks for molecular property prediction}"
        "\\begin{abstract}Graph neural networks predict molecular properties.\\end{abstract}"
    )
    out = await service.find_journals(m, [{"key": "a", "fields": {"journal": "J. Chem"}}], today=dt.date(2026, 6, 1))
    assert seen[0]["filter"] == "from_publication_date:2021-01-01" and seen[0]["per-page"] == "100"
    assert seen[1]["filter"] in ("openalex:S1|S2", "openalex:S2|S1")
    assert [v["id"] for v in out["venues"]] == ["S1", "S2"]  # the repository is left out
    top = out["venues"][0]
    assert (top["fit"], top["matched"], top["cited_in_bib"], top["apc_usd"]) == (1.0, 2, 1, 2000)
    assert top["examples"][0]["id"] in ("W1", "W2")
    assert out["venues"][1]["fit"] < 0.2


@pytest.mark.asyncio
async def test_watch_related_returns_only_unseen_relevant_new_work(monkeypatch):
    gnn = "graph neural networks predict molecular properties"
    results = [
        _work("W1", "Graph neural networks for molecular property prediction", abstract=gnn),
        _work("W2", "Seen before: graph networks for molecules", abstract=gnn),
        _work("W3", "Retracted graph networks", abstract=gnn, retracted=True),
        _work("W4", "Keyboards", abstract="mobile keyboard typing"),
    ]
    seen: list[dict] = []
    monkeypatch.setattr(service, "query_works", _fake_query({"search": WorksPage(count=4, results=results)}, seen))
    m = extract_manuscript(
        "\\title{Graph neural networks for molecular property prediction}"
        "\\begin{abstract}Graph neural networks predict molecular properties.\\end{abstract}"
    )
    out = await service.watch_related(m, [], since=dt.date(2026, 11, 1), seen_ids=["W2"])
    assert seen[0]["filter"] == "from_publication_date:2026-11-01"
    assert [w["id"] for w in out["works"]] == ["W1"]
    assert out["since"] == "2026-11-01" and out["works"][0]["overlap"] in ("high", "moderate", "low")
