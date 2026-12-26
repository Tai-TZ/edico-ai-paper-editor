"""The Word review copy keeps the paper's structure, numbering and references."""

from __future__ import annotations

import io

from docx import Document
from PIL import Image

from src.services.docx_export import build_docx, expand_inputs, images_from_assets

MAIN = r"""\documentclass{article}
\title{Deep Results}
\author{Ann Owner \and Bob Editor}
\begin{document}
\maketitle
\begin{abstract}We study \emph{things}.\end{abstract}
\section{Introduction}\label{sec:intro}
Prior work \cite{he2016,lecun2015} shows 50\% gains.\footnote{On ImageNet.} See Section~\ref{sec:method}, Fig.~\ref{fig:plot}, Table~\ref{tab:res} and Eq.~\eqref{eq:e}.
\input{sections/method}
\begin{figure}[t]\centering\includegraphics[width=0.5\linewidth]{fig/plot}\caption{A \textbf{plot}.}\label{fig:plot}\end{figure}
\begin{table}[h]\caption{Results}\label{tab:res}\begin{tabular}{lr}\toprule Model & Acc \\ \midrule Ours & 91.2 \\ \bottomrule\end{tabular}\end{table}
\begin{equation}E = mc^2 \label{eq:e}\end{equation}
\begin{itemize}\item First \textit{point}\item Second\end{itemize}
\bibliography{refs}
\end{document}
"""
METHOD = "\\section{Method}\\label{sec:method}\nWe use $x^2$ and \\texttt{code}.\n\\subsection{Details}\nText with \\unknownmacro{kept} words.\n"
BIB = (
    "@article{he2016, author={He, Kaiming and Zhang, X.}, title={Deep Residual Learning}, journal={CVPR}, year={2016}}\n"
    "@article{lecun2015, author={LeCun, Yann}, title={Deep learning}, journal={Nature}, year={2015}}"
)


def _png() -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (40, 20), (200, 0, 0)).save(buf, format="PNG")
    return buf.getvalue()


def _paragraphs(data: bytes) -> list[tuple[str, str]]:
    return [(p.style.name, p.text) for p in Document(io.BytesIO(data)).paragraphs]


def test_structure_numbering_and_references():
    files = {"main.tex": MAIN, "sections/method.tex": METHOD, "refs.bib": BIB}
    result = build_docx(files, "main.tex", images={"fig/plot.png": _png()}, style="ieee")
    paragraphs = _paragraphs(result.data)
    texts = [text for _, text in paragraphs]
    assert ("Title", "Deep Results") in paragraphs
    assert "Ann Owner, Bob Editor" in texts
    assert ("Heading 1", "1 Introduction") in paragraphs and ("Heading 2", "2.1 Details") in paragraphs
    intro = next(t for t in texts if t.startswith("Prior work"))
    assert intro.startswith("Prior work [1, 2] shows 50% gains.1 See Section 2, Fig. 1, Table 1 and Eq. (1).")
    assert "Text with kept words." in texts  # unknown command: its text stays
    assert "Figure 1. A plot." in texts and "Table 1. Results" in texts
    assert "E = mc^2    (1)" in texts
    assert ("List Bullet", "First point") in paragraphs
    assert "1. On ImageNet." in texts
    assert texts[-2:] == [
        "[1] K. He and X. Zhang, “Deep Residual Learning,” CVPR, 2016.",
        "[2] Y. LeCun, “Deep learning,” Nature, 2015.",
    ]
    doc = Document(io.BytesIO(result.data))
    assert [[c.text for c in row.cells] for row in doc.tables[0].rows] == [["Model", "Acc"], ["Ours", "91.2"]]
    assert len(doc.inline_shapes) == 1
    assert result.warnings == []


def test_apa_citations_and_honest_warnings():
    body = (
        "\\documentclass{article}\\begin{document}As shown \\citep{he2016} and \\cite{ghost}, "
        "see \\ref{nowhere}.\\includegraphics{missing.png}\\end{document}"
    )
    result = build_docx({"main.tex": body, "refs.bib": BIB}, "main.tex", images={}, style="apa")
    text = " ".join(t for _, t in _paragraphs(result.data))
    assert "(He et al., 2016)" in text and "(ghost)" in text and "see ??" in text
    assert "[Figure: missing.png]" in text
    assert any("ghost" in w for w in result.warnings)
    assert any("nowhere" in w for w in result.warnings)
    assert any("missing.png" in w for w in result.warnings)


def test_inputs_are_bounded_and_broken_latex_still_converts():
    warnings: list[str] = []
    files = {"main.tex": "A \\input{b} Z", "b.tex": "B \\input{main} \\input{nope}"}
    assert expand_inputs(files, "main.tex", warnings).split() == ["A", "B", "Z"]
    assert warnings == ["Not found: nope"]
    # Unclosed groups and environments: tolerant parsing still produces a document.
    result = build_docx({"main.tex": "\\begin{document}\\textbf{open \\begin{itemize}\\item x"}, "main.tex", images={})
    assert result.data[:2] == b"PK"


def test_files_that_read_each_other_many_times_stay_within_the_size_limit(monkeypatch):
    monkeypatch.setattr("src.services.docx_export.MAX_SOURCE_CHARS", 50_000)
    files = {
        "main.tex": "\\input{a}" * 1000,
        "a.tex": "\\input{b}" * 1000,
        "b.tex": "x" * 30_000,
    }
    assert len(expand_inputs(files, "main.tex", [])) <= 50_000


def test_images_from_assets_reads_data_urls():
    import base64

    png = _png()
    assets = [
        {"name": "./fig/a.png", "dataUrl": "data:image/png;base64," + base64.b64encode(png).decode()},
        {"name": "broken.png", "dataUrl": "not a data url"},
        "junk",
    ]
    assert images_from_assets(assets) == {"fig/a.png": png}
