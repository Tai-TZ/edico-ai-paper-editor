"""Real TeX: does the new loop stop at the right run, and what does it save?

A. For many kinds of papers and a series of edits: after the new loop says "settled", one more TeX run must
   give the same bytes, and the PDF must equal a build from an empty folder that ran until nothing changed.
B. Old and new code, one after the other on the same machine: TeX runs, BibTeX/biber runs, seconds.
"""
import json, os, shutil, statistics, subprocess, sys, tempfile, time, uuid
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

os.environ.setdefault("APP_ENV", "test")
sys.path.insert(0, os.getcwd())
from src.models.schemas import CompileAssetFile, CompileRequest
from src.services import latex_compile as new
from src.services import latex_compile_old as old
import base64

FILL = "The quick measurement of each sample shows a steady change over time while noise stays low in every run. "
BIB = "\n".join("@article{k%d,\n author={Author%d, A. and Writer%d, B.}, title={Title number %d}, journal={Journal}, year={20%02d}, volume={%d}, pages={1--9}}" % (i, i, i, i, i, i) for i in range(1, 31))


def para(n, cite=""):
    return "\n".join(f"Paragraph {i}. " + FILL * 5 + (f" See {cite % (i % 9 + 1)}." if cite and i % 3 == 0 else "") + "\n" for i in range(n))


def doc(cls, pre, body, end=""):
    return f"\\documentclass{cls}\n{pre}\n\\title{{T}}\\author{{A}}\n\\begin{{document}}\n{body}\n%EDIT\n{end}\n\\end{{document}}\n"


def secs(n, cite="", extra="", cmd="section"):
    return "\n".join(f"\\{cmd}{{Part {i}}}\\label{{s{i}}}\nSee \\ref{{s{(i + 1) % n}}} on page \\pageref{{s{(i + 2) % n}}}.\n\\begin{{equation}}a_{i}=b\\label{{e{i}}}\\end{{equation}} and \\ref{{e{i}}}.{extra}\n" + para(5, cite) for i in range(n))


