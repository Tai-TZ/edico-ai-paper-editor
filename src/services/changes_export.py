"""A marked-up copy of the paper showing what changed since a saved version (latexdiff).

Journals ask for one with every revision ("a version with changes highlighted"). Both sides are
flattened (every ``\\input`` / ``\\include`` inlined) so one ``.tex`` holds the whole diff, then
``latexdiff`` writes the marked-up source: deleted text struck through in red, new text underlined
in blue. Compiling it uses the paper's current figures, ``.bib`` and style files, so the PDF looks
like the paper does now.

``latexdiff`` is a Perl script from TeX Live (Debian package ``latexdiff``). It only reads the two
files it is given and writes to stdout; it runs with a time limit in a throwaway directory.
"""

from __future__ import annotations

import base64
import logging
import os
import re
import shutil
import subprocess
import tempfile
from dataclasses import dataclass, field

from src.models.schemas import CompileAssetFile, CompileRequest
from src.services.docx_export import expand_inputs

logger = logging.getLogger(__name__)

LATEXDIFF_TIMEOUT_SEC = 60
# Each flattened side, and the marked-up result (the compile endpoint takes up to 500 000 chars).
MAX_SIDE_CHARS = 400_000
MAX_OUTPUT_CHARS = 500_000
_DOCUMENTCLASS_RE = re.compile(r"^[ \t]{0,40}\\documentclass", re.MULTILINE)


class ChangesError(Exception):
    def __init__(self, status: int, code: str) -> None:
        super().__init__(code)
        self.status = status
        self.code = code


@dataclass
class MarkedUpSource:
    latex: str
    main_file: str
    warnings: list[str] = field(default_factory=list)


def find_latexdiff() -> str | None:
    return shutil.which("latexdiff")


def _main_of(files: dict[str, str], preferred: str) -> str:
    """The version's main file: the current one when it existed then, else the file with
    ``\\documentclass``."""
    if preferred in files:
        return preferred
    return next((path for path, text in files.items() if _DOCUMENTCLASS_RE.search(text)), preferred)


def _disarm_commented_inputs(text: str) -> str:
    """``% \\input{old}`` stays a comment: inlining that file would uncomment all but its first line."""
    out: list[str] = []
    for line in text.split("\n"):
        cut = next((i for i, ch in enumerate(line) if ch == "%" and (i == 0 or line[i - 1] != "\\")), -1)
        if cut >= 0 and "\\in" in line[cut:]:
            line = line[:cut] + line[cut:].replace("\\input", "input").replace("\\include", "include")
        out.append(line)
    return "\n".join(out)


def _flatten(files: dict[str, str], main: str, warnings: list[str]) -> str:
    text = expand_inputs({path: _disarm_commented_inputs(body) for path, body in files.items()}, main, warnings)
    if len(text) > MAX_SIDE_CHARS:
        raise ChangesError(413, "changes_too_large")
    return text


def marked_up_source(
    old_files: list[dict[str, str]], new_files: list[dict[str, str]], main_file: str
) -> MarkedUpSource:
    """The current paper (``new_files``) marked up against a saved version (``old_files``)."""
    exe = find_latexdiff()
    if not exe:
        raise ChangesError(503, "latexdiff_unavailable")
    old = {item["path"]: item["content"] for item in old_files}
    new = {item["path"]: item["content"] for item in new_files}
    warnings: list[str] = []
    old_text = _flatten(old, _main_of(old, main_file), [])
    new_text = _flatten(new, main_file, warnings)
    if old_text == new_text:
        raise ChangesError(422, "no_changes")

    with tempfile.TemporaryDirectory(prefix="edico-latexdiff-") as tmp:
        for name, text in (("old.tex", old_text), ("new.tex", new_text)):
            with open(os.path.join(tmp, name), "w", encoding="utf-8") as handle:
                handle.write(text)
        try:
            proc = subprocess.run(
                [exe, "--encoding=utf8", "old.tex", "new.tex"],
                cwd=tmp,
                capture_output=True,
                timeout=LATEXDIFF_TIMEOUT_SEC,
                env={"PATH": os.environ.get("PATH", ""), "HOME": tmp, "LANG": "C.UTF-8"},
                check=False,
            )
        except subprocess.TimeoutExpired as e:
            raise ChangesError(504, "latexdiff_timeout") from e
    latex = proc.stdout.decode("utf-8", errors="replace")
    if proc.returncode != 0 or "\\begin{document}" not in latex:
        logger.warning("latexdiff failed (%s): %s", proc.returncode, proc.stderr.decode("utf-8", "replace")[-2000:])
        raise ChangesError(422, "latexdiff_failed")
    if len(latex) > MAX_OUTPUT_CHARS:
        raise ChangesError(413, "changes_too_large")
    return MarkedUpSource(latex=latex, main_file=main_file, warnings=warnings)


def compile_request(
    source: MarkedUpSource, files: list[dict[str, str]], assets: list[dict], compiler: str
) -> CompileRequest:
    """Compile the marked-up main file next to the paper's other files as they are now (``.bib``,
    styles, figures). The other ``.tex`` files are left out: the marked-up file already holds them."""
    extra: list[CompileAssetFile] = []
    for item in files:
        path = item["path"]
        if path == source.main_file or path.lower().endswith(".tex"):
            continue
        extra.append(
            CompileAssetFile(name=path, content_base64=base64.b64encode(item["content"].encode("utf-8")).decode())
        )
    for asset in assets or []:
        if not isinstance(asset, dict):
            continue
        name = str(asset.get("name") or "").replace("\\", "/").lstrip("./")
        data = asset.get("dataUrl") or asset.get("data_url")
        if name and isinstance(data, str) and data.strip():
            extra.append(CompileAssetFile(name=name, content_base64=data))
    engine = compiler if compiler in {"auto", "pdflatex", "xelatex", "lualatex", "latex"} else "auto"
    return CompileRequest(latex=source.latex, main_file=source.main_file, compiler=engine, assets=extra)
