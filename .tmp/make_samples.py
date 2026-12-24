"""Real SyncTeX files with ground truth: every source line of text carries its own unique word."""
import json, shutil, struct, subprocess, sys, zlib
from pathlib import Path

OUT = Path(sys.argv[1]).resolve()
FILL = "the quick measurement of each sample shows a steady change over time while noise stays low"


def png(path: Path, w: int = 480, h: int = 240) -> None:
    raw = b"".join(b"\0" + bytes([200 - (y % 64)] * w) for y in range(h))
    chunk = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d))
    path.write_bytes(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 0, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b""))


class Doc:
    def __init__(self) -> None:
        self.lines: list[str] = []

    def raw(self, *lines: str) -> "Doc":
        self.lines += lines
        return self

    def text(self, count: int, long: bool = False) -> "Doc":
        """A paragraph of `count` source lines (or one very long line), each with a unique word."""
        for _ in range(count):
            n = len(self.lines) + 1
            self.lines.append(f"Mark{n}x {FILL} " + (f"{FILL}. " * 6 if long else "") + "end.")
        self.lines.append("")
        return self

    def mark(self, before: str, after: str = "") -> "Doc":
        self.lines.append(f"{before}Mark{len(self.lines) + 1}x{after}")
        return self

    def write(self, path: Path) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text("\n".join(self.lines) + "\n", encoding="utf-8")


def body(doc: Doc, sections: int) -> Doc:
    for i in range(sections):
        doc.mark("\\section{Heading ", f"}}\\label{{sec:{i}}}").text(4).text(1, long=True).text(3)
        doc.raw("\\begin{equation}", f"  a_{{{i}}} = \\sum_{{k=1}}^{{n}} x_k^2 + \\frac{{1}}{{2}}", f"  \\label{{eq:{i}}}", "\\end{equation}")
        doc.text(2).raw("\\begin{itemize}").mark("  \\item ", " first point").mark("  \\item ", " second point").raw("\\end{itemize}")
        doc.mark("\\subsection{Sub ", "}").text(3)
        doc.raw("\\begin{figure}[t]", "  \\centering", "  \\includegraphics[width=0.6\\linewidth]{figures/plot.png}").mark("  \\caption{Caption ", "}").raw("\\end{figure}")
        doc.raw("\\begin{table}[h]", "  \\centering", "  \\begin{tabular}{lr}", "    \\toprule").mark("    ", " & 1 \\\\").mark("    ", " & 2 \\\\").raw("    \\bottomrule", "  \\end{tabular}").mark("  \\caption{Table ", "}").raw("\\end{table}")
        doc.mark("Sentence with a note\\footnote{Note ", " text.} and a reference~\\cite{one}.").raw("")
    return doc


PRE = ["\\usepackage{amsmath,graphicx,booktabs}"]
article = Doc().raw("\\documentclass[11pt]{article}", *PRE, "\\usepackage{hyperref}", "\\title{A sample}", "\\author{A. Author}", "\\begin{document}", "\\maketitle", "\\tableofcontents", "\\begin{abstract}").text(3).raw("\\end{abstract}")
body(article, 3).raw("\\begin{thebibliography}{9}").mark("\\bibitem{one} ", " A reference.").raw("\\end{thebibliography}", "\\end{document}")

two = Doc().raw("\\documentclass[conference]{IEEEtran}", *PRE, "\\title{Two columns}", "\\author{A. Author}", "\\begin{document}", "\\maketitle", "\\begin{abstract}").text(3).raw("\\end{abstract}")
body(two, 1).raw("\\input{sections/method}", "\\include{chapters/results}").text(3).raw("\\begin{thebibliography}{9}").mark("\\bibitem{one} ", " A reference.").raw("\\end{thebibliography}", "\\end{document}")

slides = Doc().raw("\\documentclass{beamer}", "\\usepackage{booktabs}", "\\title{Slides}", "\\begin{document}", "\\frame{\\titlepage}")
for i in range(4):
    slides.mark("\\begin{frame}{Frame ", "}").raw("\\begin{itemize}").mark("  \\item<1-> ", " one").mark("  \\item<2-> ", " two").raw("\\end{itemize}", "\\end{frame}")
slides.raw("\\end{document}")

SAMPLES = {
    "article-pdflatex": ("pdflatex", {"main.tex": article}),
    "article-xelatex": ("xelatex", {"main.tex": article}),
    "article-lualatex": ("lualatex", {"main.tex": article}),
    "columns-pdflatex": ("pdflatex", {"main.tex": two, "sections/method.tex": body(Doc(), 1), "chapters/results.tex": body(Doc(), 1)}),
    "slides-pdflatex": ("pdflatex", {"main.tex": slides}),
}

for name, (engine, files) in SAMPLES.items():
    if not shutil.which(engine):
        print(name, "skipped: no", engine)
        continue
    work = OUT / name
    (work / "figures").mkdir(parents=True)
    png(work / "figures" / "plot.png")
    for rel, doc in files.items():
        doc.write(work / rel)
    for _ in range(3):
        run = subprocess.run([engine, "-interaction=batchmode", "-synctex=1", "-file-line-error", "main.tex"], cwd=work, capture_output=True, text=True)
    view = {}
    for rel, doc in files.items():
        for line in range(1, len(doc.lines) + 1):
            out = subprocess.run(["synctex", "view", "-i", f"{line}:0:{rel}", "-o", "main.pdf"], cwd=work, capture_output=True, text=True).stdout
            hits, hit = [], {}
            for row in out.splitlines():
                key, _, value = row.partition(":")
                if key == "Page":
                    hit = {}
                    hits.append(hit)
                if key in ("Page", "x", "y", "h", "v", "W", "H") and hits:
                    hit[key] = float(value)
            view[f"{rel}:{line}"] = hits
    (work / "view.json").write_text(json.dumps(view))
    import pdfplumber
    clicks = []
    with pdfplumber.open(work / "main.pdf") as pdf:
        for number, page in enumerate(pdf.pages, 1):
            for word in page.extract_words():
                x, y = (word["x0"] + word["x1"]) / 2, (word["top"] + word["bottom"]) / 2
                out = subprocess.run(["synctex", "edit", "-o", f"{number}:{x:.2f}:{y:.2f}:main.pdf"], cwd=work, capture_output=True, text=True).stdout
                hit = dict(row.partition(":")[::2] for row in out.splitlines() if row.startswith(("Input:", "Line:", "Column:")))
                clicks.append({"page": number, "x": round(x, 2), "y": round(y, 2), "word": word["text"], **hit})
    (work / "edit.json").write_text(json.dumps(clicks))
    print(name, "exit", run.returncode, "pdf", (work / "main.pdf").is_file(), "synctex", (work / "main.synctex.gz").stat().st_size, "lines with a hit", sum(map(bool, view.values())), "of", len(view))
