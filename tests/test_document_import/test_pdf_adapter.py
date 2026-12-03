import pytest

from src.services.document_import import DocumentImportError, convert_document
from src.services.document_import.blocks import AbstractBlock, HeadingBlock, ListItemBlock, ParagraphBlock
from src.services.document_import.pdf_adapter import (
    PdfLine,
    PdfWord,
    build_pdf_blocks,
    classify_headings,
    detect_gutter,
    join_lines,
    layout_page_lines,
    normalize_pdf_text,
    remove_page_furniture,
)
from tests.test_document_import.builders import PdfText, build_pdf

# ── Pure helpers ─────────────────────────────────────────────────────────────


def _line(text, top, *, page=0, size=10.0, bold=False, x0=72.0, x1=None, column=0, height=792.0):
    return PdfLine(
        page=page,
        text=text,
        x0=x0,
        x1=x1 if x1 is not None else x0 + 5.0 * len(text),
        top=top,
        bottom=top + size,
        size=size,
        bold=bold,
        column=column,
        page_height=height,
    )


def test_join_lines_dehyphenates_only_lowercase_continuations():
    assert join_lines(["the algo-", "rithm works"]) == "the algorithm works"
    assert join_lines(["state-", "Of-the-art"]) == "state-Of-the-art"
    assert join_lines(["co\u00ad", "operate"]) == "cooperate"
    assert join_lines(["one", "", "two"]) == "one two"


def test_normalize_pdf_text_expands_ligatures_and_drops_cid_glyphs():
    assert normalize_pdf_text("ﬁrst (cid:12)eﬀect") == ("first effect", 1)
    assert normalize_pdf_text("Vie\u0302\u0323t")[0] == "Việt"


def test_remove_page_furniture_drops_repeated_headers_and_page_numbers():
    lines = []
    for page in range(3):
        lines += [
            _line("Journal of Tests, Vol. 3", 30, page=page),
            _line(f"Body text on page {page}.", 300, page=page),
            _line(str(page + 1), 700, page=page),
        ]
    kept = remove_page_furniture(lines, 3)
    assert [line.text for line in kept] == ["Body text on page 0.", "Body text on page 1.", "Body text on page 2."]


def test_remove_page_furniture_keeps_unique_margin_text():
    lines = [_line("A Unique Title", 40), _line("Body.", 300), _line("Body 2.", 300, page=1)]
    assert len(remove_page_furniture(lines, 2)) == 3


def test_classify_headings_numbered_size_caps_and_roman():
    lines = [
        _line("1 Introduction", 100, bold=True, size=12),
        _line("2.1 Data Collection", 120),  # multi-level number, short line
        _line("RELATED WORK", 140),
        _line("Large Unnumbered Heading", 160, size=14),
        _line("1. Short list item", 180),  # single-level number, plain text: a list item, not a heading
        _line("This is a regular sentence that ends with a period.", 200),
        _line("Figure 2: Not a heading", 220, bold=True),
    ]
    found = classify_headings(lines, 10.0)
    assert found[0].level == 1 and found[0].kind == "numbered"
    assert found[1].level == 2
    assert found[2].kind == "caps" and found[2].level == 1
    assert found[3].kind == "size"
    assert 4 not in found and 5 not in found and 6 not in found

    ieee = [_line("I. INTRODUCTION", 100), _line("A. Background Theory", 120), _line("A. Smith", 140, page=1)]
    found = classify_headings(ieee, 10.0)
    assert found[0].level == 1 and found[1].level == 2


def test_build_blocks_paragraphs_headings_abstract_and_lists():
    lines = [
        _line("Learning to Import Papers", 60, size=20),
        _line("Jane Doe, University of Somewhere", 90, size=12),  # front matter, not a heading
        _line("Abstract", 120, bold=True),
        _line("We convert PDFs into LaTeX.", 135, x1=300),
        _line("1 Introduction", 170, size=12, bold=True),
        _line("Modern parsers use many algo-", 190, x1=540),
        _line("rithms to recover structure and they", 202, x1=540),
        _line("work well in practice.", 214, x1=250),
        _line("A second paragraph starts after a gap and", 240, x1=540),
        _line("continues here.", 252, x1=200),
        _line("• first point", 270, x1=200),
        _line("• second point", 282, x1=200),
    ]
    title, blocks, heading_count = build_pdf_blocks(lines, 1)
    assert title == "Learning to Import Papers"
    assert heading_count == 1
    assert isinstance(blocks[0], ParagraphBlock) and blocks[0].plain.startswith("Jane Doe")
    assert isinstance(blocks[1], AbstractBlock) and blocks[1].paragraphs == ["We convert PDFs into LaTeX."]
    assert isinstance(blocks[2], HeadingBlock) and blocks[2].latex == "Introduction"
    assert blocks[3].plain == "Modern parsers use many algorithms to recover structure and they work well in practice."
    assert blocks[4].plain == "A second paragraph starts after a gap and continues here."
    assert [b.latex for b in blocks[5:]] == ["first point", "second point"]
    assert all(isinstance(b, ListItemBlock) and not b.ordered for b in blocks[5:])