FIG = "\\begin{figure}[t]\\centering\\rule{5cm}{3cm}\\caption{Fig}\\label{f%s}\\end{figure}\n"
NAT = "\\usepackage{natbib}"
DOCS = {
    "plain": (doc("{article}", "", para(20)), {}),
    "refs": (doc("{article}", "\\usepackage{amsmath}", secs(6)), {}),
    "toc": (doc("{article}", "", "\\maketitle\\tableofcontents\\listoffigures\\listoftables\n" + FIG % 1 + secs(40)), {}),
    "natbib": (doc("{article}", NAT, secs(6, "\\citet{k%d}"), "\\bibliographystyle{plainnat}\\bibliography{refs}"), {"refs.bib": BIB}),
    "bibtex-hyperref": (doc("{article}", "\\usepackage{hyperref,cleveref,lastpage,fancyhdr}\\pagestyle{fancy}\\cfoot{\\thepage/\\pageref{LastPage}}", "\\tableofcontents\n" + secs(6, "\\cite{k%d}", " \\cref{e1}"), "\\bibliographystyle{unsrt}\\bibliography{refs}"), {"refs.bib": BIB}),
    "biber": (doc("{article}", "\\usepackage{biblatex}\\addbibresource{refs.bib}", secs(6, "\\cite{k%d}"), "\\printbibliography"), {"refs.bib": BIB}),
    "biber-authoryear": (doc("{article}", "\\usepackage[style=authoryear]{biblatex}\\addbibresource{refs.bib}\\usepackage{hyperref}", secs(6, "\\parencite{k%d}"), "\\printbibliography"), {"refs.bib": BIB}),
    "biblatex-bibtex": (doc("{article}", "\\usepackage[backend=bibtex]{biblatex}\\addbibresource{refs.bib}", secs(4, "\\cite{k%d}"), "\\printbibliography"), {"refs.bib": BIB}),
    "thesis": (doc("{report}", NAT, "\\tableofcontents\\listoffigures\n\\include{ch/one}\\include{ch/two}\\include{ch/three}\n" + secs(3, "\\citep{k%d}", cmd="chapter"), "\\bibliographystyle{plainnat}\\bibliography{refs}"),
               {"refs.bib": BIB, **{f"ch/{n}.tex": f"\\chapter{{{n}}}\\label{{c{n}}} \\ref{{s1}} " + FIG % n + para(12, "\\citet{k%d}") for n in ("one", "two", "three")}}),
    "ieee": (doc("[conference]{IEEEtran}", "\\usepackage{cite}", secs(6, "\\cite{k%d,k3}"), "\\bibliographystyle{IEEEtran}\\bibliography{refs}"), {"refs.bib": BIB}),
    "elsarticle": (doc("[review]{elsarticle}", "\\usepackage{lineno}\\linenumbers", secs(5, "\\cite{k%d}"), "\\bibliographystyle{elsarticle-num}\\bibliography{refs}"), {"refs.bib": BIB}),
    "revtex": (doc("[aps,prl]{revtex4-2}", "", secs(5, "\\cite{k%d}"), "\\bibliography{refs}"), {"refs.bib": BIB}),
    "acmart": (doc("[sigconf]{acmart}", "", secs(5, "\\cite{k%d}"), "\\bibliographystyle{ACM-Reference-Format}\\bibliography{refs}"), {"refs.bib": BIB}),
    "llncs": (doc("{llncs}", "", secs(5, "\\cite{k%d}"), "\\bibliographystyle{splncs04}\\bibliography{refs}"), {"refs.bib": BIB}),
    "longtable": (doc("{article}", "\\usepackage{longtable,booktabs,multicol}", secs(3) + "\\begin{longtable}{lrr}" + "a long first cell & 1 & 2\\\\\n" * 120 + "wide wide wide wide & 100000 & 2\\end{longtable}"), {}),
    "tikz-remember": (doc("{article}", "\\usepackage{tikz}", secs(3) + "\\tikz[remember picture]\\node(a){A}; text \\tikz[remember picture,overlay]\\draw(a)--(current page.center);"), {}),
    "beamer": ("\\documentclass{beamer}\n\\title{T}\n\\begin{document}\n\\frame{\\titlepage}\\frame{\\tableofcontents}\n" + "\n".join(f"\\section{{S{i}}}\\begin{{frame}}{{F{i}}}\\begin{{itemize}}\\item<1-> one\\item<2-> two\\end{{itemize}}\\end{{frame}}" for i in range(8)) + "\n\\begin{frame}{Edit}x\n%EDIT\n\\end{frame}\n\\end{document}\n", {}),
    "lastpage-hook": (doc("{article}", "\\usepackage{atenddvi}\\AtEndDvi{\\special{x}}", para(20)), {}),
    "kernel-hook": (doc("{article}", "\\AddToHook{shipout/lastpage}{\\special{pdf: x}}", para(20)), {}),
    "totpages": (doc("{article}", "\\usepackage{totpages,zref-totpages}\\pagestyle{myheadings}\\markright{\\ztotpages}", para(20)), {}),
    "varioref": (doc("{article}", "\\usepackage{varioref}", secs(6, extra=" \\vref{e2}")), {}),
    "listings-todo": (doc("{article}", "\\usepackage{listings,todonotes}", "\\lstlistoflistings\\listoftodos\n" + secs(3, extra="\\todo{x}\\begin{lstlisting}[caption=c]\nint a;\n\\end{lstlisting}")), {}),
    "minitoc": (doc("{report}", "\\usepackage{minitoc}\\dominitoc", "\\tableofcontents\n" + "\\chapter{C}\\minitoc\n" + secs(4)), {}),
    "undefined": (doc("{article}", "", secs(3) + " \\ref{nowhere} \\cite{nobody}", "\\bibliographystyle{plain}\\bibliography{refs}"), {"refs.bib": BIB}),
    "thebibliography": (doc("{article}", "", secs(4, "\\cite{k%d}"), "\\begin{thebibliography}{9}" + "".join(f"\\bibitem{{k{i}}} Ref {i}." for i in range(1, 10)) + "\\end{thebibliography}"), {}),
    "nocite-star": (doc("{article}", "", para(5) + "\\nocite{*}", "\\bibliographystyle{plain}\\bibliography{refs}"), {"refs.bib": BIB}),
    "babel-vietnamese": (doc("{article}", "\\usepackage[T5]{fontenc}\\usepackage[utf8]{inputenc}\\usepackage[vietnamese]{babel}", "\\tableofcontents\n" + secs(4)), {}),
    "xelatex": (doc("{article}", "\\usepackage{fontspec,hyperref}", "\\tableofcontents\n" + secs(5, "\\cite{k%d}"), "\\bibliographystyle{plain}\\bibliography{refs}"), {"refs.bib": BIB}),
    "lualatex": (doc("{article}", "\\usepackage{luacode,hyperref}", "\\tableofcontents\n" + secs(4)), {}),
    "endnotes": (doc("{article}", "\\usepackage{endnotes}", para(6) + "x\\endnote{note one} y\\endnote{note two}", "\\theendnotes"), {}),
}


