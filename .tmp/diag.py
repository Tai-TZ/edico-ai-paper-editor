"""Why does the "bibtex" test paper need a second TeX run after a small edit? Shows what each run changed."""
import base64, difflib, io, os, sys

os.environ.setdefault("APP_ENV", "test")
sys.path.insert(0, os.getcwd())
import pdfplumber
from src.services import latex_compile as lc
from tests.test_services import test_latex_compile_runs as t

seen, runs = [], []
real_state, real_run, real_env = lc._read_back_state, lc._run_subprocess, lc._tex_subprocess_env


def files(work_dir):
    out = {}
    for p in sorted(work_dir.rglob("*")):
        name = p.name.lower()
        if name.endswith(lc._NOT_READ_BACK_SUFFIXES) or not p.is_file():
            continue
        c = p.read_bytes()
        out[p.relative_to(work_dir).as_posix()] = lc._aux_read_back(c) if name.endswith(".aux") else c
    return out


def state(work_dir):
    seen.append(files(work_dir))
    return real_state(work_dir)


def run(cmd, *a, **k):
    runs.append(os.path.basename(cmd[0]))
    return real_run(cmd, *a, **k)


lc._read_back_state, lc._run_subprocess = state, run
lc._tex_subprocess_env = lambda **k: real_env(**k) | {"SOURCE_DATE_EPOCH": "1700000000", "FORCE_SOURCE_DATE": "1"}


def show(label, result):
    with pdfplumber.open(io.BytesIO(base64.b64decode(result.pdf_base64))) as pdf:
        pages = len(pdf.pages)
        last = pdf.pages[-1]
        words = last.extract_words()
        low = max((w["bottom"] for w in words[:-1]), default=0)
    print(f"  {label}: runs {runs}, {pages} pages, last page has {len(words)} words, text down to {low:.0f} of {last.height:.0f} pt")
    for i in range(1, len(seen)):
        for name in sorted(set(seen[i - 1]) | set(seen[i])):
            a, b = seen[i - 1].get(name, b""), seen[i].get(name, b"")
            if a != b:
                diff = [d for d in difflib.unified_diff(a.decode(errors="replace").splitlines(), b.decode(errors="replace").splitlines(), lineterm="", n=0) if not d.startswith(("---", "+++", "@@"))]
                print(f"    run {i} changed {name}: {len(diff)} lines", diff[:8])
    seen.clear()
    runs.clear()


for name, (pre, body, assets) in t.REAL_PAPERS.items():
    print(name)
    show("first", t._compile(body, preamble=pre, assets=assets))
    for label, edited in {
        "words after the end": body + "\nA few more words.",
        "one word for another": body.replace("quick", "brief", 1),
        "one more sentence in the first section": body.replace("The quick", "One more sentence here. The quick", 1),
    }.items():
        t._compile(body, preamble=pre, assets=assets)
        seen.clear(), runs.clear()
        show(label, t._compile(edited, preamble=pre, assets=assets))
