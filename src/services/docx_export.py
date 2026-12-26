"""A Word (.docx) review copy of a LaTeX paper.

Many supervisors, co-authors and reviewers read and comment in Word. This turns the paper's LaTeX
into a plain, readable .docx: headings, paragraphs, bold/italic/monospace, lists, footnotes (as
numbered notes at the end), figures (from the project's images), tables (as Word tables),
numbered references to sections, figures, tables and equations, and a reference list built from the
.bib in the chosen style. Equations are kept as LaTeX source, and anything Word cannot show the way
LaTeX typesets it is noted, not imitated. It is a copy to read and comment on, not the submission.

Deterministic: the text is the paper's own; nothing is rewritten, completed or guessed.
"""

from __future__ import annotations

import base64
import io
import re
from dataclasses import dataclass, field

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.shared import Pt, RGBColor
from docx.text.paragraph import Paragraph
from pylatexenc.latexwalker import (
    LatexCharsNode,
    LatexCommentNode,
    LatexEnvironmentNode,
    LatexGroupNode,
    LatexMacroNode,
    LatexMathNode,
    LatexSpecialsNode,
    LatexWalker,
    get_default_latex_context_db,
)
from pylatexenc.macrospec import MacroSpec

from src.services.citations.formatter import format_references, latex_to_text
from src.services.parser.latex import parse_bib_records

MAX_INPUT_DEPTH = 10
MAX_SOURCE_CHARS = 3_000_000
MAX_IMAGE_BYTES = 15 * 1024 * 1024

_INPUT_RE = re.compile(r"\\(?:input|include)\s{0,20}\{([^}\n]{1,300})\}")
_SECTION_LEVELS = {"part": 0, "chapter": 0, "section": 1, "subsection": 2, "subsubsection": 3}
_CITE_MACROS = {
    "cite",
    "citep",
    "citet",
    "citealp",
    "citealt",
    "citeauthor",
    "citeyear",
    "parencite",
    "textcite",
    "autocite",
    "footcite",
    "Cite",
    "Citep",
    "Citet",
}
_REF_MACROS = {"ref", "eqref", "autoref", "cref", "Cref", "pageref", "nameref"}
_STYLE_MACROS = {
    "textbf": "bold",
    "textit": "italic",
    "emph": "italic",
    "textsl": "italic",
    "texttt": "mono",
    "underline": "underline",
    "uline": "underline",
}
_IGNORED_MACROS = {
    "centering",
    "noindent",
    "indent",
    "vspace",
    "hspace",
    "vfill",
    "hfill",
    "small",
    "footnotesize",
    "large",
    "Large",
    "normalsize",
    "tiny",
    "bfseries",
    "itshape",
    "label",
    "bibliographystyle",
    "bibliography",
    "printbibliography",
    "addbibresource",
    "tableofcontents",
    "listoffigures",
    "listoftables",
    "toprule",
    "midrule",
    "bottomrule",
    "hline",
    "cline",
    "keywords",
    "thanks",
    "protect",
    "phantom",
    "medskip",
    "bigskip",
    "smallskip",
    "linewidth",
    "textwidth",
}
_MATH_ENVS = {
    "equation",
    "equation*",
    "align",
    "align*",
    "gather",
    "gather*",
    "multline",
    "multline*",
    "eqnarray",
    "eqnarray*",
    "displaymath",
}
_VERBATIM_ENVS = {"verbatim", "lstlisting", "minted", "Verbatim"}
_IMAGE_MIME = {".png": "png", ".jpg": "jpeg", ".jpeg": "jpeg", ".gif": "gif", ".bmp": "bmp"}

_SPECIALS = {
    "~": "\u00a0",
    "``": "\u201c",
    "''": "\u201d",
    "`": "\u2018",
    "'": "\u2019",
    "--": "\u2013",
    "---": "\u2014",
}
_CHAR_MACROS = {
    "%": "%",
    "&": "&",
    "$": "$",
    "#": "#",
    "_": "_",
    "{": "{",
    "}": "}",
    "ldots": "…",
    "dots": "…",
    "textendash": "–",
    "textemdash": "—",
    "LaTeX": "LaTeX",
    "TeX": "TeX",
    "BibTeX": "BibTeX",
    "today": "",
    " ": " ",
    ",": "\u2009",
    "@": "",
    "/": "",
}