def edits(tex, files):
    cite = "\\cite{k25}" if files.get("refs.bib") else ""
    yield "first", tex, files
    yield "word", tex.replace("Paragraph 3.", "Paragraph three, reworded.", 1), files
    grown = tex.replace("Paragraph 1.", FILL * 60 + "\n\nParagraph 1.", 1)
    yield "page shift", grown, files
    yield "new section", grown.replace("%EDIT", "\\section{New one}\\label{new} \\ref{new} \\pageref{s1} text", 1) if "beamer" not in tex else grown.replace("%EDIT", "more words"), files
    if cite:
        yield "new citation", grown.replace("%EDIT", f"words {cite}", 1), files
        yield "bib entry changed", grown.replace("%EDIT", f"words {cite}", 1), {**files, "refs.bib": files["refs.bib"].replace("Title number 1}", "Title number 1 revised and longer}")}
    yield "back to first", tex, files


def assets(files):
    return [CompileAssetFile(name=n, content_base64=base64.b64encode(t.encode()).decode()) for n, t in files.items()]


def patch(mod, runs):
    real, env = mod._run_subprocess, mod._tex_subprocess_env
    mod._tex_subprocess_env = lambda **k: {**env(**k), "SOURCE_DATE_EPOCH": "1700000000", "FORCE_SOURCE_DATE": "1"}

    def counted(cmd, *a, **k):
        runs.append(Path(cmd[0]).name)
        return real(cmd, *a, **k)

    mod._run_subprocess = counted


def clean_build(work: Path, compiler: str) -> tuple[bytes, int]:
    """Sources only, in an empty folder at the same path, until the PDF stops changing."""
    pdf, last, n = work / "main.pdf", b"", 0
    engine = new.find_tex_engine(compiler)
    for n in range(1, 10):
        new._run_tex_pass(compiler, engine, work, "main.tex")
        if (work / "main.bcf").is_file():
            new._run_biber(work, "main")
        elif b"\\bibdata" in (work / "main.aux").read_bytes():
            new._run_bibtex(work, "main")
        now = pdf.read_bytes() if pdf.is_file() else b""
        if n > 2 and now == last:
            break
        last = now
    return last, n


def check(name):
    runs: list[str] = []
    patch(new, runs)
    flags = []
    real_loop = new._run_compile
    def loop(*a, **k):
        r = real_loop(*a, **k); flags.append(r.settled); return r
    new._run_compile = loop
    tex, files = DOCS[name]
    rows, cache_id = [], uuid.uuid4().hex
    for mode in ("full", "fast"):
        for step, t, f in edits(tex, files):
            new._pdf_cache.clear(); runs.clear(); flags.clear()
            before = set(new._workspaces)
            started = time.perf_counter()
            r = new.compile_latex(CompileRequest(latex=t, cache_id=cache_id + mode, compiler="auto", mode=mode, assets=assets(f)))
            took = time.perf_counter() - started
            row = {"doc": name, "mode": mode, "step": step, "ok": r.success, "runs": list(runs), "s": round(took, 2), "settled": bool(flags and flags[-1])}
            rows.append(row)
            if not r.success:
                row["error"] = r.error[:200]
                continue
            work = new._workspaces[new._workspace_cache_key(cache_id + mode, "", "")].path
            got = (work / "main.pdf").read_bytes()
            keep = Path(tempfile.mkdtemp()) / "w"
            shutil.copytree(work, keep)
            engine = new.find_tex_engine(r.compiler)
            new._run_tex_pass(r.compiler, engine, work, "main.tex")
            row["same after one more run"] = (work / "main.pdf").read_bytes() == got
            # The same sources in an emptied folder at the same path (paths can end up in the PDF).
            for p in list(work.rglob("*")):
                if p.is_file() and p.suffix not in {".tex", ".bib", ".bst", ".cls", ".sty", ".png"}:
                    p.unlink()
            want, n = clean_build(work, r.compiler)
            row["same as a clean build"], row["clean runs"] = want == got, n
            if not (row["same after one more run"] and row["same as a clean build"]) and row["settled"]:
                out = Path("lab-out") / f"{name}-{mode}-{step}".replace(" ", "_"); out.mkdir(parents=True, exist_ok=True)
                (out / "got.pdf").write_bytes(got); (out / "want.pdf").write_bytes(want)
                shutil.copy(keep / "main.log", out / "main.log"); shutil.copy(keep / "main.aux", out / "main.aux")
            shutil.rmtree(work); shutil.move(str(keep), str(work))
    return rows


