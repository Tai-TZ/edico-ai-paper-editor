"""writing.* — acronym consistency (heuristic, info only)."""

from __future__ import annotations

import time

from src.services.preflight.catalogue import RULE_SEVERITY
from src.services.preflight.rules.acronyms import check_acronyms
from src.services.preflight.source import build_source


def _findings(doc: str, files: dict[str, str] | None = None):
    payload = {"main.tex": doc, **(files or {})}
    return [(f.rule, f.symbol, f.line, f.count) for f in check_acronyms(build_source("main.tex", payload))]


def _rules(doc: str):
    return {(rule, symbol) for rule, symbol, _line, _count in _findings(doc)}


def test_all_acronym_rules_are_info():
    assert {RULE_SEVERITY[r] for r in RULE_SEVERITY if r.startswith("writing.acronym")} == {"info"}


def test_defined_acronym_is_clean():
    doc = "We train a convolutional neural network (CNN). The CNN works. Two CNNs agree.\n"
    assert _findings(doc) == []


def test_reverse_definition_form_counts():
    doc = "The LLM (large language model) answers. The LLM is slow.\n"
    assert _findings(doc) == []


def test_undefined_acronym_used_twice():
    doc = "Text.\nThe RNN learns.\nThe RNN forgets.\n"
    assert _findings(doc) == [("writing.acronym_undefined", "RNN", 2, 2)]


def test_single_undefined_use_is_not_reported():
    assert _findings("One mention of XYZ only.\n") == []


def test_used_before_definition():
    doc = "The SVM is fast.\nLater: support vector machine (SVM).\nThe SVM again.\n"
    assert _findings(doc) == [("writing.acronym_used_before_definition", "SVM", 1, 1)]


def test_redefined_in_body():
    doc = "graph neural network (GNN) one.\nAgain graph neural network (GNN).\n"
    assert _findings(doc) == [("writing.acronym_redefined", "GNN", 2, 2)]


def test_abstract_is_its_own_unit():
    doc = (
        "\\begin{document}\n\\begin{abstract}\nWe use a vision transformer (ViT) and a mixture of experts (MOE).\n"
        "\\end{abstract}\nThe mixture of experts (MOE) routes tokens. The MOE scales.\n\\end{document}\n"
    )
    # Defined in the abstract and again in the body: neither "redefined" nor "used before".
    assert _findings(doc) == []


def test_ignores_preamble_math_commands_and_arguments():
    doc = (
        "\\documentclass{article}\\newcommand{\\ABC}{x}\\title{The XYZ Paper}\n\\begin{document}\n"
        "See \\cite{KDD2020,KDD2021} and \\ref{fig:ROC} and \\label{sec:ROC}.\n"
        "Math $\\mathrm{MSE} + \\mathrm{MSE}$ and \\[ MAE = MAE \\].\n"
        "\\url{https://EXAMPLE.org/ABC} \\includegraphics{IMG/PLOT}\n\\end{document}\n"
    )
    assert _findings(doc) == []


def test_skips_roman_numerals_shouting_and_well_known():
    doc = "Phase II and phase III. Table IV.\nRESULTS AND DISCUSSION\nRESULTS AND DISCUSSION\nThe PDF and the PDF; DNA, DNA.\n"
    assert _findings(doc) == []


def test_ignored_inside_comments():
    doc = "% The QQQ is cool. The QQQ again.\nNothing here.\n"
    assert _findings(doc) == []


def test_acronym_packages_silence_the_group():
    doc = "\\usepackage[printonlyused]{acronym}\n\\begin{document}\nThe RNN. The RNN.\n\\end{document}\n"
    assert _findings(doc) == []
    assert _findings("\\newacronym{rnn}{RNN}{recurrent net}\nThe RNN. The RNN.\n") == []


def test_definition_in_an_included_file_counts_in_reading_order():
    main = "\\begin{document}\n\\input{intro}\nThe BERT model again.\n\\end{document}\n"
    intro = "We fine-tune bidirectional encoder representations (BERT).\n"
    assert _findings(main, {"intro.tex": intro}) == []


def test_linear_on_hostile_input():
    start = time.perf_counter()
    _findings("$" * 20_000 + "\\cite" * 20_000 + "\\[" * 10_000 + "ABC " * 20_000)
    assert time.perf_counter() - start < 2.0