def _context():
    db = get_default_latex_context_db()
    db.add_context_category(
        "edico-docx",
        prepend=True,
        macros=[
            MacroSpec("caption", "*[{"),
            MacroSpec("href", "{{"),
            MacroSpec("url", "{"),
            MacroSpec("textsc", "{"),
            MacroSpec("textsuperscript", "{"),
            MacroSpec("textsubscript", "{"),
            MacroSpec("uline", "{"),
            MacroSpec("autoref", "{"),
            MacroSpec("cref", "{"),
            MacroSpec("Cref", "{"),
            MacroSpec("eqref", "{"),
            MacroSpec("citep", "*[[{"),
            MacroSpec("citet", "*[[{"),
            MacroSpec("citealp", "*[[{"),
            MacroSpec("citeauthor", "*[[{"),
            MacroSpec("citeyear", "*[[{"),
            MacroSpec("parencite", "*[[{"),
            MacroSpec("textcite", "*[[{"),
            MacroSpec("autocite", "*[[{"),
            MacroSpec("keywords", "{"),
            MacroSpec("multicolumn", "{{{"),
            MacroSpec("multirow", "{{{"),
            MacroSpec("thanks", "{"),
        ],
    )
    return db


_CONTEXT = _context()


@dataclass
class DocxExport:
    data: bytes
    warnings: list[str] = field(default_factory=list)


def expand_inputs(files: dict[str, str], main: str, warnings: list[str]) -> str:
    """The main file with every \\input / \\include replaced by that file (cycles, depth and size bounded)."""
    budget = MAX_SOURCE_CHARS

    def load(path: str, depth: int, seen: tuple[str, ...]) -> str:
        nonlocal budget
        # Counted while it grows: a file read a thousand times, each time reading another a thousand times,
        # would fill the memory long before the result could be cut to size.
        text = files.get(path, "")[:budget]
        budget -= len(text)
        if depth > MAX_INPUT_DEPTH:
            return text

        def replace(match: re.Match[str]) -> str:
            name = match.group(1).strip()
            candidates = [name] if name.endswith(".tex") else [f"{name}.tex", name]
            target = next((c for c in candidates if c in files), None)
            if target is None:
                warnings.append(f"Not found: {name}")
                return ""
            if target in seen or budget <= 0:
                return ""
            return load(target, depth + 1, (*seen, target))

        return _INPUT_RE.sub(replace, text)

    return load(main, 0, (main,))[:MAX_SOURCE_CHARS]


def _decode_image(data_url: str) -> bytes | None:
    if not isinstance(data_url, str) or "," not in data_url:
        return None
    try:
        raw = base64.b64decode(data_url.split(",", 1)[1], validate=False)
    except (ValueError, TypeError):
        return None
    return raw if len(raw) <= MAX_IMAGE_BYTES else None


def _group_text(node) -> str:
    """Plain text of an argument (``{...}``), LaTeX markup turned into characters."""
    if node is None:
        return ""
    raw = node.latex_verbatim()
    if raw.startswith("{") and raw.endswith("}"):
        raw = raw[1:-1]
    elif raw.startswith("[") and raw.endswith("]"):
        raw = raw[1:-1]
    return latex_to_text(raw)


def _arg(node: LatexMacroNode | LatexEnvironmentNode, index: int):
    args = node.nodeargd.argnlist if node.nodeargd else None
    return args[index] if args and len(args) > index else None


def _last_arg(node):
    args = node.nodeargd.argnlist if node.nodeargd else None
    return args[-1] if args else None


