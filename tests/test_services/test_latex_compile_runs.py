"""How often TeX runs for one compile, and what a compile leaves behind for the next one."""

from __future__ import annotations

import base64
import io
import re
import shutil
import threading
import time
from pathlib import Path

import pytest

from src.models.schemas import CompileAssetFile, CompileRequest, CompileResponse
from src.services import latex_compile as lc

BIB = "@article{%s, author={A. Author}, title={One}, journal={J}, year={2020}}\n"


@pytest.fixture(autouse=True)
def _clear_compile_workspaces():
    yield
    with lc._workspace_lock:
        for workspace in lc._workspaces.values():
            shutil.rmtree(workspace.path, ignore_errors=True)
        lc._workspaces.clear()
    with lc._pdf_cache_lock:
        lc._pdf_cache.clear()


def _asset(name: str, content: str | bytes) -> CompileAssetFile:
    data = content.encode() if isinstance(content, str) else content
    return CompileAssetFile(name=name, content_base64=base64.b64encode(data).decode())


def _compile(body: str, *, preamble: str = "", mode: str = "full", assets: dict[str, str | bytes] | None = None):
    return lc.compile_latex(
        CompileRequest(
            latex=f"\\documentclass{{article}}\n{preamble}\n\\begin{{document}}\n{body}\n\\end{{document}}\n",
            compiler="pdflatex",
            cache_id="paper",
            mode=mode,
            assets=[_asset(name, content) for name, content in (assets or {}).items()],
        )
    )


def _pdf(result: CompileResponse) -> str:
    assert result.success, result.error
    return base64.b64decode(result.pdf_base64).decode()


def _workspace() -> Path:
    (workspace,) = lc._workspaces.values()
    return workspace.path


class FakeTex:
    """TeX and BibTeX reduced to what one run reads from the run before it.

    The "PDF" shows what every reference and citation printed, so a number that is still missing or
    stale can be seen in it.
    """

    def __init__(self, monkeypatch: pytest.MonkeyPatch):
        self.calls: list[str] = []
        self.bibtex_code = 0
        monkeypatch.setattr(lc, "find_tex_engine", lambda _compiler: "pdflatex")
        monkeypatch.setattr(lc, "_is_miktex", lambda: False)
        monkeypatch.setattr(lc, "_run_tex_pass", self.tex)
        monkeypatch.setattr(lc, "_run_bibtex", self.bibtex)

    def tex(self, _compiler, _engine, work_dir: Path, main_file: str, **_kwargs) -> tuple[int, str]:
        self.calls.append("tex")
        source = (work_dir / main_file).read_text(encoding="utf-8")
        aux_file, bbl_file, log_file = (work_dir / f"main.{suffix}" for suffix in ("aux", "bbl", "log"))
        if "\\brokenpreamble" in source:
            log_file.write_text("main.tex:2: Undefined control sequence.\n", encoding="utf-8")
            return 1, ""
        old_aux = aux_file.read_text(encoding="utf-8") if aux_file.is_file() else ""
        bbl = bbl_file.read_text(encoding="utf-8") if bbl_file.is_file() else ""
        log_file.write_text("(./main.aux)\n" if old_aux else "No file main.aux.\n", encoding="utf-8")
        if "\\input{missing}" in source or "\\poison" in bbl:
            with log_file.open("a", encoding="utf-8") as log:
                log.write("! Emergency stop.\n")
            return 1, ""

        numbers = dict(re.findall(r"\\(?:newlabel|bibcite)\{(\w+)\}\{(\d+)\}", old_aux))
        text = re.sub(r"\\(?:ref|cite)\{(\w+)\}", lambda m: numbers.get(m.group(1), "??"), source)
        aux = ["\\relax", *(f"\\citation{{{key}}}" for key in re.findall(r"\\cite\{(\w+)\}", source))]
        aux += [f"\\newlabel{{{name}}}{{{i}}}" for i, name in enumerate(re.findall(r"\\label\{(\w+)\}", source), 1)]
        if "\\unstable" in source:
            aux.append(f"\\newlabel{{turn}}{{{len(self.calls)}}}")
        if "\\bibliography{refs}" in source:
            aux += ["\\bibstyle{plain}", "\\bibdata{refs}"]
            aux += [f"\\bibcite{{{key}}}{{{i}}}" for i, key in enumerate(re.findall(r"\\bibitem\{(\w+)\}", bbl), 1)]
        aux_file.write_text("\n".join(aux), encoding="utf-8")
        (work_dir / "main.pdf").write_text(f"%PDF {text}", encoding="utf-8")
        (work_dir / "main.synctex.gz").write_bytes(b"synctex")
        return 0, ""

    def bibtex(self, work_dir: Path, jobname: str, **_kwargs) -> tuple[int, str]:
        self.calls.append("bibtex")
        aux = (work_dir / f"{jobname}.aux").read_text(encoding="utf-8")
        keys = sorted(set(re.findall(r"\\citation\{(\w+)\}", aux)))
        (work_dir / f"{jobname}.bbl").write_text("\n".join(f"\\bibitem{{{key}}}" for key in keys), encoding="utf-8")
        message = "Warning--empty year in smith\n"
        (work_dir / f"{jobname}.blg").write_text(message, encoding="utf-8")
        return self.bibtex_code, message


