"""What a paper can make the server do while it compiles: anyone may send one to ``/compile``."""

from __future__ import annotations

import os
import subprocess
import time

import pytest

from src.config import get_settings
from src.models.schemas import CompileRequest, CompileResponse
from src.services import latex_compile as lc

posix_only = pytest.mark.skipif(os.name == "nt", reason="process groups and ulimit")


# ─── LuaLaTeX ────────────────────────────────────────────────────────────────


def _has_engines(monkeypatch, *names: str) -> None:
    monkeypatch.setattr(lc, "find_tex_engine", lambda name: f"/usr/bin/{name}" if name in names else None)


def test_lualatex_is_off_unless_the_operator_turns_it_on(monkeypatch):
    _has_engines(monkeypatch, "pdflatex", "xelatex", "lualatex")
    unicode_math = "\\documentclass{article}\\usepackage{unicode-math}"
    assert lc.compile_status().engines.lualatex is None
    assert lc.detect_compiler(unicode_math, "auto") == "xelatex"

    monkeypatch.setattr(get_settings(), "compile_allow_lualatex", True)
    assert lc.compile_status().engines.lualatex == "/usr/bin/lualatex"
    assert lc.detect_compiler(unicode_math, "auto") == "lualatex"


def test_a_paper_set_to_lualatex_is_compiled_with_xelatex(monkeypatch):
    _has_engines(monkeypatch, "xelatex", "lualatex")
    used: list[str] = []

    def run(compiler, work_dir, main_file, **_kwargs):
        used.append(compiler)
        (work_dir / "main.pdf").write_bytes(b"%PDF-")
        return lc._TexRuns([], settled=False)

    monkeypatch.setattr(lc, "_run_compile", run)
    result = lc.compile_latex(CompileRequest(latex="\\documentclass{article}", compiler="lualatex"))
    assert result.success and used == ["xelatex"]
    assert "LuaLaTeX is switched off" in result.warning


@pytest.mark.skipif(not lc.find_tex_engine("lualatex"), reason="needs LuaLaTeX")
def test_why_lualatex_is_off(tmp_path):
    """Its Lua reads and writes outside the workspace whatever kpathsea says. If this ever fails, LuaTeX
    has become safe to run for anyone and ``compile_allow_lualatex`` can go."""
    outside = tmp_path / "outside"
    work_dir = tmp_path / "work"
    outside.mkdir()
    work_dir.mkdir()
    (outside / "secret").write_text("top-secret")
    # Before \\documentclass: nothing a package or a font does can stop it earlier.
    (work_dir / "main.tex").write_text(
        "\\directlua{"
        "local function try(name, action) "
        "local ok, result = pcall(action) "
        "texio.write_nl('PROBE ' .. name .. ' ' .. tostring(ok) .. ' ' .. tostring(result)) end "
        f"try('read', function() return io.open('{outside}/secret'):read('*a') end) "
        f"try('write', function() local f = io.open('{outside}/new', 'w') f:write('x') f:close() end) "
        "}\\documentclass{article}\\begin{document}x\\end{document}"
    )
    code, output = lc._run_tex_pass("lualatex", lc.find_tex_engine("lualatex"), work_dir, "main.tex")
    log = work_dir / "main.log"
    said = f"exit {code}\n{output[-3000:]}\n{log.read_text(errors='replace')[-3000:] if log.exists() else 'no log'}"
    assert "PROBE read true top-secret" in said, said
    assert (outside / "new").exists(), said


# ─── biber ───────────────────────────────────────────────────────────────────

BCF = """<?xml version="1.0" encoding="UTF-8"?>
<bcf:controlfile version="3.10" xmlns:bcf="https://sourceforge.net/projects/biblatex">
  <bcf:bibdata section="0">
    <bcf:datasource type="file" datatype="bibtex" glob="false">%s</bcf:datasource>
  </bcf:bibdata>
</bcf:controlfile>
"""


@pytest.mark.parametrize("name", ["refs.bib", "bib/refs.bib", "./refs.bib", "tài liệu.bib"])
def test_biber_reads_the_papers_own_files(tmp_path, name):
    (tmp_path / "main.bcf").write_text(BCF % name, encoding="utf-8")
    assert lc._source_outside_paper(tmp_path / "main.bcf") is None


@pytest.mark.parametrize(
    "name",
    [
        "http://169.254.169.254/latest/meta-data",
        "HTTPS://internal/x.bib",
        "ht<!-- -->tp://internal/x.bib",
        "&#104;ttp://internal/x.bib",
        "/etc/passwd",
        "../other/refs.bib",
        "~/refs.bib",
    ],
)
def test_biber_is_not_run_for_anything_else(monkeypatch, tmp_path, name):
    monkeypatch.setattr(lc, "find_biber", lambda: "/usr/bin/biber")
    monkeypatch.setattr(lc, "_run_subprocess", lambda *_a, **_k: pytest.fail("biber was run"))
    (tmp_path / "main.bcf").write_text(BCF % name, encoding="utf-8")
    code, log = lc._run_biber(tmp_path, "main")
    assert code == -1 and "is not a file of this paper" in log


@pytest.mark.parametrize(
    "control_file",
    [b"", b"not xml", b'<!DOCTYPE x [<!ENTITY e SYSTEM "file:///etc/passwd">]><x>&e;</x>', "<x/>".encode("utf-16")],
)
def test_biber_is_not_run_for_a_control_file_biblatex_did_not_write(tmp_path, control_file):
    (tmp_path / "main.bcf").write_bytes(control_file)
    assert lc._source_outside_paper(tmp_path / "main.bcf")