class _Writer:
    def __init__(self, doc, images: dict[str, bytes], records: list[dict], style: str, warnings: list[str]):
        self.doc = doc
        self.images = images
        self.records = {r["key"]: r for r in records}
        self.style = style
        self.warnings = warnings
        self.paragraph: Paragraph | None = None
        self.format: list[str] = []
        self.counters = {"section": [0, 0, 0], "figure": 0, "table": 0, "equation": 0, "footnote": 0}
        self.labels: dict[str, str] = {}
        self.last_number = ""
        self.pending_refs: list[tuple] = []  # (run, label)
        self.pending_cites: list[tuple] = []  # (run, keys, macro)
        self.cite_order: list[str] = []
        self.footnotes: list[str] = []
        self.list_style: list[str] = []
        self.title = ""
        self.authors = ""

    # --- paragraphs and runs ----------------------------------------------------------------------

    def new_paragraph(self, style: str | None = None) -> Paragraph:
        self.paragraph = self.doc.add_paragraph(style=style) if style else self.doc.add_paragraph()
        return self.paragraph

    def end_paragraph(self) -> None:
        self.paragraph = None

    def text(self, value: str) -> None:
        if not value:
            return
        parts = re.split(r"\n[ \t]*\n", value)
        for index, part in enumerate(parts):
            if index:
                self.end_paragraph()
            chunk = re.sub(r"\s+", " ", part)
            if not chunk.strip() and self.paragraph is None:
                continue
            if self.paragraph is None:
                chunk = chunk.lstrip()
                if not chunk:
                    continue
                self.new_paragraph(self.list_style[-1] if self.list_style else None)
            self.run(chunk)

    def run(self, value: str, *, extra: tuple[str, ...] = ()):
        if self.paragraph is None:
            self.new_paragraph(self.list_style[-1] if self.list_style else None)
        run = self.paragraph.add_run(value)
        styles = (*self.format, *extra)
        run.bold = "bold" in styles or None
        run.italic = "italic" in styles or None
        run.underline = "underline" in styles or None
        if "mono" in styles:
            run.font.name = "Courier New"
        if "math" in styles:
            run.font.name = "Cambria Math"
        if "super" in styles:
            run.font.superscript = True
        if "sub" in styles:
            run.font.subscript = True
        return run

    def styled(self, kind: str, nodes) -> None:
        self.format.append(kind)
        self.walk(nodes)
        self.format.pop()

    # --- walking ----------------------------------------------------------------------------------

    def walk(self, nodes) -> None:
        for node in nodes or []:
            self.node(node)

    def node(self, node) -> None:
        if node is None or isinstance(node, LatexCommentNode):
            return
        if isinstance(node, LatexCharsNode):
            self.text(node.chars)
        elif isinstance(node, LatexSpecialsNode):
            self.text(_SPECIALS.get(node.specials_chars, node.specials_chars))
        elif isinstance(node, LatexGroupNode):
            self.walk(node.nodelist)
        elif isinstance(node, LatexMathNode):
            if node.displaytype == "display":
                self.equation(node.latex_verbatim().strip("$").strip("\\[]").strip(), numbered=False)
            else:
                raw = node.latex_verbatim()
                inner = raw[1:-1] if raw.startswith("$") else raw[2:-2]
                self.run(inner.strip("$"), extra=("math", "italic"))
        elif isinstance(node, LatexMacroNode):
            self.macro(node)
        elif isinstance(node, LatexEnvironmentNode):
            self.environment(node)

    def macro(self, node: LatexMacroNode) -> None:
        name = node.macroname
        if name in _SECTION_LEVELS:
            self.heading(node, _SECTION_LEVELS[name])
        elif name in ("paragraph", "subparagraph"):
            self.end_paragraph()
            self.run(_group_text(_last_arg(node)) + " ", extra=("bold",))
        elif name in _STYLE_MACROS:
            self.styled(_STYLE_MACROS[name], [_last_arg(node)])
        elif name == "textsc":
            self.walk([_last_arg(node)])
        elif name == "textsuperscript":
            self.styled("super", [_last_arg(node)])
        elif name == "textsubscript":
            self.styled("sub", [_last_arg(node)])
        elif name in _CITE_MACROS:
            keys = [k.strip() for k in _group_text(_last_arg(node)).split(",") if k.strip()]
            for key in keys:
                if key not in self.cite_order:
                    self.cite_order.append(key)
            run = self.run("[?]")
            self.pending_cites.append((run, keys, name))
        elif name in _REF_MACROS:
            run = self.run("??")
            self.pending_refs.append((run, _group_text(_last_arg(node)).strip(), name))
        elif name == "label":
            if self.last_number:
                self.labels[_group_text(_last_arg(node)).strip()] = self.last_number
        elif name == "footnote":
            self.counters["footnote"] += 1
            self.footnotes.append(_group_text(_last_arg(node)))
            self.run(str(self.counters["footnote"]), extra=("super",))
        elif name == "href":
            self.walk([_arg(node, 1)])
            url = _group_text(_arg(node, 0))
            if url:
                self.run(f" ({url})")
        elif name == "url":
            self.run(_group_text(_last_arg(node)), extra=("mono",))
        elif name == "includegraphics":
            self.image(_group_text(_last_arg(node)).strip())
        elif name == "\\":
            if self.paragraph is not None:
                self.paragraph.add_run().add_break()
        elif name in ("newpage", "clearpage", "pagebreak"):
            self.end_paragraph()
            self.new_paragraph().add_run().add_break(WD_BREAK.PAGE)
            self.end_paragraph()
        elif name == "item":
            self.end_paragraph()
            label = _arg(node, 0)
            if label is not None:
                self.run(_group_text(label) + " ", extra=("bold",))
        elif name == "maketitle":
            self.title_block()
        elif name in ("title", "author", "date", "caption"):
            return  # handled where they belong
        elif name in _CHAR_MACROS:
            self.text(_CHAR_MACROS[name])
        elif name in _IGNORED_MACROS:
            return
        else:
            # An unknown command: keep what it wraps, drop the command.
            args = node.nodeargd.argnlist if node.nodeargd else None
            if args:
                self.walk([a for a in args if isinstance(a, LatexGroupNode)])

    def environment(self, node: LatexEnvironmentNode) -> None:
        name = node.environmentname
        if name == "document":
            self.walk(node.nodelist)
        elif name == "abstract":
            self.end_paragraph()
            self.doc.add_heading("Abstract", level=2)
            self.walk(node.nodelist)
            self.end_paragraph()
        elif name in ("itemize", "enumerate", "description"):
            self.end_paragraph()
            self.list_style.append("List Number" if name == "enumerate" else "List Bullet")
            self.walk(node.nodelist)
            self.list_style.pop()
            self.end_paragraph()
        elif name in ("figure", "figure*", "wrapfigure"):
            self.float_block(node, "figure")
        elif name in ("table", "table*"):
            self.float_block(node, "table")
        elif name in ("tabular", "tabular*", "tabularx", "longtable"):
            self.table(node)
        elif name in _MATH_ENVS:
            source = "".join(n.latex_verbatim() for n in node.nodelist if not _is_label(n))
            numbered = not name.endswith("*") and name != "displaymath"
            self.equation(source.strip(), numbered=numbered)
            for n in node.nodelist:
                if _is_label(n):
                    self.labels[_group_text(_last_arg(n)).strip()] = self.last_number
        elif name in _VERBATIM_ENVS:
            self.end_paragraph()
            body = node.latex_verbatim()
            inner = body.split("}", 1)[1].rsplit("\\end", 1)[0] if "}" in body else body
            for line in inner.strip("\n").split("\n"):
                self.new_paragraph().add_run(line).font.name = "Courier New"
            self.end_paragraph()
        elif name == "thebibliography":
            self.end_paragraph()
            self.doc.add_heading("References", level=1)
            self.walk(node.nodelist)
            self.end_paragraph()
        elif name in ("center", "flushleft", "flushright", "minipage", "quote", "quotation"):
            self.end_paragraph()
            self.walk(node.nodelist)
            self.end_paragraph()
        else:
            self.walk(node.nodelist)

    # --- blocks -----------------------------------------------------------------------------------

    def heading(self, node: LatexMacroNode, level: int) -> None:
        self.end_paragraph()
        title = _group_text(_last_arg(node))
        starred = _arg(node, 0) is not None and node.nodeargd.argspec.startswith("*")
        number = ""
        if level >= 1 and not starred:
            counters = self.counters["section"]
            counters[level - 1] += 1
            for deeper in range(level, 3):
                counters[deeper] = 0
            number = ".".join(str(n) for n in counters[:level])
            self.last_number = number
        self.doc.add_heading(f"{number} {title}".strip(), level=max(1, level))

    def title_block(self) -> None:
        self.end_paragraph()
        if self.title:
            self.doc.add_heading(self.title, level=0)
        if self.authors:
            p = self.doc.add_paragraph(self.authors)
            p.alignment = WD_ALIGN_PARAGRAPH.CENTER

    def equation(self, source: str, *, numbered: bool) -> None:
        self.end_paragraph()
        p = self.new_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        run = p.add_run(source)
        run.font.name = "Cambria Math"
        run.italic = True
        if numbered:
            self.counters["equation"] += 1
            self.last_number = str(self.counters["equation"])
            p.add_run(f"    ({self.last_number})")
        self.end_paragraph()

    def image(self, name: str) -> None:
        data = self._find_image(name)
        self.end_paragraph()
        p = self.new_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        if data is None:
            p.add_run(f"[Figure: {name}]").italic = True
            self.warnings.append(f"Image not in the project or not PNG/JPEG/GIF/BMP: {name}")
        else:
            try:
                p.add_run().add_picture(io.BytesIO(data), width=self.doc.sections[0].page_width * 0.6)
            except Exception:
                p.add_run(f"[Figure: {name}]").italic = True
                self.warnings.append(f"Image could not be read: {name}")
        self.end_paragraph()

    def _find_image(self, name: str) -> bytes | None:
        base = name.replace("\\", "/").lstrip("./")
        for candidate in (base, *(f"{base}{ext}" for ext in _IMAGE_MIME)):
            if candidate in self.images and candidate.lower().endswith(tuple(_IMAGE_MIME)):
                return self.images[candidate]
        return None

    def float_block(self, node: LatexEnvironmentNode, kind: str) -> None:
        self.end_paragraph()
        caption = None
        for child in node.nodelist:
            if isinstance(child, LatexMacroNode) and child.macroname == "caption":
                caption = _group_text(_last_arg(child))
        self.counters[kind] += 1
        number = str(self.counters[kind])
        label_word = "Figure" if kind == "figure" else "Table"
        if kind == "table" and caption is not None:
            self._caption(label_word, number, caption)
        self.last_number = number
        self.walk([c for c in node.nodelist if not (isinstance(c, LatexMacroNode) and c.macroname == "caption")])
        self.end_paragraph()
        if kind == "figure" and caption is not None:
            self._caption(label_word, number, caption)
        for child in node.nodelist:
            if _is_label(child):
                self.labels[_group_text(_last_arg(child)).strip()] = number
        self.last_number = number

    def _caption(self, word: str, number: str, caption: str) -> None:
        p = self.new_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.add_run(f"{word} {number}. ").bold = True
        p.add_run(caption)
        self.end_paragraph()

    def table(self, node: LatexEnvironmentNode) -> None:
        self.end_paragraph()
        rows: list[list[str]] = [[]]
        cell: list[str] = []
        for child in node.nodelist:
            if isinstance(child, LatexSpecialsNode) and child.specials_chars == "&":
                rows[-1].append(latex_to_text("".join(cell)))
                cell = []
            elif isinstance(child, LatexMacroNode) and child.macroname == "\\":
                rows[-1].append(latex_to_text("".join(cell)))
                cell = []
                rows.append([])
            elif isinstance(child, LatexMacroNode) and child.macroname in _IGNORED_MACROS:
                continue
            elif isinstance(child, LatexMacroNode) and child.macroname in ("multicolumn", "multirow"):
                cell.append(_last_arg(child).latex_verbatim() if _last_arg(child) else "")
            else:
                cell.append(child.latex_verbatim())
        if "".join(cell).strip():
            rows[-1].append(latex_to_text("".join(cell)))
        rows = [r for r in rows if any(c.strip() for c in r)]
        if not rows:
            return
        width = max(len(r) for r in rows)
        table = self.doc.add_table(rows=len(rows), cols=width)
        table.style = "Table Grid"
        for i, row in enumerate(rows):
            for j in range(width):
                table.cell(i, j).text = row[j].strip() if j < len(row) else ""
        self.end_paragraph()

    # --- after the body ---------------------------------------------------------------------------

    def finish(self) -> None:
        for run, label, macro in self.pending_refs:
            number = self.labels.get(label)
            if number is None:
                self.warnings.append(f"Unresolved reference: {label}")
            text = number or "??"
            run.text = f"({text})" if macro == "eqref" else text
        references = format_references(list(self.records.values()), self.style, self.cite_order)  # type: ignore[arg-type]
        numbers = {ref.key: index for index, ref in enumerate(references, start=1)}
        for run, keys, _macro in self.pending_cites:
            if self.style == "apa":
                run.text = "(" + "; ".join(self._apa_cite(k) for k in keys) + ")"
            else:
                run.text = "[" + ", ".join(str(numbers.get(k, "?")) for k in keys) + "]"
        missing = [k for k in self.cite_order if k not in self.records]
        if missing:
            self.warnings.append("Cited but not in the bibliography: " + ", ".join(missing))
        if self.footnotes:
            self.doc.add_heading("Notes", level=1)
            for index, note in enumerate(self.footnotes, start=1):
                self.doc.add_paragraph(f"{index}. {note}")
        if references:
            self.doc.add_heading("References", level=1)
            for ref in references:
                p = self.doc.add_paragraph()
                if ref.label:
                    p.add_run(ref.label + " ")
                for part in ref.parts or [{"text": ref.text}]:
                    p.add_run(part.get("text", "")).italic = bool(part.get("italic")) or None

    def _apa_cite(self, key: str) -> str:
        record = self.records.get(key)
        if record is None:
            return key
        fields = record.get("fields", {})
        author = latex_to_text(fields.get("author", "")).split(" and ")[0]
        surname = author.split(",")[0].strip() if "," in author else (author.split() or [key])[-1]
        others = " et al." if " and " in fields.get("author", "") else ""
        return f"{surname}{others}, {fields.get('year', 'n.d.')}"