@pytest.fixture
def tex(monkeypatch) -> FakeTex:
    return FakeTex(monkeypatch)


CITED = "See \\ref{b} and \\cite{smith}. \\label{a} \\label{b} \\bibliography{refs}"
REFS = {"refs.bib": BIB % "smith" + BIB % "jones"}


def test_first_compile_runs_until_references_and_citations_are_there(tex):
    pdf = _pdf(_compile(CITED, assets=REFS))
    assert tex.calls == ["tex", "bibtex", "tex", "tex"]
    assert "See 2 and 1." in pdf


@pytest.mark.parametrize("mode", ["full", "fast"])
def test_a_text_edit_takes_one_run(tex, mode):
    _compile(CITED, assets=REFS, mode=mode)
    tex.calls.clear()
    result = _compile(CITED + " More words.", assets=REFS, mode=mode)
    assert tex.calls == ["tex"]
    assert "See 2 and 1." in _pdf(result)
    # BibTeX did not run, and what it said about the .bib file is still true.
    assert "Warning--empty year in smith" in result.log


def test_a_new_citation_makes_the_bibliography_again(tex):
    _compile(CITED, assets=REFS)
    tex.calls.clear()
    pdf = _pdf(_compile(CITED.replace("See", "See \\cite{jones},"), assets=REFS))
    assert tex.calls == ["tex", "bibtex", "tex", "tex"]
    assert "See 1, 2 and 2." in pdf


def test_citing_a_paper_again_does_not(tex):
    _compile(CITED, assets=REFS)
    tex.calls.clear()
    _compile(CITED + " \\cite{smith}", assets=REFS)
    assert tex.calls == ["tex"]


def test_an_edited_bib_file_makes_the_bibliography_again(tex):
    _compile(CITED, assets=REFS)
    tex.calls.clear()
    _compile(CITED, assets={"refs.bib": REFS["refs.bib"].replace("2020", "2021")})
    # The .bbl comes out the same here, so the run before it was already the final one.
    assert tex.calls == ["tex", "bibtex"]


def test_bibtex_runs_again_after_an_error(tex):
    tex.bibtex_code = 2
    _compile(CITED, assets=REFS)
    tex.calls.clear()
    _compile(CITED + " More words.", assets=REFS)
    assert tex.calls == ["tex", "bibtex"]


def test_a_label_that_does_not_exist_does_not_cost_extra_runs(tex):
    pdf = _pdf(_compile("\\label{a} \\ref{nowhere}"))
    assert tex.calls == ["tex", "tex"]
    assert "??" in pdf


@pytest.mark.parametrize(("mode", "runs"), [("full", 5), ("fast", 3)])
def test_a_paper_that_never_settles_stops_and_is_not_cached(tex, mode, runs):
    assert _compile("\\unstable", mode=mode).success
    assert tex.calls == ["tex"] * runs
    assert _compile("\\unstable", mode=mode).success
    assert len(tex.calls) == 2 * runs


def test_stops_while_there_is_time_to_answer(tex, monkeypatch):
    monkeypatch.setattr(lc, "_compile_time_left", lambda: 0)
    assert "??" in _pdf(_compile("\\label{a} \\ref{a}"))
    assert tex.calls == ["tex"]


def test_a_settled_preview_answers_a_full_compile(tex):
    preview = _compile(CITED, assets=REFS, mode="fast")
    assert preview.synctex_base64
    tex.calls.clear()
    assert _compile(CITED, assets=REFS, mode="full").pdf_base64 == preview.pdf_base64
    assert tex.calls == []


def test_a_failed_compile_leaves_the_workspace_as_it_was(tex):
    _compile(CITED, assets=REFS)
    before = {path.name: path.read_bytes() for path in _workspace().glob("main.*") if path.suffix != ".tex"}
    tex.calls.clear()

    broken = _compile(CITED + " \\input{missing}", assets=REFS)
    assert broken.success is False
    assert not broken.pdf_base64
    assert "Emergency stop" in broken.log
    # Once with the files of the last compile, once without them in case they were the reason.
    assert tex.calls == ["tex", "tex"]
    after = {path.name: path.read_bytes() for path in _workspace().glob("main.*") if path.suffix != ".tex"}
    assert after == before

    tex.calls.clear()
    assert "See 2 and 1." in _pdf(_compile(CITED + " Fixed.", assets=REFS))
    assert tex.calls == ["tex"]