def _column_words(x0: float, x1: float, top: float, text: str) -> list[PdfWord]:
    words = text.split()
    step = (x1 - x0) / len(words)
    return [
        PdfWord(text=word, x0=x0 + i * step, x1=x0 + (i + 1) * step - 3, top=top, bottom=top + 10, size=10)
        for i, word in enumerate(words)
    ]


def test_two_column_page_is_read_column_by_column():
    words = [PdfWord("Two Column Title Spanning Both", 150, 460, 60, 76, 16)]
    for row in range(12):
        top = 120 + row * 12
        words += _column_words(72, 300, top, f"left{row} alpha beta gamma delta")
        words += _column_words(312, 540, top, f"right{row} alpha beta gamma delta")
    assert detect_gutter(words, 612) is not None

    lines = layout_page_lines(words, 612, 792, 0)
    texts = [line.text for line in lines]
    assert texts[0] == "Two Column Title Spanning Both"
    assert [t.split()[0] for t in texts[1:13]] == [f"left{i}" for i in range(12)]
    assert [t.split()[0] for t in texts[13:]] == [f"right{i}" for i in range(12)]
    assert {line.column for line in lines[1:13]} == {1}


def test_single_column_page_has_no_gutter():
    words = []
    for row in range(40):
        words += _column_words(72, 540, 100 + row * 12, "one two three four five six seven eight nine ten eleven")
    assert detect_gutter(words, 612) is None


# ── End-to-end with a generated PDF ──────────────────────────────────────────


def _sample_pdf() -> bytes:
    header = PdfText("Preprint - Do not distribute", y=30, size=8)
    page_one = [
        header,
        PdfText("A Study of Import Quality", y=80, size=20, x=150),
        PdfText("Jane Doe, University of Somewhere", y=110, size=12, x=200),
        PdfText("Abstract", y=150, bold=True),
        PdfText("We measure conversion quality for 50% & more of cases.", y=166),
        PdfText("1 Introduction", y=200, size=12, bold=True),
        PdfText("Document conversion relies on robust algo-", y=222),
        PdfText("rithms that recover headings and paragraphs from", y=234),
        PdfText("plain text lines.", y=246),
        PdfText("A second paragraph follows after a larger gap.", y=272),
        PdfText("2.1 Methods", y=300, size=11, bold=True),
        PdfText("We used a small corpus.", y=320),
        PdfText("RESULTS", y=350),
        PdfText("Accuracy was high.", y=370),
        PdfText("1", y=750, x=300),
    ]
    page_two = [
        header,
        PdfText("2 Discussion", y=100, size=12, bold=True),
        PdfText("The approach generalizes to other formats.", y=122),
        PdfText("2", y=750, x=300),
    ]
    return build_pdf([page_one, page_two])


def test_pdf_end_to_end_headings_paragraphs_and_cleanup():
    project = convert_document(_sample_pdf(), "quality-study.pdf")
    tex = project.main_content
    body = tex.split(r"\maketitle", 1)[1]

    assert project.source_format == "pdf"
    assert project.assets == []
    assert project.name == "A Study of Import Quality"
    assert r"\title{A Study of Import Quality}" in tex
    assert "\\begin{abstract}\nWe measure conversion quality for 50\\% \\& more of cases.\n\\end{abstract}" in body
    assert r"\section{Introduction}" in body
    assert r"\subsection{Methods}" in body
    assert r"\section{RESULTS}" in body
    assert r"\section{Discussion}" in body
    assert (
        "Document conversion relies on robust algorithms that recover headings and paragraphs from plain text lines."
        in body
    )
    assert "plain text lines.\n\nA second paragraph follows after a larger gap." in body
    assert "Jane Doe, University of Somewhere" in body
    assert r"\section{Jane" not in body
    assert "Preprint" not in tex
    assert "\n1\n" not in body and "\n2\n" not in body
    assert (
        body.index(r"\section{Introduction}")
        < body.index(r"\subsection{Methods}")
        < body.index(r"\section{Discussion}")
    )

    codes = [warning.code for warning in project.warnings]
    assert codes == ["pdf_text_only"]
    assert "% - PDF import is lossy" in tex