def _is_label(node) -> bool:
    return isinstance(node, LatexMacroNode) and node.macroname == "label"


def _find_macro(nodes, name: str) -> LatexMacroNode | None:
    for node in nodes:
        if isinstance(node, LatexMacroNode) and node.macroname == name:
            return node
    return None


def _authors(node: LatexMacroNode | None) -> str:
    """``\\author{A \\and B}`` → "A, B" (affiliations after ``\\\\`` and ``\\thanks`` dropped)."""
    arg = _last_arg(node) if node is not None else None
    if arg is None:
        return ""
    raw = arg.latex_verbatim()[1:-1]
    names = [latex_to_text(part.split("\\\\")[0]) for part in re.split(r"\\and\b", raw)]
    return ", ".join(name for name in names if name)


def build_docx(
    files: dict[str, str],
    main: str,
    *,
    images: dict[str, bytes],
    style: str = "ieee",
    paper_title: str = "",
) -> DocxExport:
    """The review copy of the paper whose main file is ``main`` among ``files``."""
    warnings: list[str] = []
    source = expand_inputs(files, main, warnings)
    bib = "\n".join(content for path, content in files.items() if path.lower().endswith(".bib"))
    records = parse_bib_records(bib) if bib.strip() else []

    doc = Document()
    styles = doc.styles
    styles["Normal"].font.name = "Times New Roman"
    styles["Normal"].font.size = Pt(11)

    walker = LatexWalker(source, latex_context=_CONTEXT, tolerant_parsing=True)
    nodes, _, _ = walker.get_latex_nodes()
    body = nodes
    for node in nodes:
        if isinstance(node, LatexEnvironmentNode) and node.environmentname == "document":
            body = [node]
            break

    writer = _Writer(doc, images, records, style, warnings)
    title = _find_macro(nodes, "title")
    writer.title = (_group_text(_last_arg(title)) if title is not None else "") or paper_title
    writer.authors = _authors(_find_macro(nodes, "author"))

    note = doc.add_paragraph()
    note_run = note.add_run(
        "Review copy made by Edico from the LaTeX source. Equations are shown as LaTeX; layout, "
        "fonts and page breaks differ from the compiled PDF."
    )
    note_run.italic = True
    note_run.font.size = Pt(8)
    note_run.font.color.rgb = RGBColor(0x66, 0x66, 0x66)
    if not any(isinstance(n, LatexMacroNode) and n.macroname == "maketitle" for n in _all_nodes(body)):
        writer.title_block()

    writer.walk(body)
    writer.finish()
    doc.core_properties.title = writer.title[:250]
    out = io.BytesIO()
    doc.save(out)
    return DocxExport(data=out.getvalue(), warnings=list(dict.fromkeys(warnings))[:50])


def _all_nodes(nodes):
    for node in nodes or []:
        yield node
        children = getattr(node, "nodelist", None)
        if children:
            yield from _all_nodes(children)


def images_from_assets(assets: list[dict]) -> dict[str, bytes]:
    """Project images by name (``fig/plot.png``) from the paper's stored assets (data URLs)."""
    out: dict[str, bytes] = {}
    for asset in assets or []:
        if not isinstance(asset, dict):
            continue
        name = str(asset.get("name") or "").replace("\\", "/").lstrip("./")
        data = _decode_image(str(asset.get("dataUrl") or asset.get("data_url") or ""))
        if name and data:
            out[name] = data
    return out
