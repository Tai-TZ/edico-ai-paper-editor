from src.services.guardrails.integrity import (
    build_diff,
    check_integrity,
    extract_numbers,
)
from src.services.parser.latex import extract_cite_keys, parse_latex_sections


def test_extract_numbers():
    assert "92.4" in extract_numbers("F1 of 92.4 on BC5CDR")
    assert "64" in extract_numbers("bottleneck dimension 64")


def test_numeric_drift_flag():
    flags = check_integrity("F1 score is 92.4.", "F1 score is 95.0.", scope="selection")
    codes = {f["code"] for f in flags}
    assert "numeric_drift" in codes or "numeric_removed" in codes
    assert not any(f["severity"] == "error" for f in flags)


def test_document_edit_warns_on_numeric_drift():
    original = r"\documentclass{article}\begin{document}Accuracy 92.4\end{document}"
    suggestion = r"\documentclass{article}\begin{document}Accuracy 95.0\end{document}"
    flags = check_integrity(original, suggestion, strictness="standard", scope="document")
    assert any(f.get("code") == "numeric_drift" for f in flags)
    assert not any(f.get("severity") == "error" for f in flags)


def test_build_diff():
    diff = build_diff("hello world", "hello academic world")
    assert "original" in diff or "---" in diff


def test_parse_sections():
    latex = r"\begin{abstract}Summary here\end{abstract}\section{Introduction}Intro text."
    sections = parse_latex_sections(latex)
    names = [s["name"] for s in sections]
    assert "Abstract" in names
    assert "Introduction" in names


def test_extract_cite_keys():
    latex = r"Prior work \cite{smith2020,jones2021} shows results."
    keys = extract_cite_keys(latex)
    assert keys == ["smith2020", "jones2021"]


def test_extract_cite_keys_natbib_and_biblatex_variants():
    latex = r"\citep[see][p.~3]{a, b} \parencite{c} \textcite{d} \cite{e} \citeauthor*{f} \cite[ch.~2]{a}"
    assert extract_cite_keys(latex) == ["a", "b", "c", "d", "e", "f"]


def test_extract_cite_keys_ignores_nocite_and_style_commands():
    latex = r"\nocite{*} \nocite{hidden} \setcitestyle{authoryear,round} \citestyle{plain} \citet{shown}"
    assert extract_cite_keys(latex) == ["shown"]


def test_parse_intent_json():
    from src.services.intent_router import parse_intent_payload

    result = parse_intent_payload('{"action":"edit","scope":"document"}')
    assert result is not None
    assert result.action == "edit"
    assert result.scope == "document"


def test_imrad_template_adds_missing_sections():
    from src.services.template_latex import build_imrad_template

    minimal = r"\documentclass{article}\begin{document}\section{Introduction}Hi\end{document}"
    result = build_imrad_template(minimal)
    assert "\\begin{abstract}" in result
    assert "\\section{Methods}" in result
    assert "\\section{Results}" in result
    assert "\\section{Discussion}" in result
    assert "\\section{Conclusion}" in result
    assert "Hi" in result


def test_analyze_structure_flags_missing_methods():
    from src.services.parser.latex import analyze_structure, parse_latex_sections

    latex = r"""
\begin{abstract}Summary\end{abstract}
\section{Introduction}Intro text here with enough content to avoid length warning.
\section{Results}Results text here with enough content to avoid length warning.
\section{Discussion}Discussion text here with enough content.
\section{Conclusion}Conclusion text here with enough content.
"""
    sections = parse_latex_sections(latex)
    suggestions = analyze_structure(sections)
    missing = [s for s in suggestions if s.get("type") == "missing"]
    assert any(s.get("section") == "Methods" for s in missing)


def test_extract_cite_keys_capitalised_natbib_forms():
    latex = r"\Citet{alpha} argued \Citep[see][]{beta, gamma}; \Cite{delta} \Textcite{eps}"
    assert extract_cite_keys(latex) == ["alpha", "beta", "gamma", "delta", "eps"]


def test_parse_sections_keeps_nested_braces_in_titles():
    latex = r"\section{The \textbf{Big} Idea}Body.\section[Short]{Long \emph{title}}More."
    names = [s["name"] for s in parse_latex_sections(latex)]
    assert names == [r"The \textbf{Big} Idea", r"Long \emph{title}"]


def test_parse_sections_last_section_stops_before_bibliography_and_end_document():
    latex = (
        r"\begin{document}\section{Intro}Text.\section{Conclusion}Final words."
        "\n\\bibliographystyle{plain}\n\\bibliography{refs}\n\\end{document}"
    )
    last = parse_latex_sections(latex)[-1]
    assert last["name"] == "Conclusion"
    assert last["content"] == "Final words."


def test_parse_sections_last_section_without_bibliography_stops_at_end_document():
    latex = r"\begin{document}\section{Only}Body here.\end{document}"
    assert parse_latex_sections(latex)[-1]["content"] == "Body here."


def test_parse_sections_subsections_with_nested_braces():
    latex = r"\section{Methods}\subsection{Data \& \textit{setup}}x\subsection*{Model}y"
    assert parse_latex_sections(latex)[0]["subsections"] == [r"Data \& \textit{setup}", "Model"]


def test_parse_sections_stays_fast_on_unclosed_short_titles():
    import time

    hostile = "\\section[" * 20_000 + "\\subsection[" * 20_000 + " " * 20_000
    start = time.perf_counter()
    parse_latex_sections(hostile)
    assert time.perf_counter() - start < 1.0


def test_extract_cite_keys_stays_fast_on_hostile_command_names():
    import time

    start = time.perf_counter()
    extract_cite_keys("\\" + "cite" * 20_000)
    extract_cite_keys("\\cite" + "[x]" * 20_000)
    assert time.perf_counter() - start < 1.0