def test_pdf_without_headings_warns():
    pdf = build_pdf([[PdfText("Just one plain sentence of body text.", y=100)]])
    project = convert_document(pdf, "plain.pdf")
    assert {w.code for w in project.warnings} == {"pdf_text_only", "pdf_no_headings"}
    assert "Just one plain sentence of body text." in project.main_content
    assert project.name == "plain"


def test_pdf_without_text_is_rejected():
    with pytest.raises(DocumentImportError) as info:
        convert_document(build_pdf([[]]), "scan.pdf")
    assert info.value.code == "pdf_no_text"
    assert info.value.status_code == 422


def test_corrupt_pdf_is_rejected():
    with pytest.raises(DocumentImportError) as info:
        convert_document(b"%PDF-1.4\nthis is not a real pdf body", "broken.pdf")
    assert info.value.code in {"pdf_invalid", "pdf_no_text"}


# --- tables and figures ---------------------------------------------------------------------------


def test_clean_table_rows_keeps_tables_and_rejects_prose():
    from src.services.document_import.pdf_adapter import clean_table_rows

    assert clean_table_rows([["Model", None, "Acc"], ["Ours", "", "91.2"], [None, None, None]]) == [
        ["Model", "Acc"],
        ["Ours", "91.2"],
    ]
    assert clean_table_rows([["one column"], ["still one"]]) is None
    assert clean_table_rows([["only", "one row"]]) is None
    assert clean_table_rows([["x" * 400, "y"], ["a", "b"]]) is None  # prose between two rules
    assert clean_table_rows([["a", ""], ["b", ""], ["c", "d"]]) is None  # mostly single-cell lines
    # A booktabs body arrives as one row with a line per row; wrapped text in one cell stays joined.
    assert clean_table_rows([["H1", "H2"], ["a\nb", "1\n2"]]) == [["H1", "H2"], ["a", "1"], ["b", "2"]]
    assert clean_table_rows([["H1", "H2"], ["long text\nwrapped", "1"]]) == [["H1", "H2"], ["long text wrapped", "1"]]


def test_attach_captions_takes_the_nearby_label():
    from src.services.document_import.blocks import FigureBlock, ParagraphBlock, TableBlock, TableCell
    from src.services.document_import.pdf_adapter import attach_captions

    blocks = [
        ParagraphBlock(latex="Table 1: Main results", plain="Table 1: Main results"),
        TableBlock(rows=[[TableCell(latex="a")]]),
        FigureBlock(path="figures/figure1.png"),
        ParagraphBlock(latex="Hình 2. Bản đồ", plain="Hình 2. Bản đồ"),
        ParagraphBlock(latex="Body.", plain="Body."),
    ]
    out = attach_captions(blocks)
    assert [type(b).__name__ for b in out] == ["TableBlock", "FigureBlock", "ParagraphBlock"]
    assert out[0].caption == "Main results" and out[1].caption == "Bản đồ"


def _booktabs_pdf() -> bytes:
    from tests.test_document_import.builders import PdfPicture, PdfRule, PdfText, build_pdf

    texts = [
        PdfText("Results", y=60, size=14, bold=True),
        PdfText("Our model is compared with the baseline below.", y=90),
        PdfText("Table 1: Accuracy on the test set", y=120),
        PdfText("Model", y=150, x=150),
        PdfText("Accuracy", y=150, x=330),
        PdfText("Ours", y=175, x=150),
        PdfText("91.2", y=175, x=330),
        PdfText("Baseline", y=195, x=150),
        PdfText("87.5", y=195, x=330),
        PdfText("The gain is consistent across seeds.", y=240),
        PdfText("Figure 1: A red square", y=420),
        PdfText("That is all.", y=520),
    ]
    rules = [PdfRule(140, 420, 142), PdfRule(140, 420, 168), PdfRule(140, 420, 212)]
    return build_pdf([texts], rules={0: rules}, pictures={0: [PdfPicture(150, 280, 160, 120)]})