def test_an_error_before_the_old_files_are_read_is_not_tried_twice(tex):
    _compile("Hello")
    tex.calls.clear()
    assert _compile("Hello", preamble="\\brokenpreamble").success is False
    assert tex.calls == ["tex"]


def test_files_of_an_earlier_compile_cannot_break_the_paper(tex):
    _compile(CITED, assets=REFS)
    (_workspace() / "main.bbl").write_text("\\poison", encoding="utf-8")
    assert "See 2 and 1." in _pdf(_compile(CITED + " More words.", assets=REFS))


def test_a_new_version_of_a_figure_in_a_folder_is_used(tex):
    body = "\\includegraphics{plot}"
    _compile(body, assets={"figures/plot.pdf": b"%PDF old"})
    tex.calls.clear()
    _compile(body, assets={"figures/plot.pdf": b"%PDF new"})
    assert tex.calls == ["tex"]
    assert (_workspace() / "plot.pdf").read_bytes() == b"%PDF new"


def test_a_figure_named_like_the_output_does_not_replace_it(tex):
    result = _compile("\\includegraphics{figures/main}", assets={"figures/main.pdf": b"%PDF figure"})
    assert "%PDF \\documentclass" in _pdf(result)


def test_a_file_in_a_folder_does_not_replace_one_in_the_root(tex):
    _compile("Hi", assets={"refs.bib": BIB % "root", "old/refs.bib": BIB % "old"})
    assert "root" in (_workspace() / "refs.bib").read_text(encoding="utf-8")


