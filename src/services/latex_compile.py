from __future__ import annotations

import asyncio
import base64
import filecmp
import hashlib
import logging
import math
import os
import re
import shutil
import signal
import subprocess
import tempfile
import threading
import time
from collections.abc import Callable, Iterator
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager, suppress
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path, PurePosixPath
from typing import BinaryIO, Literal, NamedTuple
from weakref import WeakValueDictionary
from xml.etree import ElementTree

from src.config import get_settings
from src.models.schemas import (
    CompileAssetFile,
    CompileEnginesInfo,
    CompileRequest,
    CompileResponse,
    CompileStatusResponse,
)
from src.services.parser.latex import extract_cite_keys

logger = logging.getLogger(__name__)

_PROJECT_ROOT = Path(__file__).resolve().parents[2]
_LATEX_STUB_DIRS = (_PROJECT_ROOT / "frontend" / "public" / "latex-stubs",)
_STUB_FILES = ("IEEEtran.cls", "IEEEtran.bst", "tikz-cd.sty")
_LATEX_SUPPORT_SUFFIXES = {".cls", ".bst", ".sty", ".bib"}
_TEX_SUFFIXES = {".tex", ".latex"}
_IMAGE_EXTENSIONS = (".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".pdf", ".eps")
_COPIED_SUFFIXES = _LATEX_SUPPORT_SUFFIXES | set(_IMAGE_EXTENSIONS)
_COMPILER_NAMES = ("pdflatex", "xelatex", "lualatex", "latex")
LatexCompiler = Literal["auto", "pdflatex", "xelatex", "lualatex", "latex"]
_USEPACKAGE_RE = re.compile(r"\\usepackage(?:\[[^\]]{0,2000}\])?\{([^}]{1,2000})\}")

# Custom Overleaf/journal classes → IEEE conference fallback when .cls is missing.
_DOCUMENTCLASS_FALLBACKS: dict[str, str] = {
    "RevDigMatEduInt": r"\documentclass[conference]{IEEEtran}",
    "revdigmateduint": r"\documentclass[conference]{IEEEtran}",
}
_WINDOWS_MIKTEX_BIN = (
    Path(r"C:\Program Files\MiKTeX\miktex\bin\x64"),
    Path(r"C:\Program Files (x86)\MiKTeX\miktex\bin"),
    Path.home() / "AppData" / "Local" / "Programs" / "MiKTeX" / "miktex" / "bin" / "x64",
)
_LOG_LIMIT = 200_000
# A paper can make TeX print without end: how much of a log is read, and how large any file may grow.
_LOG_READ_BYTES = 2_000_000
_MAX_WRITTEN_FILE_BYTES = 256 * 1024 * 1024
MAX_BBL_CHARS = 2_000_000
_WORKSPACE_TTL_SEC = 2 * 60 * 60
_WORKSPACE_MAX = 24
_PDF_CACHE_TTL_SEC = 30 * 60
_PDF_CACHE_MAX = 32
_LATEX_INTERACTION = "batchmode"
# Errors as "file.tex:12: message" rather than "! message": the editor lists them with a link to the
# line, and in a multi-file paper the line number alone does not say which file.
_FILE_LINE_ERROR = "-file-line-error"
_LOCATED_ERROR_RE = re.compile(r"^(?:\./)?[^\s:][^:]{0,300}\.[A-Za-z]{1,8}:\d{1,7}: \S")
# How often TeX may run in one compile. It normally stops well before that, as soon as a run leaves
# everything the next one would read as it was: once after an edit that moves no label or citation,
# three times for a first compile with a bibliography.
_MAX_TEX_RUNS = {"full": 5, "fast": 3}
# Digest of what BibTeX or biber read when they wrote the .bbl in the workspace.
_BIBLIOGRAPHY_KEY_FILE = ".edico-bibliography-key"
# Files no TeX run reads from the one before: what TeX only writes, and figures and fonts it only reads.
_NOT_READ_BACK_SUFFIXES = (
    ".pdf",
    ".log",
    ".dvi",
    ".xdv",
    ".synctex.gz",
    ".synctex(busy)",
    ".fls",
    ".fdb_latexmk",
    ".blg",
    ".bcf",
    ".run.xml",
    ".png",
    ".jpg",
    ".jpeg",
    ".gif",
    ".webp",
    ".svg",
    ".eps",
    ".ttf",
    ".otf",
    _BIBLIOGRAPHY_KEY_FILE,
)
# Lines of an .aux file that change nothing for the next TeX run: these three are for BibTeX, and the
# run that wrote \@writefile lines also copied them to the .toc, .lof, ... (compared themselves).
_BIBTEX_AUX_LINES = (b"\\citation{", b"\\bibdata{", b"\\bibstyle{")
_AUX_LINES_NOT_READ_BACK = (*_BIBTEX_AUX_LINES, b"\\@writefile{", b"\\relax")


class AssetResyncRequiredError(Exception):
    """Raised when hash-only assets are missing or stale in the compile workspace."""

    def __init__(self, names: list[str]):
        self.names = names
        super().__init__(f"ASSET_RESYNC_REQUIRED:{','.join(names)}")


class CompileBudgetExceededError(Exception):
    """Raised when a compile exceeds the configured wall-clock budget."""


class UnsafeMainFileError(ValueError):
    """Raised when main_file would resolve outside the compile workspace."""


@dataclass
class _CachedWorkspace:
    path: Path
    last_used: float


_workspaces: dict[str, _CachedWorkspace] = {}
# One compile at a time per workspace, by workspace key; a lock lives as long as a compile holds it.
_compile_locks: WeakValueDictionary[str, threading.Lock] = WeakValueDictionary()
_workspace_lock = threading.Lock()
_pdf_cache: dict[str, tuple[CompileResponse, float]] = {}
_pdf_cache_lock = threading.Lock()


def _find_executable(name: str) -> str | None:
    found = shutil.which(name)
    if found:
        return found
    for bin_dir in _WINDOWS_MIKTEX_BIN:
        candidate = bin_dir / f"{name}.exe"
        if candidate.is_file():
            return str(candidate)
    return None


def find_pdflatex() -> str | None:
    return _find_executable("pdflatex")


def find_bibtex() -> str | None:
    return _find_executable("bibtex")


def find_compiler_engine(compiler: str) -> str | None:
    """The engine for ``compiler``, when this server may run it.

    LuaLaTeX cannot open its own fonts under ``openin_any=p``, so it needs a run in which the paper can read
    every file the server can (and before TeX Live 2024, its Lua can write them too). ``/compile`` takes
    papers from anyone, so it stays off unless the operator turns it on.
    """
    if compiler == "lualatex" and not get_settings().compile_allow_lualatex:
        return None
    return find_tex_engine(compiler)


def find_biber() -> str | None:
    return _find_executable("biber")


def find_latexmk() -> str | None:
    return _find_executable("latexmk")


def find_tex_engine(compiler: str) -> str | None:
    if compiler not in _COMPILER_NAMES:
        return None
    return _find_executable(compiler)


def _engines_info() -> CompileEnginesInfo:
    return CompileEnginesInfo(
        pdflatex=find_pdflatex(),
        xelatex=find_tex_engine("xelatex"),
        lualatex=find_compiler_engine("lualatex"),
        latex=find_tex_engine("latex"),
        latexmk=find_latexmk(),
        biber=find_biber(),
        bibtex=find_bibtex(),
    )


def compile_status() -> CompileStatusResponse:
    engines = _engines_info()
    primary = engines.pdflatex or engines.xelatex or engines.lualatex
    return CompileStatusResponse(
        available=primary is not None,
        engine=primary,
        engines=engines,
    )


def _on_same_lines(match: re.Match[str], replacement: str) -> str:
    """`replacement`, on as many lines as the text it replaces. TeX errors and SyncTeX name lines of the
    text TeX reads, and people look for them in their own file."""
    return replacement + "\n" * (match.group(0).count("\n") - replacement.count("\n"))


def _loaded_packages(latex: str) -> set[str]:
    lists = _USEPACKAGE_RE.findall(_strip_latex_comments(latex))
    return {name.strip() for names in lists for name in names.split(",")}


def detect_compiler(latex: str, requested: LatexCompiler) -> str:
    if requested != "auto":
        return requested
    packages = _loaded_packages(latex)
    if "fontspec" in packages or "\\setmainfont" in latex or "\\setmainlanguage" in latex:
        if find_tex_engine("xelatex"):
            return "xelatex"
        if find_compiler_engine("lualatex"):
            return "lualatex"
    if "polyglossia" in packages and find_tex_engine("xelatex"):
        return "xelatex"
    if "unicode-math" in packages:
        if find_compiler_engine("lualatex"):
            return "lualatex"
        if find_tex_engine("xelatex"):
            return "xelatex"
    return "pdflatex"


def uses_biblatex(latex: str) -> bool:
    lowered = latex.lower()
    return "biblatex" in lowered or "\\addbibresource" in lowered


def _decode_asset_payload(content_base64: str) -> bytes:
    payload = content_base64.strip()
    if "," in payload and payload.startswith("data:"):
        payload = payload.split(",", 1)[1]
    return base64.b64decode(payload)


# Files that tools in the compile chain read as configuration (latexmk runs its rc files as Perl;
# kpathsea and biber read .cnf / biber.conf from the working directory). Never written from assets.
_CONFIG_ASSET_NAMES = frozenset({"latexmkrc", "biber.conf", "texmf.cnf", "mktex.cnf"})


def _safe_asset_path(name: str) -> Path | None:
    normalized = name.replace("\\", "/").lstrip("/")
    # ":" covers Windows drive letters (C:/x) and NTFS alternate streams (a.png:x), which
    # pathlib would resolve outside the workspace.
    if not normalized or ":" in normalized:
        return None
    parts = normalized.split("/")
    # Hidden files and folders (.latexmkrc, .git/...) are never part of a paper; ".." escapes.
    if any(part.startswith(".") for part in parts):
        return None
    base = parts[-1].lower()
    if base in _CONFIG_ASSET_NAMES or base.endswith(".cnf"):
        return None
    return Path(normalized)


def _extract_document_class(latex: str) -> str | None:
    match = re.search(r"\\documentclass\s*(?:\[[^\]]{0,2000}\]\s*)?\{([^}]{1,500})\}", latex)
    if not match:
        return None
    cls_name = match.group(1).strip()
    return Path(cls_name.replace("\\", "/")).name or None


def _is_usable_cls_file(cls_path: Path) -> bool:
    if not cls_path.is_file():
        return False
    try:
        if cls_path.stat().st_size < 32:
            return False
        content = cls_path.read_text(encoding="utf-8", errors="ignore")
    except OSError:
        return False
    return "\\ProvidesClass" in content or "\\LoadClass" in content or len(content) > 200


def _uploaded_files(work_dir: Path, assets: list[CompileAssetFile]) -> set[Path]:
    return {work_dir / rel for asset in assets if (rel := _safe_asset_path(asset.name))}


def _copy_to_root(work_dir: Path, keep: set[Path]) -> None:
    """Copy figures, styles and .bib files from subfolders to the root, where a paper may name them
    without a path.

    A copy follows its original (a figure uploaded again), but never replaces a file in ``keep``.
    """
    copied: set[str] = set()
    for path in sorted(work_dir.rglob("*")):
        if path.parent == work_dir or path.suffix.lower() not in _COPIED_SUFFIXES or not path.is_file():
            continue
        root_copy = work_dir / path.name
        if root_copy in keep or path.name in copied:
            continue
        copied.add(path.name)
        if not root_copy.is_file() or not filecmp.cmp(path, root_copy):
            shutil.copy2(path, root_copy)


def _resolve_document_class(latex: str, work_dir: Path) -> tuple[str, list[str]]:
    warnings: list[str] = []
    cls_name = _extract_document_class(latex)
    if not cls_name:
        return latex, warnings

    if _is_usable_cls_file(work_dir / f"{cls_name}.cls"):
        return latex, warnings

    fallback = _DOCUMENTCLASS_FALLBACKS.get(cls_name) or _DOCUMENTCLASS_FALLBACKS.get(cls_name.lower())
    if fallback:
        substituted = re.sub(
            r"\\documentclass\s*(?:\[[^\]]{0,2000}\]\s*)?\{[^}]{1,500}\}",
            lambda match: _on_same_lines(match, fallback),
            latex,
            count=1,
        )
        warnings.append(f"Missing {cls_name}.cls - auto-switched to IEEEtran conference layout for preview.")
        _copy_latex_stubs(work_dir, substituted)
        return substituted, warnings

    return latex, warnings


def _copy_latex_stubs(work_dir: Path, latex: str) -> None:
    needs_ieee = "IEEEtran" in latex
    needs_tikz_cd = "tikz-cd" in latex
    for root in _LATEX_STUB_DIRS:
        if not root.is_dir():
            continue
        for stub in _STUB_FILES:
            if stub.startswith("IEEEtran") and not needs_ieee:
                continue
            if stub == "tikz-cd.sty" and not needs_tikz_cd:
                continue
            src = root / stub
            dest = work_dir / stub
            if src.is_file() and not dest.exists():
                shutil.copy2(src, dest)


# Only these variables reach TeX subprocesses: user LaTeX runs there, so app secrets
# (AUTH_SECRET_KEY, *_API_KEY, DATABASE_URL, SMTP_*, ADMIN_*, ...) must never be inherited.
_TEX_ENV_ALLOWED_NAMES = frozenset(
    {
        "PATH",
        "HOME",
        "USERPROFILE",
        "TMP",
        "TEMP",
        "TMPDIR",
        "LANG",
        "SYSTEMROOT",
        "WINDIR",
        "COMSPEC",
        "PATHEXT",
        "APPDATA",
        "LOCALAPPDATA",
        "PROGRAMDATA",
    }
)
_TEX_ENV_ALLOWED_PREFIXES = ("LC_", "FONTCONFIG_", "TEX", "MIKTEX", "BIB", "BST", "SOURCE_DATE_EPOCH")
# kpathsea reads these from the environment before texmf.cnf (TeX Live); MiKTeX ignores them.
_TEX_KPATHSEA_HARDENING = {
    "shell_escape": "f",  # no \write18 at all, not even the restricted list
    # No absolute paths, `..` or dotfiles for \input/\openin. TeX Live 2026 ignores this one.
    "openin_any": "p",
    "openout_any": "p",  # same for \openout
}
# TeX wraps its log at 79 characters by default, cutting file names and citation keys in half.
_TEX_LOG_SETTINGS = {"max_print_line": "1000"}


def _is_allowed_tex_env_name(name: str) -> bool:
    upper = name.upper()
    return upper in _TEX_ENV_ALLOWED_NAMES or upper.startswith(_TEX_ENV_ALLOWED_PREFIXES)


def _tex_subprocess_env(*, allow_package_install: bool = True, read_any_file: bool = False) -> dict[str, str]:
    """Minimal, hardened environment for TeX/BibTeX/latexmk/synctex subprocesses."""
    env = {name: value for name, value in os.environ.items() if _is_allowed_tex_env_name(name)}
    env.update(_TEX_KPATHSEA_HARDENING)
    if read_any_file:
        env["openin_any"] = "a"
    env.update(_TEX_LOG_SETTINGS)
    if not _is_miktex():
        return env
    env["MIKTEX_DISABLE_DIAGNOSTICS"] = "1"
    if allow_package_install:
        env["MIKTEX_ENABLE_INSTALLER"] = "1"
        env["MIKTEX_ALLOW_UNATTENDED"] = "1"
    else:
        env["MIKTEX_ENABLE_INSTALLER"] = "0"
    return env


def _is_miktex() -> bool:
    return os.name == "nt"


def _pass_timeout_sec() -> int:
    return get_settings().compile_pass_timeout_sec


def _latexmk_timeout_sec() -> int:
    return get_settings().compile_latexmk_timeout_sec


def _build_tex_cmd(engine: str, main_file: str) -> list[str]:
    cmd = [engine, f"-interaction={_LATEX_INTERACTION}", _FILE_LINE_ERROR, "-synctex=1"]
    if _is_miktex():
        cmd.append("--enable-installer")
        cmd.append("--disable-write18")
    else:
        cmd.append("-no-shell-escape")
    cmd.append(main_file)
    return cmd


_compile_budget_local = threading.local()


def _set_compile_budget(deadline: float | None) -> None:
    _compile_budget_local.deadline = deadline


def _compile_time_left() -> float:
    deadline = getattr(_compile_budget_local, "deadline", None)
    return math.inf if deadline is None else deadline - time.monotonic()


def _assert_compile_budget() -> None:
    if _compile_time_left() < 0:
        raise CompileBudgetExceededError("LaTeX compilation exceeded time budget.")


def _clear_compile_budget() -> None:
    _compile_budget_local.deadline = None


def _file_content_hash(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def _assets_fingerprint(assets: list) -> str:
    digest = hashlib.sha256()
    for asset in sorted(assets, key=lambda item: item.name.lower()):
        digest.update(asset.name.encode("utf-8"))
        digest.update(b"\0")
        if asset.content_base64 and asset.content_base64.strip():
            digest.update(asset.content_base64.encode("utf-8"))
        elif asset.content_hash:
            digest.update(asset.content_hash.strip().lower().encode("utf-8"))
        digest.update(b"\0")
    return digest.hexdigest()


def _workspace_cache_key(cache_id: str | None, assets_key: str, owner_key: str) -> str:
    """Workspace identity: the CALLER plus what they asked to compile.

    ``owner_key`` is derived server-side (``_compile_client_key`` in ``src/api/routes.py``: the
    authenticated user when the bearer token verifies, else the client IP) and is not optional,
    because both things it guards against were real:

    - ``cache_id`` is client-supplied and ``POST /compile`` has no auth dependency at all, so
      keying on it alone handed two unrelated callers the same directory. The frontend passes the
      SHARE TOKEN as ``cache_id`` on the anonymous share-viewer page
      (``frontend/src/routes/share.$token.tsx``), and ``/compile`` never consults the share
      service, so a forwarded or revoked link kept working as a key into that project's workspace.
    - ``_assets_fingerprint([])`` is ``sha256(b"")``, a constant, so every request with no
      ``cache_id`` and no assets -- the ordinary not-yet-saved-project path -- collapsed onto one
      global directory. That one needed no attacker at all.

    The owner goes in both branches rather than replacing the cache id, so a user recompiling
    their own project still reuses their own incremental workspace. Isolation must not cost that.
    """
    owner = _hash_owner_key(owner_key)
    project = (cache_id or "").strip()
    if project:
        return f"owner:{owner}|proj:{project}"
    return f"owner:{owner}|ephemeral:{assets_key}"


def _hash_owner_key(owner_key: str) -> str:
    """Short digest of the caller identity — it can be an IP, which has no business sitting in a
    dict key that gets logged or surfaced in a diagnostic."""
    return hashlib.sha256((owner_key or "anonymous").encode("utf-8")).hexdigest()[:32]


def _generated_files(work_dir: Path, jobname: str, assets: list[CompileAssetFile]) -> list[Path]:
    """What earlier runs wrote here: ``main.pdf``, ``main.aux``, ``main.bbl``, ``chapters/one.aux``, ...

    TeX and its tools name their files after the main file, except the .aux of each \\include.
    """
    uploaded = _uploaded_files(work_dir, assets)
    sources = _TEX_SUFFIXES | _LATEX_SUPPORT_SUFFIXES | (set(_IMAGE_EXTENSIONS) - {".pdf"})
    return [
        path
        for path in work_dir.rglob("*")
        if path.is_file()
        and path not in uploaded
        and (
            path.suffix == ".aux"
            or path.name == _BIBLIOGRAPHY_KEY_FILE
            or (path.parent == work_dir and path.name.startswith(f"{jobname}.") and path.suffix.lower() not in sources)
        )
    ]


def _remove_files(paths: list[Path]) -> None:
    for path in paths:
        path.unlink(missing_ok=True)


def _read_old_files(work_dir: Path, jobname: str) -> bool:
    """Whether the last run got as far as the files earlier runs left: TeX opens them after the preamble.

    They can break a compile on their own, such as a .bbl written for another bibliography package.
    """
    return f"{jobname}.aux" in _read_log(work_dir / f"{jobname}.log")


def _workspace_content_digest(
    work_dir: Path,
    *,
    owner_key: str,
    latex: str,
    compiler: str,
    main_file: str,
    generated: list[Path],
) -> str:
    """Digest of everything a compile starts from: the source and every file that no run wrote.

    With the caller in it: whoever knows someone's source must not get their compiled PDF from the cache.
    """
    digest = hashlib.sha256(_hash_owner_key(owner_key).encode("ascii"))
    digest.update(compiler.encode("utf-8"))
    digest.update(main_file.encode("utf-8"))
    digest.update(latex.encode("utf-8"))
    skipped = set(generated)
    for path in sorted(work_dir.rglob("*")):
        if not path.is_file() or path in skipped:
            continue
        digest.update(path.relative_to(work_dir).as_posix().encode("utf-8"))
        digest.update(b"\0")
        if path.stat().st_size > 65_536:
            digest.update(_file_content_hash(path).encode("utf-8"))
        else:
            digest.update(path.read_bytes())
        digest.update(b"\0")
    return digest.hexdigest()


def _prune_pdf_cache(now: float | None = None) -> None:
    now = now or time.monotonic()
    with _pdf_cache_lock:
        expired = [key for key, (_, ts) in _pdf_cache.items() if now - ts > _PDF_CACHE_TTL_SEC]
        for key in expired:
            _pdf_cache.pop(key, None)
        overflow = len(_pdf_cache) - _PDF_CACHE_MAX
        if overflow <= 0:
            return
        for key in sorted(_pdf_cache, key=lambda item: _pdf_cache[item][1])[:overflow]:
            _pdf_cache.pop(key, None)


def _get_cached_pdf(cache_key: str) -> CompileResponse | None:
    now = time.monotonic()
    _prune_pdf_cache(now)
    with _pdf_cache_lock:
        cached = _pdf_cache.get(cache_key)
        if not cached:
            return None
        response, ts = cached
        if now - ts > _PDF_CACHE_TTL_SEC:
            _pdf_cache.pop(cache_key, None)
            return None
        return response.model_copy(deep=True)


def _store_cached_pdf(cache_key: str, response: CompileResponse) -> None:
    if not response.success or not response.pdf_base64:
        return
    now = time.monotonic()
    _prune_pdf_cache(now)
    with _pdf_cache_lock:
        _pdf_cache[cache_key] = (response.model_copy(deep=True), now)


def _prune_workspaces(now: float | None = None) -> None:
    now = now or time.monotonic()
    expired = [key for key, workspace in _workspaces.items() if now - workspace.last_used > _WORKSPACE_TTL_SEC]
    for key in expired:
        workspace = _workspaces.pop(key)
        shutil.rmtree(workspace.path, ignore_errors=True)

    overflow = len(_workspaces) - _WORKSPACE_MAX
    if overflow <= 0:
        return
    for key in sorted(_workspaces, key=lambda item: _workspaces[item].last_used)[:overflow]:
        workspace = _workspaces.pop(key)
        shutil.rmtree(workspace.path, ignore_errors=True)


def _get_cached_compile_workspace(cache_id: str | None, *, owner_key: str) -> Path | None:
    """Look up a workspace the SAME caller stored earlier.

    Goes through ``_workspace_cache_key`` rather than rebuilding the key string here: when the
    owner component was added, a hand-built ``f"proj:{project}"`` silently stopped matching
    anything and broke SyncTeX's cached-workspace path with no test failure to show it.
    """
    project = (cache_id or "").strip()
    if not project:
        return None
    key = _workspace_cache_key(project, "", owner_key)
    with _workspace_lock:
        _prune_workspaces()
        cached = _workspaces.get(key)
        if cached and cached.path.is_dir():
            cached.last_used = time.monotonic()
            return cached.path
    return None


def _read_workspace_latex(work_dir: Path, jobname: str) -> str:
    safe_job = Path(jobname).stem or "main"
    candidates = [
        work_dir / f"{safe_job}.tex",
        work_dir / "main.tex",
    ]
    for path in candidates:
        if path.is_file():
            return path.read_text(encoding="utf-8", errors="replace")
    for path in sorted(work_dir.glob("*.tex")):
        if path.is_file():
            return path.read_text(encoding="utf-8", errors="replace")
    return ""


def _acquire_workspace(
    cache_id: str | None,
    assets: list,
    *,
    assets_key: str,
    owner_key: str,
) -> tuple[Path, bool]:
    workspace_key = _workspace_cache_key(cache_id, assets_key, owner_key)
    resync: list[str] = []

    with _workspace_lock:
        _prune_workspaces()
        cached = _workspaces.get(workspace_key)
        if cached and cached.path.is_dir():
            cached.last_used = time.monotonic()
            work_dir = cached.path
            fresh = False
        else:
            work_dir = Path(tempfile.mkdtemp(prefix="edico-latex-"))
            _workspaces[workspace_key] = _CachedWorkspace(path=work_dir, last_used=time.monotonic())
            fresh = True

    for asset in assets:
        rel = _safe_asset_path(asset.name)
        if rel is None:
            continue
        dest = work_dir / rel
        payload = (asset.content_base64 or "").strip()
        if payload:
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(_decode_asset_payload(payload))
            continue

        expected = (asset.content_hash or "").strip().lower()
        if not expected:
            resync.append(asset.name)
            continue
        if not dest.is_file():
            resync.append(asset.name)
            continue
        if _file_content_hash(dest) != expected:
            resync.append(asset.name)

    if resync:
        raise AssetResyncRequiredError(resync)

    return work_dir, fresh


def _extract_cite_keys(latex: str) -> set[str]:
    # Same matcher as the citation tools: \cite, natbib \citep[..][..]{..}, biblatex \parencite, …
    return set(extract_cite_keys(latex))


def _strip_latex_comments(latex: str) -> str:
    return re.sub(r"(?<!\\)%.*", "", latex)


def _normalize_bib_base(name: str) -> str | None:
    cleaned = name.strip().replace("\\", "/")
    if not cleaned or ".." in cleaned or cleaned.startswith("/"):
        return None
    base = Path(cleaned).name
    if not base or base.lower() == "ieeeabrv":
        return None
    if not re.fullmatch(r"[A-Za-z0-9_.-]+", base):
        return None
    return base


def _extract_bib_files(latex: str) -> list[str]:
    cleaned = _strip_latex_comments(latex)
    names: list[str] = []
    for match in re.finditer(r"\\bibliography\{([^}]{1,2000})\}", cleaned):
        for part in match.group(1).split(","):
            base = _normalize_bib_base(part)
            if base and base not in names:
                names.append(base)
    return names


def _ensure_bibliography(work_dir: Path, latex: str) -> None:
    if uses_biblatex(latex):
        return
    cite_keys = _extract_cite_keys(latex)
    for bib_name in _extract_bib_files(latex):
        bib_path = work_dir / f"{bib_name}.bib"
        if bib_path.is_file():
            continue
        bib_path.parent.mkdir(parents=True, exist_ok=True)
        entries = "\n\n".join(
            f"@misc{{{key},\n  title = {{Reference placeholder for {key}}},\n  year = {{2024}}\n}}"
            for key in sorted(cite_keys)
        )
        bib_path.write_text(entries + "\n", encoding="utf-8")


_DROPPABLE_PACKAGES = {
    "flushend",
    "balance",
    "fixltx2e",
    "stfloats",
    "endfloat",
    "nidanfloat",
}


def _resolve_algorithm_package_conflict(latex: str) -> tuple[str, list[str]]:
    """algorithm2e and algorithms/algorithm packages cannot be loaded together."""
    warnings: list[str] = []
    has_algo2e = bool(re.search(r"\\usepackage(?:\[[^\]]{0,2000}\])?\{algorithm2e\}", latex))
    has_algorithms = bool(re.search(r"\\usepackage(?:\[[^\]]{0,2000}\])?\{[^}]{0,2000}\balgorithms?\b", latex))
    if has_algo2e and has_algorithms:
        latex = re.sub(
            r"\\usepackage(?:\[[^\]]{0,2000}\])?\{algorithm2e\}", lambda match: _on_same_lines(match, ""), latex
        )
        warnings.append("Removed `algorithm2e` (conflicts with `algorithm` / `algorithms`).")
    return latex, warnings


def _repair_latex_syntax(latex: str) -> tuple[str, list[str]]:
    """Fix common LaTeX corruptions from AI edits or manual mistakes."""
    warnings: list[str] = []

    if re.search(r"\\textbfface\b", latex, re.I):
        latex = re.sub(r"\\textbfface\b", r"\\textbf", latex, flags=re.I)
        warnings.append("Fixed typo `\\textbfface` → `\\textbf`.")

    if re.search(r"\\textbf\s{0,20}\{Introduction\}\s{0,20}In\s", latex, re.I) and not re.search(
        r"\\section\*?\{Introduction\}", latex, re.I
    ):
        latex = re.sub(
            r"\{?\s{0,20}\\textbf\s{0,20}\{Introduction\}\s{0,20}(?=In\s)",
            lambda match: _on_same_lines(match, r"\section{Introduction} "),
            latex,
            count=1,
            flags=re.I,
        )
        warnings.append("Restored `\\section{Introduction}` from corrupted heading.")

    latex, n = re.subn(
        r"(\\(?:sub)*section\*?(?:\[[^\]]{0,500}\])?\{(?:[^{}]|\{[^{}]*\})*\})\s*\\+(?=\s*(?:\n|\\[a-zA-Z]|$))",
        lambda match: _on_same_lines(match, match.group(1)),
        latex,
    )
    if n:
        warnings.append(f"Removed stray `\\\\` after {n} section heading(s).")

    latex, algo_warnings = _resolve_algorithm_package_conflict(latex)
    warnings.extend(algo_warnings)
    return latex, warnings


def _strip_droppable_packages(latex: str, extra: set[str] | None = None) -> str:
    droppable = _DROPPABLE_PACKAGES | (extra or set())

    def _replace(match: re.Match[str]) -> str:
        names = [name.strip() for name in match.group(1).split(",")]
        kept = [name for name in names if name not in droppable]
        if len(kept) == len(names):
            return match.group(0)
        command = match.group(0).removesuffix(match.group(1) + "}")
        return _on_same_lines(match, command + ",".join(kept) + "}" if kept else "")

    return _USEPACKAGE_RE.sub(_replace, latex)


def _figure_available(fig_path: str, work_dir: Path) -> bool:
    """True when a figure file exists for an \\includegraphics path (with or without extension)."""
    normalized = fig_path.replace("\\", "/").strip()
    if not normalized:
        return False

    rel = Path(normalized)
    candidates: list[Path] = [work_dir / rel]
    if not rel.suffix:
        for ext in _IMAGE_EXTENSIONS:
            candidates.append(work_dir / f"{normalized}{ext}")

    name = rel.name
    stem = Path(name).stem if "." in name else name
    for ext in ("", *_IMAGE_EXTENSIONS):
        candidates.append(work_dir / f"{name}{ext}")
        candidates.append(work_dir / f"{stem}{ext}")

    seen: set[Path] = set()
    for candidate in candidates:
        try:
            resolved = candidate.resolve()
        except OSError:
            continue
        if resolved in seen:
            continue
        seen.add(resolved)
        if candidate.is_file() and candidate.stat().st_size > 0:
            return True

    stem_guess = rel.stem if rel.suffix else normalized.split("/")[-1]
    for ext in _IMAGE_EXTENSIONS:
        if any(work_dir.rglob(f"*{stem_guess}{ext}")):
            return True
    return False


def _prepare_latex_source(latex: str, work_dir: Path, asset_names: set[str]) -> tuple[str, list[str]]:
    warnings: list[str] = []
    prepared, repair_notes = _repair_latex_syntax(latex)
    if repair_notes:
        logger.info("LaTeX auto-repair applied: %s", "; ".join(repair_notes))
    prepared = prepared.replace(
        "[font=Medium, justification=raggedright]{caption}",
        "[font=small, justification=raggedright]{caption}",
    )
    prepared = _strip_droppable_packages(prepared)

    figure_paths = re.findall(r"\\includegraphics(?:\[[^\]]{0,2000}\])?\{([^}]{1,2000})\}", prepared)
    missing_figures = [path for path in figure_paths if not _figure_available(path, work_dir)]
    if missing_figures and "\\usepackage{graphicx}" in prepared:
        prepared = prepared.replace(
            "\\usepackage{graphicx}",
            "\\usepackage[demo]{graphicx}",
            1,
        )

    return prepared, warnings


def _missing_file(log: str, suffix: str) -> str | None:
    """The first file of this type that LaTeX could not find."""
    for match in re.finditer(r"File `([^'`\n]{1,300})' not found", log):
        if match.group(1).endswith(suffix):
            return match.group(1)
    return None


def _extract_latex_error(log: str) -> str:
    cls_file = _missing_file(log, ".cls")
    if cls_file:
        return (
            f"Missing LaTeX class file `{cls_file}`. Upload {cls_file} as a project asset, or change \\documentclass."
        )

    lines = log.splitlines()
    errors: list[str] = []
    for index, line in enumerate(lines):
        stripped = line.strip()
        if stripped.startswith("! ") or _LOCATED_ERROR_RE.match(stripped):
            errors.append(stripped)
            if index + 1 < len(lines):
                next_line = lines[index + 1].strip()
                if next_line and not next_line.startswith("!"):
                    errors.append(next_line)
    if errors:
        return "\n".join(errors[-6:])
    for line in reversed(lines):
        if "Fatal error" in line or "Emergency stop" in line:
            return line.strip()
    return "PDF generation failed. Review the LaTeX log for errors."


def _main_file_path(work_dir: Path, main_file: str) -> Path:
    """Defence in depth on top of CompileRequest validation: never write outside work_dir."""
    root = work_dir.resolve()
    candidate = (root / main_file.replace("\\", "/")).resolve()
    if candidate == root or not candidate.is_relative_to(root):
        raise UnsafeMainFileError("main_file must stay inside the compile workspace")
    return candidate


def _jobname(main_file: str) -> str:
    return Path(main_file).stem or "main"


def _run_subprocess(
    cmd: list[str],
    work_dir: Path,
    timeout: int = 600,
    *,
    allow_package_install: bool = True,
    read_any_file: bool = False,
) -> tuple[int, str]:
    _assert_compile_budget()
    with tempfile.TemporaryFile() as output:
        process = subprocess.Popen(
            _with_resource_limits(cmd, timeout),
            cwd=work_dir,
            stdin=subprocess.DEVNULL,
            stdout=output,
            stderr=subprocess.STDOUT,
            env=_tex_subprocess_env(allow_package_install=allow_package_install, read_any_file=read_any_file),
            start_new_session=True,
        )
        try:
            code = process.wait(timeout=timeout)
        except BaseException:
            _stop_process_group(process)
            raise
        return code, _read_ends(output)


def _with_resource_limits(cmd: list[str], timeout: int) -> list[str]:
    """`cmd` under limits on CPU time and on the size of any file it writes.

    Set by a shell rather than ``preexec_fn``, which can deadlock in a process that has threads.
    """
    if os.name == "nt":
        return cmd
    limits = f"ulimit -t {timeout + 10}; ulimit -f {_MAX_WRITTEN_FILE_BYTES // 512}"
    return ["/bin/sh", "-c", f'{limits}; exec "$@"', "sh", *cmd]


def _stop_process_group(process: subprocess.Popen) -> None:
    """End `process` and everything it started: latexmk leaves its TeX running when it alone is killed."""
    if os.name == "nt":
        process.kill()
    else:
        with suppress(ProcessLookupError, PermissionError):
            os.killpg(process.pid, signal.SIGKILL)
    process.wait()


def _read_ends(file: BinaryIO) -> str:
    """The text of `file`; of a very long one its start (the first errors) and its end (the last run)."""
    size = file.seek(0, os.SEEK_END)
    file.seek(0)
    if size <= 2 * _LOG_READ_BYTES:
        data = file.read()
    else:
        data = file.read(_LOG_READ_BYTES) + b"\n[...]\n"
        file.seek(-_LOG_READ_BYTES, os.SEEK_END)
        data += file.read()
    return data.decode("utf-8", errors="replace")


def _latexmk_compiler_flag(compiler: str) -> list[str]:
    if compiler == "pdflatex":
        return ["-pdf"]
    if compiler == "xelatex":
        return ["-xelatex"]
    if compiler == "lualatex":
        return ["-lualatex"]
    if compiler == "latex":
        return ["-pdfdvi"]
    return ["-pdf"]


def _run_latexmk(
    compiler: str,
    work_dir: Path,
    main_file: str,
    *,
    allow_package_install: bool = True,
) -> tuple[int, str]:
    latexmk = find_latexmk()
    if not latexmk:
        return -1, "latexmk is not installed."
    cmd = [
        latexmk,
        # Never read latexmkrc files: they are Perl, and one in the workspace (an uploaded asset or a
        # file TeX wrote) would run outside the TeX sandbox.
        "-norc",
        # Nor run biber by itself: `_run_biber` checks what it would read first.
        "-bibtex-",
        *_latexmk_compiler_flag(compiler),
        f"-interaction={_LATEX_INTERACTION}",
        _FILE_LINE_ERROR,
        "-synctex=1",
        "-halt-on-error",
        main_file,
    ]
    return _run_subprocess(
        cmd,
        work_dir,
        timeout=_latexmk_timeout_sec(),
        allow_package_install=allow_package_install,
        read_any_file=compiler == "lualatex",
    )


def _run_tex_pass(
    compiler: str,
    engine: str,
    work_dir: Path,
    main_file: str,
    *,
    allow_package_install: bool = True,
) -> tuple[int, str]:
    return _run_subprocess(
        _build_tex_cmd(engine, main_file),
        work_dir,
        timeout=_pass_timeout_sec(),
        allow_package_install=allow_package_install,
        read_any_file=compiler == "lualatex",
    )


def _run_bibtex(
    work_dir: Path,
    jobname: str,
    *,
    allow_package_install: bool = True,
) -> tuple[int, str]:
    bibtex = find_bibtex()
    if not bibtex:
        return -1, "BibTeX is not installed: the bibliography was left out."
    return _run_subprocess(
        [bibtex, jobname],
        work_dir,
        timeout=120,
        allow_package_install=allow_package_install,
    )


def _run_biber(
    work_dir: Path,
    jobname: str,
    *,
    allow_package_install: bool = True,
) -> tuple[int, str]:
    biber = find_biber()
    if not biber:
        return -1, "biblatex detected but biber is not installed."
    if refused := _source_outside_paper(work_dir / f"{jobname}.bcf"):
        return -1, f"Biber was not run: {refused}"
    return _run_subprocess(
        [biber, "--noconf", jobname],
        work_dir,
        timeout=180,
        allow_package_install=allow_package_install,
    )


def _source_outside_paper(control_file: Path) -> str | None:
    """Why biber must not run on `control_file`, if it names a bibliography that is not a file of the paper.

    Biber fetches ``\\addbibresource[location=remote]{http://...}`` itself and opens absolute paths, whatever
    ``openin_any`` says, so a paper could make the server read its own network and disk. The control file is
    what biber reads, however the source spelled it.
    """
    try:
        text = control_file.read_bytes().decode("utf-8")
    except (OSError, UnicodeDecodeError):
        return "its control file cannot be read."
    if "<!DOCTYPE" in text or "<!ENTITY" in text:
        return "its control file is not one that biblatex writes."
    try:
        root = ElementTree.fromstring(text)
    except ElementTree.ParseError:
        return "its control file is not one that biblatex writes."
    for element in root.iter():
        if element.tag.rpartition("}")[2] != "datasource":
            continue
        name = "".join(element.itertext()).strip()
        path = PurePosixPath(name.replace("\\", "/"))
        if ":" in name or name.startswith("~") or path.is_absolute() or ".." in path.parts:
            return f"`{name}` is not a file of this paper. Upload the .bib file and use its name."
    return None


def _read_log(path: Path) -> str:
    try:
        with path.open("rb") as file:
            return _read_ends(file)
    except OSError:
        return ""


def _with_tex_log(output: str, work_dir: Path, jobname: str) -> str:
    """What the tools printed, followed by the last TeX run's own log.

    In batchmode TeX writes its errors and warnings only to <jobname>.log. That matters for a compile
    that produced a PDF too: TeX carries on after most errors and leaves the broken part out.
    """
    tex_log = _read_log(work_dir / f"{jobname}.log")
    return output if tex_log in output else f"{output}\n{tex_log}"


def _aux_read_back(content: bytes) -> bytes:
    """The part of an .aux file that changes what the next TeX run prints."""
    kept: list[bytes] = []
    in_checkpoint = False
    for line in content.splitlines():
        if in_checkpoint:  # counters at the end of an \\include, only used by \\includeonly
            in_checkpoint = line.strip() != b"}"
        elif line.startswith(b"\\@setckpt{"):
            in_checkpoint = True
        elif not line.startswith(_AUX_LINES_NOT_READ_BACK):
            kept.append(line)
    return b"\n".join(kept)


def _read_back_state(work_dir: Path) -> str:
    """Digest of the files a TeX run may read from the run before it (.aux, .toc, .bbl, ...).

    Packages keep files of their own (.out, .nav, .loa, ...), so everything counts except what is known
    not to be read back.
    """
    digest = hashlib.sha256()
    for path in sorted(work_dir.rglob("*")):
        name = path.name.lower()
        if name.endswith(_NOT_READ_BACK_SUFFIXES) or not path.is_file():
            continue
        content = path.read_bytes()
        if name.endswith(".aux"):
            content = _aux_read_back(content)
        if not content:
            continue  # reading it is the same as not finding it
        digest.update(path.relative_to(work_dir).as_posix().encode("utf-8"))
        digest.update(b"\0")
        digest.update(hashlib.sha256(content).digest())
    return digest.hexdigest()


class _Bibliography(NamedTuple):
    tool: Literal["bibtex", "biber"]
    #: Digest of everything the tool reads: the same key gives the same .bbl.
    key: str


def _bibliography_of_last_run(work_dir: Path, jobname: str) -> _Bibliography | None:
    """The bibliography the run that just ended asked for, or None.

    Read from what TeX wrote, not guessed from the source: the commands can sit in any included file or
    in the class, and biblatex works with either tool.
    """
    digest = hashlib.sha256(jobname.encode("utf-8"))
    control_file = work_dir / f"{jobname}.bcf"
    tool: Literal["bibtex", "biber"]
    if control_file.is_file():
        tool = "biber"
        digest.update(control_file.read_bytes())
    else:
        tool = "bibtex"
        main_aux = work_dir / f"{jobname}.aux"
        content = main_aux.read_bytes() if main_aux.is_file() else b""
        for path in sorted(work_dir.rglob("*.aux")):
            if b"\\@input{%s}" % path.relative_to(work_dir).as_posix().encode("utf-8") in content:
                content += b"\n" + path.read_bytes()
        # Citing a paper again changes nothing for BibTeX, only the first citation of each one does.
        lines = list(dict.fromkeys(line for line in content.splitlines() if line.startswith(_BIBTEX_AUX_LINES)))
        if not any(line.startswith(b"\\bibdata{") for line in lines):
            return None
        digest.update(b"\n".join(lines))
    for path in sorted(work_dir.rglob("*")):
        if path.suffix.lower() in {".bib", ".bst"} and path.is_file():
            digest.update(path.relative_to(work_dir).as_posix().encode("utf-8"))
            digest.update(hashlib.sha256(path.read_bytes()).digest())
    return _Bibliography(tool, f"{tool}:{digest.hexdigest()}")


def _known_bibliography_key(work_dir: Path, jobname: str) -> str:
    """What the .bbl in the workspace was made from, or "" when there is none to reuse."""
    key_file = work_dir / _BIBLIOGRAPHY_KEY_FILE
    if not key_file.is_file() or not (work_dir / f"{jobname}.bbl").is_file():
        return ""
    return key_file.read_text(encoding="utf-8")


def _make_bibliography(
    bibliography: _Bibliography,
    work_dir: Path,
    jobname: str,
    *,
    allow_package_install: bool = True,
) -> str:
    key_file = work_dir / _BIBLIOGRAPHY_KEY_FILE
    key_file.unlink(missing_ok=True)
    run = _run_biber if bibliography.tool == "biber" else _run_bibtex
    code, log = run(work_dir, jobname, allow_package_install=allow_package_install)
    if code in (0, 1):  # 1: BibTeX had warnings. After an error the next compile tries again.
        key_file.write_text(bibliography.key, encoding="utf-8")
    return log


class _TexRuns(NamedTuple):
    logs: list[str]
    #: True when one more run would give the same PDF.
    settled: bool


def _run_tex_until_settled(
    compiler: str,
    work_dir: Path,
    main_file: str,
    *,
    max_runs: int,
    allow_package_install: bool = True,
) -> _TexRuns:
    """Run TeX, and BibTeX or biber when what they read changed, until one more run would change nothing.

    A run reads files the previous one wrote (.aux, .toc, .bbl). The same input gives the same output, so
    once a run leaves those files as it found them there is nothing left to resolve, whatever the log
    says: a reference to a label that does not exist stays undefined.
    """
    engine = find_tex_engine(compiler)
    if not engine:
        return _TexRuns([f"Engine `{compiler}` not found."], settled=False)

    jobname = _jobname(main_file)
    pdf_path = work_dir / f"{jobname}.pdf"
    # biblatex writes it on every run: one left by an earlier version of the paper would mislead.
    (work_dir / f"{jobname}.bcf").unlink(missing_ok=True)
    known_key = _known_bibliography_key(work_dir, jobname)
    state = _read_back_state(work_dir)
    logs: list[str] = []

    for run in range(1, max_runs + 1):
        started = time.monotonic()
        code, log = _run_tex_pass(
            compiler,
            engine,
            work_dir,
            main_file,
            allow_package_install=allow_package_install,
        )
        seconds = time.monotonic() - started
        logs.append(log)
        if code != 0 and not pdf_path.is_file():
            return _TexRuns(logs, settled=False)

        bibliography = _bibliography_of_last_run(work_dir, jobname)
        if bibliography and bibliography.key != known_key:
            logs.append(
                _make_bibliography(bibliography, work_dir, jobname, allow_package_install=allow_package_install)
            )
            known_key = bibliography.key
        elif bibliography and run == 1:
            # Nothing to redo, but what BibTeX said about the .bib file still holds.
            logs.append(_read_log(work_dir / f"{jobname}.blg"))

        before, state = state, _read_back_state(work_dir)
        if state == before:
            return _TexRuns(logs, settled=True)
        if _compile_time_left() < seconds:
            break  # a PDF with a stale page number is worth more than a timeout

    return _TexRuns(logs, settled=False)


def _read_synctex_gz(work_dir: Path, jobname: str) -> str:
    synctex_path = work_dir / f"{jobname}.synctex.gz"
    if not synctex_path.is_file():
        return ""
    return base64.b64encode(synctex_path.read_bytes()).decode("ascii")


def _force_apply_known_fallbacks(latex: str) -> tuple[str, list[str]]:
    applied: list[str] = []
    for cls_name, fallback_decl in _DOCUMENTCLASS_FALLBACKS.items():
        pattern = re.compile(
            r"\\documentclass\s*(?:\[[^\]]{0,2000}\]\s*)?\{" + re.escape(cls_name) + r"\}",
            re.IGNORECASE,
        )
        if pattern.search(latex):
            latex = pattern.sub(lambda match: _on_same_lines(match, fallback_decl), latex, count=1)
            applied.append(f"Missing {cls_name}.cls - auto-switched to IEEEtran conference layout for preview.")
    return latex, applied


def _collect_all_tex_sources(main_latex: str, work_dir: Path, main_file: str) -> str:
    """Merge main + \\input/\\include .tex files for citation/bib detection."""
    combined = [main_latex]
    root = work_dir.resolve()
    for match in re.finditer(r"\\(?:input|include)\{([^}]{1,300})\}", main_latex):
        rel = match.group(1).strip()
        if not rel.endswith((".tex", ".latex")):
            rel = f"{rel}.tex"
        candidate = (work_dir / rel.replace("\\", "/")).resolve()
        # `work_dir / "/abs/path"` is the absolute path itself — only read files in the workspace.
        if candidate.is_relative_to(root) and candidate.is_file():
            combined.append(candidate.read_text(encoding="utf-8", errors="replace"))
    return "\n".join(combined)


def _run_compile(
    compiler: str,
    work_dir: Path,
    main_file: str,
    *,
    mode: str,
    allow_package_install: bool,
) -> _TexRuns:
    if compiler == "latex":
        # This engine writes a .dvi: latexmk runs it as often as needed and converts the result.
        _, log = _run_latexmk(compiler, work_dir, main_file, allow_package_install=allow_package_install)
        logs = [log]
        jobname = _jobname(main_file)
        if bibliography := _bibliography_of_last_run(work_dir, jobname):
            logs.append(
                _make_bibliography(bibliography, work_dir, jobname, allow_package_install=allow_package_install)
            )
            _, log = _run_latexmk(compiler, work_dir, main_file, allow_package_install=allow_package_install)
            logs.append(log)
        return _TexRuns(logs, settled=True)
    return _run_tex_until_settled(
        compiler,
        work_dir,
        main_file,
        max_runs=_MAX_TEX_RUNS[mode],
        allow_package_install=allow_package_install,
    )


@lru_cache
def _compile_pool() -> ThreadPoolExecutor:
    """Threads of its own: TeX runs for seconds, and in the shared pool a few compiles would leave no
    thread for saves and chats. Its size is also how many compiles run at once; others wait their turn."""
    return ThreadPoolExecutor(get_settings().compile_max_parallel, thread_name_prefix="compile")


async def in_compile_pool(work: Callable[[], CompileResponse]) -> CompileResponse:
    return await asyncio.get_running_loop().run_in_executor(_compile_pool(), work)


def compile_latex(request: CompileRequest, *, owner_key: str = "") -> CompileResponse:
    """``owner_key`` scopes the compile workspace to the caller — see ``_workspace_cache_key``.

    It defaults to empty only so existing unit tests can call this without inventing an identity;
    every production caller passes one (``src/api/routes.py`` hands over the same key it already
    computes for rate limiting). Two callers who both omit it still share, which is why the
    default must never be used by a route.
    """
    settings = get_settings()
    assets_key = _assets_fingerprint(request.assets)
    _set_compile_budget(time.monotonic() + settings.compile_total_budget_sec)
    try:
        # Two compiles in one folder would write over each other's files. A page reloaded while the
        # paper compiles asks for the same PDF again: it waits here, then gets it from the cache.
        with _only_compile_in(_workspace_cache_key(request.cache_id, assets_key, owner_key)):
            return _compile_latex_impl(request, assets_key=assets_key, owner_key=owner_key)
    finally:
        _clear_compile_budget()


@contextmanager
def _only_compile_in(workspace_key: str) -> Iterator[None]:
    with _workspace_lock:
        lock = _compile_locks.setdefault(workspace_key, threading.Lock())
    if not lock.acquire(timeout=_compile_time_left()):
        raise CompileBudgetExceededError("Another compile of this paper is still running.")
    try:
        yield
    finally:
        lock.release()


def _compile_latex_impl(request: CompileRequest, *, assets_key: str, owner_key: str) -> CompileResponse:
    main_file = request.main_file.strip() or "main.tex"
    compiler = detect_compiler(request.latex, request.compiler)
    warnings: list[str] = []
    if compiler == "lualatex" and not find_compiler_engine("lualatex") and find_tex_engine("xelatex"):
        compiler = "xelatex"
        warnings.append("LuaLaTeX is switched off on this server, so the paper was compiled with XeLaTeX.")
    engine_path = find_compiler_engine(compiler)

    if not engine_path:
        return CompileResponse(
            success=False,
            error=(
                f"`{compiler}` not found. Install MiKTeX (winget install MiKTeX.MiKTeX) "
                "or TeX Live with xelatex/lualatex support, then restart the backend."
            ),
            engine="none",
            compiler=compiler,
        )

    jobname = _jobname(main_file)

    work_dir, fresh_workspace = _acquire_workspace(
        request.cache_id,
        request.assets,
        assets_key=assets_key,
        owner_key=owner_key,
    )
    asset_names = {Path(a.name).name for a in request.assets}

    patched_latex, fallback_warnings = _force_apply_known_fallbacks(request.latex)
    if fallback_warnings:
        warnings.extend(fallback_warnings)
        for cls_name in _DOCUMENTCLASS_FALLBACKS:
            bogus = work_dir / f"{cls_name}.cls"
            if bogus.is_file() and not _is_usable_cls_file(bogus):
                bogus.unlink(missing_ok=True)

    pdf_path = work_dir / f"{jobname}.pdf"
    _copy_to_root(work_dir, keep={*_uploaded_files(work_dir, request.assets), pdf_path})

    prepared, prep_warnings = _prepare_latex_source(patched_latex, work_dir, asset_names)
    warnings.extend(prep_warnings)
    prepared, class_warnings = _resolve_document_class(prepared, work_dir)
    warnings.extend(class_warnings)

    main_path = _main_file_path(work_dir, main_file)
    main_path.parent.mkdir(parents=True, exist_ok=True)
    main_path.write_text(prepared, encoding="utf-8")

    _copy_latex_stubs(work_dir, prepared)
    all_tex = _collect_all_tex_sources(prepared, work_dir, main_file)
    _ensure_bibliography(work_dir, all_tex)

    generated = _generated_files(work_dir, jobname, request.assets)
    pdf_cache_key = _workspace_content_digest(
        work_dir,
        owner_key=owner_key,
        latex=prepared,
        compiler=compiler,
        main_file=main_file,
        generated=generated,
    )
    cached_pdf = _get_cached_pdf(pdf_cache_key)
    if cached_pdf is not None:
        if warnings and not cached_pdf.warning:
            cached_pdf.warning = "\n".join(warnings)
        return cached_pdf

    # A reused workspace still holds the last compile's PDF. "Is there a PDF?" is how every step below
    # tells success from failure, so with it in place a paper that no longer compiles looked fine.
    previous = {path: path.read_bytes() for path in generated}
    pdf_path.unlink(missing_ok=True)
    logs: list[str] = []
    made_pdf = False

    def compile_once(*, allow_package_install: bool) -> bool:
        """One compile; True when its PDF is final (one more run would give the same)."""
        runs = _run_compile(
            compiler, work_dir, main_file, mode=request.mode, allow_package_install=allow_package_install
        )
        logs.extend(runs.logs)
        return runs.settled

    try:
        settled = compile_once(allow_package_install=fresh_workspace)

        if not pdf_path.is_file() and previous and (_read_old_files(work_dir, jobname) or _is_miktex()):
            _remove_files(_generated_files(work_dir, jobname, request.assets))
            settled = compile_once(allow_package_install=True)

        if not pdf_path.is_file():
            missing_sty = _missing_file(_read_log(work_dir / f"{jobname}.log"), ".sty")
            missing_sty = missing_sty and missing_sty.removesuffix(".sty")
            if missing_sty and missing_sty not in _DROPPABLE_PACKAGES:
                warnings.append(f"Package `{missing_sty}` is not available, so the preview leaves it out.")
                retry_tex = _strip_droppable_packages(prepared, extra={missing_sty})
                main_path.write_text(retry_tex, encoding="utf-8")
                logs.clear()
                settled = compile_once(allow_package_install=True)

        merged_log = _with_tex_log("\n".join(logs), work_dir, jobname)
        made_pdf = pdf_path.is_file()
    finally:
        if not made_pdf:
            # A failed compile leaves the workspace as it was: the editor keeps showing the last PDF, its
            # SyncTeX lookups read these files, and the next compile starts from resolved references.
            _remove_files(_generated_files(work_dir, jobname, request.assets))
            for path, content in previous.items():
                path.write_bytes(content)

    if not made_pdf:
        return CompileResponse(
            success=False,
            log=merged_log[-_LOG_LIMIT:],
            error=_extract_latex_error(merged_log),
            engine=compiler,
            compiler=compiler,
        )

    bbl_path = work_dir / f"{jobname}.bbl"
    bbl = bbl_path.read_text(encoding="utf-8", errors="replace")[:MAX_BBL_CHARS] if bbl_path.is_file() else ""
    response = CompileResponse(
        success=True,
        pdf_base64=base64.b64encode(pdf_path.read_bytes()).decode("ascii"),
        log=merged_log[-_LOG_LIMIT:],
        engine=compiler,
        compiler=compiler,
        warning="\n".join(warnings),
        synctex_base64=_read_synctex_gz(work_dir, jobname),
        main_file=main_file,
        bbl=bbl,
    )
    if settled:
        _store_cached_pdf(pdf_cache_key, response)
    return response


def find_synctex() -> str | None:
    return _find_executable("synctex")


def _parse_synctex_cli_output(stdout: str) -> dict[str, str | int] | None:
    input_file = ""
    line_no = 0
    column_no = -1
    in_block = False
    for raw in stdout.splitlines():
        line = raw.strip()
        if line == "SyncTeX result begin":
            in_block = True
            continue
        if line == "SyncTeX result end":
            break
        if not in_block:
            continue
        if line.startswith("Input:"):
            input_file = line.split(":", 1)[1].strip()
        elif line.startswith("Line:"):
            try:
                line_no = int(line.split(":", 1)[1].strip())
            except ValueError:
                line_no = 0
        elif line.startswith("Column:"):
            try:
                column_no = int(line.split(":", 1)[1].strip())
            except ValueError:
                column_no = -1
    if not input_file or line_no < 0:
        return None
    return {
        "file": Path(input_file.replace("\\", "/")).name,
        "line": max(1, line_no),
        "column": column_no,
    }


# Strip a LaTeX command down to its argument, for word-level SyncTeX matching.
#
# Both quantifiers are BOUNDED on purpose. Unbounded `[^}]*` made this quadratic: on a line with
# no closing brace it scanned to the end, failed, and was retried from the next position, once per
# starting offset. Reached from the unauthenticated POST /compile/synctex — whose `latex` field
# accepts 2 MB, and whose lines are only split on newlines, so one line can be the whole payload —
# and called once per candidate phrase inside _resolve_line_by_context's double loop. Measured on
# the real call path: 8 KB of "\*{{|" took 469 ms, and the growth is clean quadratic, which puts
# the 2 MB limit in the hours.
#
# 64 is far longer than any real command name; 256 is far longer than any argument worth matching
# a SyncTeX word against. A longer run simply is not normalised, which only costs a word match.
_COMMAND_WITH_ARG_RE = re.compile(r"\\[a-zA-Z*]{1,64}\{([^}]{0,256})\}")
_COMMAND_TOKEN_RE = re.compile(r"\\[a-zA-Z*]{1,64}")
_BRACE_RE = re.compile(r"[{}]")
_WHITESPACE_RUN_RE = re.compile(r"\s+")
# Every run of these words is looked for, longest first: twice as many words is four times the work.
_MAX_CONTEXT_WORDS = 40


def _normalize_match_text(text: str) -> str:
    cleaned = _COMMAND_WITH_ARG_RE.sub(r"\1", text)
    cleaned = _COMMAND_TOKEN_RE.sub(" ", cleaned)
    cleaned = _BRACE_RE.sub(" ", cleaned)
    return _WHITESPACE_RUN_RE.sub(" ", cleaned.lower()).strip()


def _resolve_line_by_context(
    latex: str,
    context: str,
    synctex_line: int,
    word: str = "",
) -> int | None:
    ctx = _normalize_match_text(context)
    if len(ctx) < 8:
        return None

    needle = word.strip().lower()
    words = ctx.split()[:_MAX_CONTEXT_WORDS]
    lines = [_normalize_match_text(line) for line in latex.splitlines()]
    text = "\n".join(lines)

    for length in range(len(words), 1, -1):
        for start in range(0, len(words) - length + 1):
            phrase = " ".join(words[start : start + length])
            if len(phrase) < 8:
                continue
            if needle and needle not in phrase:
                continue
            if phrase not in text:
                continue

            hits = [index + 1 for index, line in enumerate(lines) if phrase in line]
            if len(hits) == 1:
                return hits[0]
            if len(hits) > 1:
                return min(hits, key=lambda candidate: abs(candidate - synctex_line))

    return None


def _lines_containing_word(latex: str, word: str) -> list[int]:
    needle = word.strip().lower()
    if not needle:
        return []
    hits: list[int] = []
    for index, line in enumerate(latex.splitlines(), start=1):
        if needle in line.lower():
            hits.append(index)
    return hits


def _resolve_synctex_line(
    latex: str,
    synctex_line: int,
    word: str = "",
    context: str = "",
) -> int:
    """Map raw SyncTeX line to the source line that contains the clicked word."""
    ctx_line = _resolve_line_by_context(latex, context, synctex_line, word)
    if ctx_line:
        return ctx_line

    needle = word.strip().lower()
    if not needle or not latex.strip():
        return synctex_line

    lines = latex.splitlines()
    matches = [index + 1 for index, line in enumerate(lines) if needle in line.lower()]
    if len(matches) == 1:
        return matches[0]
    if len(matches) > 1:
        return min(matches, key=lambda candidate: abs(candidate - synctex_line))

    for delta in range(1, 31):
        for candidate in (synctex_line - delta, synctex_line + delta):
            if 1 <= candidate <= len(lines) and needle in lines[candidate - 1].lower():
                return candidate

    return synctex_line


resolve_synctex_line = _resolve_synctex_line


def resolve_synctex_line_from_request(
    cache_id: str | None,
    jobname: str,
    latex: str,
    synctex_line: int,
    word: str = "",
    context: str = "",
    owner_key: str = "",
) -> int:
    source_latex = latex.strip()
    if not source_latex and (cache_id or "").strip():
        work_dir = _get_cached_compile_workspace(cache_id, owner_key=owner_key)
        if work_dir is not None:
            source_latex = _read_workspace_latex(work_dir, Path(jobname).stem or "main")
    return resolve_synctex_line(source_latex, synctex_line, word, context)


def _synctex_inverse_probe(
    synctex: str,
    work_dir: Path,
    pdf_name: str,
    page: int,
    x: float,
    y: float,
) -> dict[str, str | int] | None:
    spec = f"{page}:{x:.2f}:{y:.2f}:{pdf_name}"
    result = subprocess.run(
        [synctex, "edit", "-o", spec, "-d", str(work_dir)],
        cwd=work_dir,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=30,
        check=False,
        env=_tex_subprocess_env(),
    )
    if result.returncode != 0 and "SyncTeX result begin" not in (result.stdout or ""):
        return None
    return _parse_synctex_cli_output(result.stdout or "")


def _synctex_inverse_with_workdir(
    synctex: str,
    work_dir: Path,
    pdf_name: str,
    page: int,
    x: float,
    y: float,
) -> dict[str, str | int | float] | None:
    hit = _synctex_inverse_probe(synctex, work_dir, pdf_name, page, x, y)
    if not hit:
        return None
    return {
        "file": hit["file"],
        "line": hit["line"],
        "column": hit.get("column", -1),
        "page": page,
        "x": x,
        "y": y,
    }


def _best_candidate_yscan(
    synctex: str,
    work_dir: Path,
    pdf_name: str,
    page: int,
    x: float,
    y: float,
    candidates: list[int],
) -> int:
    best_line = candidates[0]
    best_score = 10_000
    for dy in range(-40, 41, 8):
        probe = _synctex_inverse_probe(synctex, work_dir, pdf_name, page, x, y + dy)
        if not probe:
            continue
        probe_line = int(probe.get("line", 0))
        for candidate in candidates:
            score = abs(dy) + abs(probe_line - candidate)
            if score < best_score:
                best_score = score
                best_line = candidate
                if score == 0:
                    return best_line
    return best_line


def parse_synctex_inverse_disambiguated(
    synctex_gz_b64: str,
    pdf_b64: str,
    page: int,
    x: float,
    y: float,
    jobname: str = "main",
    word: str = "",
    latex: str = "",
    context: str = "",
    cache_id: str | None = None,
    owner_key: str = "",
) -> dict[str, str | int | float] | None:
    """Inverse SyncTeX with y-scan when the same word appears on multiple lines."""
    synctex = find_synctex()
    if not synctex:
        return None

    safe_job = Path(jobname).stem or "main"
    pdf_name = f"{safe_job}.pdf"
    synctex_name = f"{safe_job}.synctex.gz"

    work_dir = _get_cached_compile_workspace(cache_id, owner_key=owner_key)
    temp_dir: tempfile.TemporaryDirectory[str] | None = None
    if work_dir is not None:
        if not (work_dir / pdf_name).is_file() or not (work_dir / synctex_name).is_file():
            work_dir = None

    if work_dir is None:
        if not synctex_gz_b64 or not pdf_b64:
            return None
        try:
            pdf_bytes = base64.b64decode(pdf_b64)
            synctex_bytes = base64.b64decode(synctex_gz_b64)
        except (OSError, ValueError):
            return None
        temp_dir = tempfile.TemporaryDirectory(prefix="edico-synctex-")
        work_dir = Path(temp_dir.name)
        (work_dir / pdf_name).write_bytes(pdf_bytes)
        (work_dir / synctex_name).write_bytes(synctex_bytes)

    assert work_dir is not None
    source_latex = latex.strip() or _read_workspace_latex(work_dir, safe_job)

    try:
        base = _synctex_inverse_with_workdir(synctex, work_dir, pdf_name, page, x, y)
        if not base:
            return None

        ctx_line = (
            _resolve_line_by_context(source_latex, context, int(base.get("line", 0)), word)
            if context.strip() and word.strip() and source_latex.strip()
            else None
        )
        if ctx_line:
            return {
                "file": str(base.get("file", "main.tex")),
                "line": ctx_line,
                "column": int(base.get("column", -1)),
                "page": page,
                "x": x,
                "y": y,
            }

        candidates = _lines_containing_word(source_latex, word) if word.strip() and source_latex.strip() else []
        if len(candidates) > 1:
            raw_line = int(base.get("line", 0))
            if raw_line in candidates:
                return {
                    "file": str(base.get("file", "main.tex")),
                    "line": raw_line,
                    "column": int(base.get("column", -1)),
                    "page": page,
                    "x": x,
                    "y": y,
                }

        if len(candidates) <= 1:
            return base

        best_line = _best_candidate_yscan(synctex, work_dir, pdf_name, page, x, y, candidates)
        return {
            "file": str(base.get("file", "main.tex")),
            "line": best_line,
            "column": int(base.get("column", -1)),
            "page": page,
            "x": x,
            "y": y,
        }
    finally:
        if temp_dir is not None:
            temp_dir.cleanup()