def timing():
    out = []
    for name in ("plain", "refs", "bibtex-hyperref", "ieee", "biber", "thesis", "beamer"):
        tex, files = DOCS[name]
        for mod, label in ((old, "old"), (new, "new")):
            runs: list[str] = []
            patch(mod, runs)
            for mode in ("full", "fast"):
                cid = uuid.uuid4().hex
                for step, t, f in edits(tex, files):
                    if step in ("bib entry changed", "back to first"):
                        continue
                    times = []
                    for k in range(3 if step == "word" else 1):  # another word each time, so no cache answers
                        t2 = t.replace("reworded", f"reworded {k}")
                        mod._pdf_cache.clear(); runs.clear()
                        started = time.perf_counter()
                        r = mod.compile_latex(CompileRequest(latex=t2, cache_id=cid, compiler="auto", mode=mode, assets=assets(f)))
                        times.append(time.perf_counter() - started)
                    out.append({"doc": name, "code": label, "mode": mode, "step": step, "ok": r.success, "tex": sum(x in ("pdflatex", "xelatex", "lualatex") for x in runs), "bib": sum(x in ("bibtex", "biber") for x in runs), "s": round(statistics.median(times), 2)})
        broken = DOCS[name][0].replace("%EDIT", "\\input{does-not-exist}", 1)
        for mod, label in ((old, "old"), (new, "new")):
            runs = []; patch(mod, runs); cid = uuid.uuid4().hex
            mod.compile_latex(CompileRequest(latex=tex, cache_id=cid, assets=assets(files)))
            runs.clear(); started = time.perf_counter()
            r = mod.compile_latex(CompileRequest(latex=broken, cache_id=cid, assets=assets(files)))
            out.append({"doc": name, "code": label, "mode": "full", "step": "missing \\input file", "ok": r.success, "runs": list(runs), "tex": len(runs), "bib": 0, "s": round(time.perf_counter() - started, 2)})
    return out


if __name__ == "__main__":
    Path("lab-out").mkdir(exist_ok=True)
    if sys.argv[1] == "timing":
        t = timing()
        json.dump(t, open("lab-out/timing.json", "w"))
        for r in t:
            print(f"{r['doc']:16s} {r['mode']:4s} {r['step']:20s} {r['code']}  tex {r['tex']}  bib {r['bib']}  {r['s']:6.2f}s  {'' if r['ok'] else 'FAILED'}")
        sys.exit()
    shard, shards = int(sys.argv[2]), int(sys.argv[3])
    names = sys.argv[4:] or list(DOCS)[shard::shards]
    with ProcessPoolExecutor(os.cpu_count()) as pool:
        rows = [row for part in pool.map(check, names) for row in part]
    json.dump(rows, open(f"lab-out/truth-{shard}.json", "w"))
    bad = 0
    for r in rows:
        ok = r["ok"] and (not r["settled"] or (r["same after one more run"] and r["same as a clean build"]))
        bad += not ok
        print("ok " if ok else "BAD", json.dumps(r))
    print("checked", len(rows), "bad", bad, "not settled", sum(not r["settled"] for r in rows))