def test_biber_ignores_configuration_a_paper_wrote(monkeypatch, tmp_path):
    seen: list[list[str]] = []
    monkeypatch.setattr(lc, "find_biber", lambda: "/usr/bin/biber")
    monkeypatch.setattr(lc, "_run_subprocess", lambda cmd, *_a, **_k: (seen.append(cmd), (0, ""))[1])
    (tmp_path / "main.bcf").write_text(BCF % "refs.bib", encoding="utf-8")
    lc._run_biber(tmp_path, "main")
    assert seen == [["/usr/bin/biber", "--noconf", "main"]]


def test_latexmk_leaves_the_bibliography_to_us(monkeypatch, tmp_path):
    calls: list[str] = []
    monkeypatch.setattr(lc, "find_latexmk", lambda: "/usr/bin/latexmk")
    monkeypatch.setattr(lc, "find_bibtex", lambda: "/usr/bin/bibtex")

    def run(cmd, work_dir, **_kwargs):
        calls.append(os.path.basename(cmd[0]))
        if calls[-1] == "latexmk":
            assert "-bibtex-" in cmd
            (work_dir / "main.aux").write_text("\\citation{a}\n\\bibdata{refs}\n")
        return 0, ""

    monkeypatch.setattr(lc, "_run_subprocess", run)
    lc._run_compile("latex", tmp_path, "main.tex", mode="full", allow_package_install=False)
    assert calls == ["latexmk", "bibtex", "latexmk"]


# ─── Processes ───────────────────────────────────────────────────────────────


@posix_only
def test_a_timeout_stops_what_the_tool_started_too(tmp_path):
    # As latexmk does with TeX: the process we start waits for another one.
    script = "sleep 30 & echo $! > child; wait"
    with pytest.raises(subprocess.TimeoutExpired):
        lc._run_subprocess(["/bin/sh", "-c", script], tmp_path, timeout=1)
    child = int((tmp_path / "child").read_text())
    for _ in range(50):
        try:
            os.kill(child, 0)
        except ProcessLookupError:
            return
        time.sleep(0.02)
    pytest.fail("the child process is still running")


@posix_only
def test_a_tool_cannot_fill_the_disk(monkeypatch, tmp_path):
    monkeypatch.setattr(lc, "_MAX_WRITTEN_FILE_BYTES", 1024 * 1024)
    code, _ = lc._run_subprocess(["/bin/sh", "-c", "yes > endless"], tmp_path, timeout=20)
    assert code != 0
    # dash counts in blocks of 512 bytes, the bash of a Mac in 1024.
    assert (tmp_path / "endless").stat().st_size <= 2 * 1024 * 1024


@posix_only
def test_the_output_and_exit_code_of_a_tool_are_kept(tmp_path):
    assert lc._run_subprocess(["/bin/sh", "-c", "echo out; echo err >&2; exit 3"], tmp_path) == (3, "out\nerr\n")


def test_a_very_long_log_is_read_from_both_ends(monkeypatch, tmp_path):
    monkeypatch.setattr(lc, "_LOG_READ_BYTES", 10)
    (tmp_path / "main.log").write_text("first line" + "x" * 1000 + "last lines")
    assert lc._read_log(tmp_path / "main.log") == "first line\n[...]\nlast lines"
    (tmp_path / "main.log").write_text("a short log")
    assert lc._read_log(tmp_path / "main.log") == "a short log"


# ─── Caches and lookups ──────────────────────────────────────────────────────


def test_a_compiled_pdf_is_only_given_to_who_compiled_it(monkeypatch):
    _has_engines(monkeypatch, "pdflatex")
    runs: list[str] = []

    def run(_compiler, work_dir, _main_file, **_kwargs):
        runs.append("tex")
        (work_dir / "main.pdf").write_bytes(b"%%PDF- %d" % len(runs))
        return lc._TexRuns([], settled=True)

    monkeypatch.setattr(lc, "_run_compile", run)

    def compile_as(owner: str) -> CompileResponse:
        return lc.compile_latex(CompileRequest(latex="\\documentclass{article}", compiler="pdflatex"), owner_key=owner)

    first = compile_as("user:a")
    assert compile_as("user:a").pdf_base64 == first.pdf_base64 and len(runs) == 1
    assert compile_as("user:b").pdf_base64 != first.pdf_base64 and len(runs) == 2


@pytest.mark.parametrize("line", ["\n", "a b\n", "x\n"])
def test_a_synctex_lookup_stays_quick_on_a_hostile_request(line):
    latex = line * (2_000_000 // len(line))
    context = "a b " * 128  # as long as the request allows
    start = time.perf_counter()
    lc.resolve_synctex_line_from_request(None, "main", latex, 5, "", context)
    assert time.perf_counter() - start < 10


@pytest.mark.parametrize(
    "piece", ["\\input{", "\\bibliography{", "\\section[", "\\section{", " ", "\\textbf ", "\\usepackage{", "%"]
)
def test_reading_the_source_stays_quick_on_hostile_input(tmp_path, piece):
    latex = piece * (500_000 // len(piece)) + "\\textbf{Introduction} In "
    start = time.perf_counter()
    prepared, _ = lc._prepare_latex_source(latex, tmp_path, set())
    lc._collect_all_tex_sources(prepared, tmp_path, "main.tex")
    lc._extract_bib_files(prepared)
    assert time.perf_counter() - start < 10