def test_two_compiles_of_one_paper_do_not_overlap(tex, monkeypatch):
    running = threading.Lock()

    def slow_tex(*args, **kwargs):
        assert running.acquire(blocking=False), "two TeX runs in one workspace at the same time"
        try:
            time.sleep(0.05)
            return tex.tex(*args, **kwargs)
        finally:
            running.release()

    monkeypatch.setattr(lc, "_run_tex_pass", slow_tex)
    results: list[CompileResponse] = []
    threads = [threading.Thread(target=lambda: results.append(_compile("\\label{a} \\ref{a}"))) for _ in range(3)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    assert ["\\label{a} 1" in _pdf(result) for result in results] == [True] * 3
    assert tex.calls == ["tex", "tex"]  # the other two waited and got the same PDF
    assert not lc._compile_locks


def test_waiting_for_another_compile_ends_with_the_time_budget(tex, monkeypatch):
    monkeypatch.setattr(lc, "_compile_time_left", lambda: 0.01)
    with lc._only_compile_in(lc._workspace_cache_key("paper", lc._assets_fingerprint([]), "")):
        with pytest.raises(lc.CompileBudgetExceededError):
            _compile("Hello")


def test_only_what_the_next_run_uses_counts_in_an_aux_file():
    aux = b"""\\relax
\\citation{smith}
\\bibstyle{plain}
\\bibdata{refs}
\\@writefile{toc}{\\contentsline {section}{One}{1}{}}
\\newlabel{a}{{1}{1}}
\\@setckpt{one}{
\\setcounter{page}{3}
}
\\bibcite{smith}{1}
\\gdef \\@abspage@last{3}
"""
    assert lc._aux_read_back(aux).splitlines() == [
        b"\\newlabel{a}{{1}{1}}",
        b"\\bibcite{smith}{1}",
        b"\\gdef \\@abspage@last{3}",
    ]


# The rest needs a real TeX: the "LaTeX" workflow runs it, elsewhere it is skipped.
needs_tex = pytest.mark.skipif(not lc.find_pdflatex(), reason="needs TeX Live")

FILLER = "The quick measurement of each sample shows a steady change over time. " * 40
SECTIONS = "\n".join(
    f"\\section{{Part {i}}}\\label{{s{i}}} See Section~\\ref{{s{(i + 1) % 6}}} on page~\\pageref{{s{(i + 2) % 6}}} "
    f"and \\cite{{k{i % 3}}}.\n\n{FILLER}\n"
    for i in range(6)
)
REAL_REFS = {"refs.bib": "".join(BIB % f"k{i}" for i in range(4))}
# Each ends with its references on a new page, so a few more words after them never need another page.
REAL_PAPERS = {
    "bibtex": (
        "",
        "\\tableofcontents\n" + SECTIONS + "\\clearpage\\bibliographystyle{plain}\\bibliography{refs}",
        REAL_REFS,
    ),
    "biber": (
        "\\usepackage{biblatex}\\addbibresource{refs.bib}\\usepackage{hyperref}",
        SECTIONS + "\\clearpage\\printbibliography",
        REAL_REFS,
    ),
    "included files": (
        "\\usepackage[numbers]{natbib}",
        "\\tableofcontents\\include{parts/one}\\include{parts/two}\n\\bibliographystyle{plainnat}\\bibliography{refs}",
        {**REAL_REFS, "parts/one.tex": SECTIONS, "parts/two.tex": "\\section{Last} \\citet{k3}, page \\pageref{s4}."},
    ),
}


@pytest.fixture
def real_runs(monkeypatch) -> list[str]:
    """The programs that ran; dates are fixed, so the same input gives the same bytes."""
    runs: list[str] = []
    run_subprocess, tex_env = lc._run_subprocess, lc._tex_subprocess_env

    def recorded(cmd, *args, **kwargs):
        runs.append(Path(cmd[0]).name)
        return run_subprocess(cmd, *args, **kwargs)

    fixed_dates = {"SOURCE_DATE_EPOCH": "1700000000", "FORCE_SOURCE_DATE": "1"}
    monkeypatch.setattr(lc, "_run_subprocess", recorded)
    monkeypatch.setattr(lc, "_tex_subprocess_env", lambda **kwargs: tex_env(**kwargs) | fixed_dates)
    return runs


def _assert_final(result: CompileResponse) -> None:
    """One more TeX run would print exactly the same."""
    assert result.success, result.error
    engine = lc.find_tex_engine("pdflatex")
    lc._run_tex_pass("pdflatex", engine, _workspace(), "main.tex")
    assert (_workspace() / "main.pdf").read_bytes() == base64.b64decode(result.pdf_base64)


@needs_tex
@pytest.mark.parametrize("paper", REAL_PAPERS)
def test_real_tex_stops_at_the_run_that_changes_nothing(real_runs, paper):
    import pdfplumber

    preamble, body, assets = REAL_PAPERS[paper]
    first = _compile(body, preamble=preamble, assets=assets)
    _assert_final(first)
    with pdfplumber.open(io.BytesIO(base64.b64decode(first.pdf_base64))) as pdf:
        text = "\n".join(page.extract_text() for page in pdf.pages)
    assert "??" not in text and "[?]" not in text

    real_runs.clear()
    edited = _compile(body + "\nA few more words.", preamble=preamble, assets=assets)
    assert real_runs == ["pdflatex"]
    assert edited.synctex_base64
    _assert_final(edited)

    _assert_final(_compile(f"{FILLER * 3}\n\n{body}", preamble=preamble, assets=assets))


@needs_tex
def test_real_tex_runs_again_when_only_the_number_of_pages_changed(real_runs):
    """LaTeX writes how many pages there were for the next run, and a paper may print it."""
    one_page = "Page 1 of \\PreviousTotalPages."
    _assert_final(_compile(one_page))

    real_runs.clear()
    two_pages = _compile(one_page + "\\clearpage Page 2.")
    assert real_runs == ["pdflatex", "pdflatex"]
    _assert_final(two_pages)


@needs_tex
def test_real_tex_recovers_when_the_paper_changes_its_bibliography_package(real_runs):
    preamble, body, assets = REAL_PAPERS["biber"]
    assert _compile(body, preamble=preamble, assets=assets).success
    _, body, assets = REAL_PAPERS["bibtex"]
    _assert_final(_compile(body, assets=assets))


@needs_tex
def test_real_tex_shows_the_figures_the_editor_writes():
    """The text of `insertFigures` in `frontend/src/lib/figure-insert.ts`, for each kind of file it uses."""
    import pdfplumber
    from PIL import Image

    names = ["Bieu-do_1.png", "photo.jpg", "chart.pdf"]
    assets: dict[str, str | bytes] = {}
    figures = []
    for name in names:
        content = io.BytesIO()
        kind = {"jpg": "JPEG"}.get(name[-3:], name[-3:].upper())
        Image.new("RGB", (80, 160), "navy").save(content, kind)
        assets[f"figures/{name}"] = content.getvalue()
        figures.append(
            "\\begin{figure}[htbp]\n"
            "  \\centering\n"
            f"  \\includegraphics[width=0.5\\linewidth]{{figures/{name}}}\n"
            "  \\caption{}\n"
            f"  \\label{{fig:{name[:-4]}}}\n"
            "\\end{figure}"
        )
    text = "See " + ", ".join(f"\\ref{{fig:{name[:-4]}}}" for name in names) + "."

    result = _compile("\n\n".join([text, *figures]), preamble="\\usepackage{graphicx}", assets=assets)

    assert result.success, result.error
    with pdfplumber.open(io.BytesIO(base64.b64decode(result.pdf_base64))) as pdf:
        assert "See 1, 2, 3." in pdf.pages[0].extract_text()
        images = [image for page in pdf.pages for image in page.images]
        column = 345  # points, in an article on letter paper at 10pt
        assert [round(image["width"] / column, 1) for image in images] == [0.5, 0.5, 0.5]