def test_booktabs_table_and_image_are_rebuilt():
    from src.services.document_import.pdf_adapter import convert_pdf

    project = convert_pdf(_booktabs_pdf(), "results.pdf")
    body = project.main_content
    assert "\\caption{Accuracy on the test set}" in body
    assert "Model & Accuracy \\\\" in body and "Ours & 91.2 \\\\" in body and "Baseline & 87.5 \\\\" in body
    # The cells are not repeated as paragraphs, and the caption line is not left behind.
    assert body.count("91.2") == 1 and "Table 1:" not in body
    assert body.index("compared with the baseline") < body.index("\\begin{table}") < body.index("consistent across")
    assert [a.name for a in project.assets] == ["figures/figure1.png"]
    assert project.assets[0].data[:4] == b"\x89PNG"
    assert "\\includegraphics" in body and "\\caption{A red square}" in body
    assert body.index("\\begin{figure}") < body.index("That is all.")
    assert any("1 table(s) and 1 image(s) were rebuilt" in w.message for w in project.warnings)


def test_full_grid_table_is_rebuilt():
    from src.services.document_import.pdf_adapter import convert_pdf
    from tests.test_document_import.builders import PdfBox, PdfRule, PdfText, build_pdf

    texts = [PdfText("Intro text here.", y=60), PdfText("A", y=110, x=110), PdfText("B", y=110, x=210)]
    texts += [PdfText("1", y=135, x=110), PdfText("2", y=135, x=210)]
    grid = [PdfRule(100, 300, y) for y in (100, 125, 150)] + [PdfBox(x, 100, 150) for x in (100, 200, 300)]
    body = convert_pdf(build_pdf([texts], rules={0: grid}), "grid.pdf").main_content
    assert "A & B \\\\" in body and "1 & 2 \\\\" in body


def test_small_images_are_not_figures():
    from src.services.document_import.pdf_adapter import convert_pdf
    from tests.test_document_import.builders import PdfPicture, PdfText, build_pdf

    pdf = build_pdf([[PdfText("Logo only.", y=60)]], pictures={0: [PdfPicture(72, 100, 20, 20)]})
    assert convert_pdf(pdf, "logo.pdf").assets == []


def test_table_in_a_real_pdflatex_pdf_is_rebuilt():
    """End to end on a PDF that pdflatex wrote (runs in the TeX Live job; skipped without TeX)."""
    import base64

    from src.models.schemas import CompileRequest
    from src.services import latex_compile as lc
    from src.services.document_import.pdf_adapter import convert_pdf

    if not lc.find_pdflatex():
        return
    source = r"""\documentclass{article}
\usepackage{booktabs}
\begin{document}
\section{Results}
We compare two models.
\begin{table}[h]\centering
\caption{Accuracy on the test set}
\begin{tabular}{lr}\toprule Model & Accuracy \\ \midrule Ours & 91.2 \\ Baseline & 87.5 \\ \bottomrule\end{tabular}
\end{table}
The gain holds across seeds.
\end{document}
"""
    result = lc.compile_latex(CompileRequest(latex=source, compiler="pdflatex"))
    assert result.success, result.error
    body = convert_pdf(base64.b64decode(result.pdf_base64), "real.pdf").main_content
    assert "Ours & 91.2 \\\\" in body and "Baseline & 87.5 \\\\" in body
    assert body.count("91.2") == 1


def test_rows_from_words_keeps_words_whole_in_booktabs_columns():
    """Left- and right-aligned columns with only horizontal rules: no column edge inside a word."""
    from src.services.document_import.pdf_adapter import PdfWord, clean_table_rows, rows_from_words

    def w(text, x0, x1, top):
        return PdfWord(text=text, x0=x0, x1=x1, top=top, bottom=top + 8, size=10)

    words = [
        w("Model", 200, 226, 100),
        w("Accuracy", 282, 320, 100),
        w("Ours", 200, 219, 114),
        w("91.2", 303, 320, 114),
        w("Proposed", 200, 238, 126),
        w("method", 241.3, 270, 126),
        w("93.0", 303, 320, 126),
    ]
    rows = clean_table_rows(rows_from_words(words))
    assert rows == [["Model", "Accuracy"], ["Ours", "91.2"], ["Proposed method", "93.0"]]


def test_rows_from_words_handles_no_words():
    from src.services.document_import.pdf_adapter import rows_from_words

    assert rows_from_words([]) == []
