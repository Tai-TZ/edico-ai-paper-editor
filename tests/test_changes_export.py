"""Marked-up copy of the paper against a saved version (latexdiff)."""

from __future__ import annotations

import stat

import pytest

from src.services import changes_export as ce

OLD = [
    {"path": "main.tex", "content": "\\documentclass{article}\n\\begin{document}\n\\input{intro}\n\\end{document}\n"},
    {"path": "intro.tex", "content": "We test one model.\n"},
]
NEW = [
    {"path": "main.tex", "content": "\\documentclass{article}\n\\begin{document}\n\\input{intro}\n\\end{document}\n"},
    {"path": "intro.tex", "content": "We test two models.\n"},
    {"path": "refs.bib", "content": "@article{a, title={A}}\n"},
]


def _fake_latexdiff(tmp_path, body: str) -> str:
    """A stand-in for latexdiff: a shell script with a fixed behaviour."""
    script = tmp_path / "latexdiff"
    script.write_text(f"#!/bin/sh\n{body}\n")
    script.chmod(script.stat().st_mode | stat.S_IEXEC)
    return str(script)


def test_commented_inputs_stay_comments():
    text = "a % \\input{old}\n\\input{new} % was \\include{x}\nprice 5\\% \\input{kept}"
    out = ce._disarm_commented_inputs(text)
    assert out == "a % input{old}\n\\input{new} % was include{x}\nprice 5\\% \\input{kept}"


def test_main_of_falls_back_to_the_documentclass_file():
    assert ce._main_of({"main.tex": "x"}, "main.tex") == "main.tex"
    assert ce._main_of({"a.tex": "text", "paper.tex": "\\documentclass{article}"}, "main.tex") == "paper.tex"


def test_unavailable_without_latexdiff(monkeypatch):
    monkeypatch.setattr(ce, "find_latexdiff", lambda: None)
    with pytest.raises(ce.ChangesError) as err:
        ce.marked_up_source(OLD, NEW, "main.tex")
    assert (err.value.status, err.value.code) == (503, "latexdiff_unavailable")


def test_no_changes_is_reported(monkeypatch):
    monkeypatch.setattr(ce, "find_latexdiff", lambda: "/bin/false")
    with pytest.raises(ce.ChangesError) as err:
        ce.marked_up_source(OLD, OLD, "main.tex")
    assert err.value.code == "no_changes"


def test_flattened_sides_reach_latexdiff(monkeypatch, tmp_path):
    # The fake prints both files it was given, so the test sees exactly what latexdiff would.
    exe = _fake_latexdiff(tmp_path, 'cat "$2"; echo "%%OLD"; cat "$3"; echo "%%ENC $1"')
    monkeypatch.setattr(ce, "find_latexdiff", lambda: exe)
    out = ce.marked_up_source(OLD, NEW, "main.tex")
    old_part, new_part = out.latex.split("%%OLD")
    assert "We test one model." in old_part and "\\input" not in old_part
    assert "We test two models." in new_part
    assert "%%ENC --encoding=utf8" in out.latex
    assert out.main_file == "main.tex"


def test_latexdiff_failure_is_a_clean_error(monkeypatch, tmp_path):
    monkeypatch.setattr(ce, "find_latexdiff", lambda: _fake_latexdiff(tmp_path, "echo boom >&2; exit 3"))
    with pytest.raises(ce.ChangesError) as err:
        ce.marked_up_source(OLD, NEW, "main.tex")
    assert (err.value.status, err.value.code) == (422, "latexdiff_failed")


def test_oversized_paper_is_refused(monkeypatch):
    monkeypatch.setattr(ce, "find_latexdiff", lambda: "/bin/false")
    monkeypatch.setattr(ce, "MAX_SIDE_CHARS", 10)
    with pytest.raises(ce.ChangesError) as err:
        ce.marked_up_source(OLD, NEW, "main.tex")
    assert (err.value.status, err.value.code) == (413, "changes_too_large")


def test_compile_request_uses_current_bib_and_figures_but_not_other_tex():
    source = ce.MarkedUpSource(latex="\\documentclass{article}\\begin{document}x\\end{document}", main_file="main.tex")
    assets = [{"name": "fig/plot.png", "dataUrl": "data:image/png;base64,iVBORw0KGgo="}, {"name": "", "dataUrl": "x"}]
    req = ce.compile_request(source, NEW, assets, "lualatex")
    assert [a.name for a in req.assets] == ["refs.bib", "fig/plot.png"]
    assert req.main_file == "main.tex" and req.compiler == "lualatex"
    assert ce.compile_request(source, NEW, [], "rm -rf").compiler == "auto"


def test_real_latexdiff_marks_up_and_compiles():
    """End to end with TeX Live's latexdiff and pdflatex (runs in the TeX Live job)."""
    from src.services import latex_compile as lc

    if not ce.find_latexdiff() or not lc.find_pdflatex():
        return
    out = ce.marked_up_source(OLD, NEW, "main.tex")
    assert "\\DIFadd" in out.latex and "\\DIFdel" in out.latex
    result = lc.compile_latex(ce.compile_request(out, NEW, [], "pdflatex"))
    assert result.success, (result.error, result.log[-3000:])
