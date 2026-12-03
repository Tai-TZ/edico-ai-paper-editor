"""writing.* prose checks: repeated words, straight quotes, missing ties, long sentences, contractions."""

from __future__ import annotations

import time

from src.services.preflight.rules.prose import LONG_SENTENCE_WORDS, check_prose
from src.services.preflight.source import build_source

PRE = "\\documentclass{article}\n\\begin{document}\n"
END = "\n\\end{document}\n"


def _run(body: str, preamble: str = "", files: dict[str, str] | None = None):
    doc = PRE.replace("\\begin{document}", preamble + "\\begin{document}") + body + END
    return check_prose(build_source("main.tex", {"main.tex": doc, **(files or {})}))


def _rules(body: str, preamble: str = ""):
    return sorted(f.rule for f in _run(body, preamble))


def test_clean_paper_has_no_findings():
    body = (
        "We compare two models in Figure~\\ref{fig:a} and Table~\\ref{tab:b}. "
        "The ``baseline'' is weaker, as shown by \\citet{x}.\n\nThat that is true is clear.\n"
    )
    assert _run(body) == []


def test_repeated_word_across_a_line_break():
    findings = _run("We train the\nthe model. Results are in in the table.")
    repeated = [f for f in findings if f.rule == "writing.repeated_word"]
    assert [(f.symbol, f.line) for f in repeated] == [("the the", 4), ("in in", 4)]


def test_repeated_word_ignores_words_split_by_commands_or_math():
    assert _rules("the \\cite{a} the model, $a$ a value, \\emph{the} the end.") == []


def test_straight_quotes_are_counted_once():
    findings = _run('The "baseline" and the "oracle" agree.')
    quotes = [f for f in findings if f.rule == "writing.straight_quotes"]
    assert len(quotes) == 1 and quotes[0].count == 4 and quotes[0].line == 3


def test_straight_quotes_are_fine_where_they_are_a_shorthand():
    assert _rules('Der "Test".', preamble="\\usepackage[ngerman]{babel}\n") == []
    assert _rules('A "test".', preamble='\\usepackage{csquotes}\\MakeOuterQuote{"}\n') == []
    assert _rules('A "test".', preamble="\\usepackage[english]{babel}\n") == ["writing.straight_quotes"]


def test_umlaut_accent_and_urls_are_not_quotes():
    assert _rules('M\\"uller wrote \\url{http://a.org/?q="x"}.') == []


def test_missing_tie_before_ref():
    findings = _run("See Figure \\ref{f} and table\n\\ref{t}, and Eq. \\eqref{e}; Fig.~\\ref{g} is fine.")
    tie = [f for f in findings if f.rule == "writing.missing_tie"]
    assert len(tie) == 1 and tie[0].count == 3 and tie[0].symbol == "Figure \\ref"


def test_long_sentence_is_reported_with_its_start():
    long = " ".join(f"w{i}" for i in range(LONG_SENTENCE_WORDS + 5))
    findings = _run(f"Short one. {long}. Another short one.")
    assert [(f.rule, f.count, f.line) for f in findings] == [("writing.long_sentence", LONG_SENTENCE_WORDS + 5, 3)]
    assert findings[0].excerpt.startswith("w0 w1") and findings[0].excerpt.endswith("…")


def test_list_items_headings_and_tables_end_sentences():
    items = "\n".join("\\item " + " ".join(f"s{k}x{i}" for i in range(20)) for k in range(5))
    table = "\\begin{tabular}{ll}" + " & ".join(f"c{i}" for i in range(80)) + "\\end{tabular}"
    body = f"\\begin{{itemize}}\n{items}\n\\end{{itemize}}\n{table}\n\\section{{Next}}\n" + " ".join(
        f"y{i}" for i in range(30)
    )
    assert _rules(body) == []


def test_contractions_counted_with_the_first_one():
    findings = _run("We don't know. It's late, and they've left. Its value is fine.")
    contraction = [f for f in findings if f.rule == "writing.contraction"]
    assert len(contraction) == 1 and contraction[0].symbol == "don't" and contraction[0].count == 3


def test_english_checks_are_silent_for_vietnamese_papers():
    body = "Mưa tăng dần dần theo theo mùa. " + " ".join(["từ"] * 80) + ". Không don't."
    assert _rules(body, preamble="\\usepackage[vietnamese]{babel}\n") == []


def test_included_files_are_checked_too():
    findings = _run("\\input{intro}", files={"intro.tex": "This is is a slip."})
    assert [(f.rule, f.file, f.line) for f in findings] == [("writing.repeated_word", "intro.tex", 1)]


def test_reports_are_capped():
    findings = _run(" ".join(["a a."] * 50))
    assert len([f for f in findings if f.rule == "writing.repeated_word"]) == 10


def test_hostile_input_stays_fast():
    for body in ("a " * 50_000, "Figure " * 20_000, '"' * 100_000, "x" * 200_000, "it'" * 50_000):
        started = time.perf_counter()
        _run(body)
        assert time.perf_counter() - started < 2.0, body[:20]


def test_runner_reports_prose_findings_with_catalogue_severity():
    from src.models.preflight_schemas import PreflightFile, PreflightRequest
    from src.services.preflight.runner import run_preflight

    doc = PRE + 'The the "model" works; see Figure \\ref{f}. We don\'t know.\\label{f}' + END
    report = run_preflight(PreflightRequest(main_file="main.tex", files=[PreflightFile(path="main.tex", content=doc)]))
    severity = {f.rule: f.severity for f in report.findings if f.rule.startswith("writing.")}
    assert severity == {
        "writing.repeated_word": "warning",
        "writing.straight_quotes": "warning",
        "writing.missing_tie": "info",
        "writing.contraction": "info",
    }
