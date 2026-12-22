"""Regexes over user text must stay fast on input written to make them backtrack (CodeQL py/redos)."""

from __future__ import annotations

import time

import pytest

from src.services.citations.claim_context import extract_claim_contexts
from src.services.defense_citations import extract_linkable_terms_from_latex
from src.services.guardrails.integrity import extract_numbers
from src.services.parser.latex import extract_bib_content, parse_latex_sections
from src.services.peer_review.heuristic_split import heuristic_split
from src.services.peer_review.text_utils import prepare_manuscript

N = 20_000


@pytest.mark.parametrize(
    ("function", "text"),
    [
        (heuristic_split, " " * N + "x"),
        (heuristic_split, "reviewer" + " " * N + "x"),
        (heuristic_split, "reviewer 1" + " " * N + "\x00\n"),
        (heuristic_split, "editor" + " " * N + "x"),
        (heuristic_split, "major" + " " * N + "x"),
        (prepare_manuscript, "%" * N),
        (parse_latex_sections, "\\begin{abstract}a" * N),
        (extract_bib_content, "\\begin{thebibliography}a" * N),
        (extract_numbers, "0" * N + "a"),
        (extract_claim_contexts, "\\" + "cite" * N),
        (extract_claim_contexts, "\\cite[" * N),
        (extract_claim_contexts, "\\part[" + "\\chapter*[" * N),
        (extract_claim_contexts, "\\end{" + "\\begin{" * N),
        (extract_claim_contexts, "A." * N + " \\cite{x}"),
        (extract_linkable_terms_from_latex, "A" * N + "_"),
    ],
)
def test_hostile_text_is_handled_quickly(function, text):
    started = time.perf_counter()
    function(text)
    assert time.perf_counter() - started < 2


def test_reviewer_headings_still_split_comments():
    comments = """**Reviewer #2's comments:** The evaluation section needs more baselines.
## Major comments
1. The ablation study is missing entirely.
R3: The writing is unclear in several places.
Associate Editor comments:
Please shorten the paper to ten pages."""
    items = [(item.reviewer, item.category, item.quote) for item in heuristic_split(comments)]
    assert [reviewer for reviewer, _category, _quote in items] == ["R2", "R2", "R3", "Editor"]
    assert items[0][2] == "The evaluation section needs more baselines."
    assert items[1][1] == "major"
