"""PDF → LaTeX adapter built on pdfplumber.

Lossy by design. Text, headings and lists come from the words; tables come back when the PDF draws
them with ruling lines (full grids, or booktabs-style horizontal rules); embedded raster images
come back as figures. Equations, vector drawings and the original layout are not reconstructed.
Extraction (pdfplumber → ``PdfWord``/``PdfTable``/``PdfImage``) is kept separate from layout
analysis so the heuristics are pure, unit-testable functions over plain dataclasses.
"""

from __future__ import annotations

import io
import math
import re
import statistics
import unicodedata
from collections import Counter, defaultdict
from dataclasses import dataclass, field

from src.services.document_import.blocks import (
    Block,
    FigureBlock,
    HeadingBlock,
    ListItemBlock,
    ParagraphBlock,
    TableBlock,
    TableCell,
)
from src.services.document_import.latex_escape import collapse_whitespace, escape_latex
from src.services.document_import.latex_writer import (
    build_project,
    extract_abstract,
    has_abstract_prefix,
    strip_heading_number,
)
from src.services.document_import.models import DocumentImportError, ImportedAsset, ImportedProject, ImportWarning

MAX_PDF_PAGES = 120
MAX_PDF_TABLES = 60
MAX_PDF_FIGURES = 30
MAX_PDF_FIGURE_BYTES = 25 * 1024 * 1024
# Smaller images are logos, icons and decorations, not figures (in PDF points).
MIN_FIGURE_WIDTH = 60.0
MIN_FIGURE_HEIGHT = 40.0
FIGURE_DPI = 150
MAX_PAGE_PIXELS = 40_000_000  # drawn at a lower resolution above this
MAX_TABLE_CELL_CHARS = 300
HEADING_SIZE_RATIO = 1.15
PDF_X_TOLERANCE = 1.5
# Narrower than the 12pt LaTeX leaves between tabular columns, wider than a space between words.
MIN_TABLE_COLUMN_GAP = 7.0
# Running headers/footers live in the top/bottom bands of the page. The folio can sit as high as ~84%
# of the page (LaTeX on A4), so the top-most / bottom-most row of every page is checked as well.
MARGIN_FRACTION = 0.1

_LIGATURES = {"ﬀ": "ff", "ﬁ": "fi", "ﬂ": "fl", "ﬃ": "ffi", "ﬄ": "ffl", "ﬅ": "st"}
_CID_RE = re.compile(r"\(cid:\d+\)")
_PAGE_NUMBER_RE = re.compile(
    r"^\s*(?:page|trang)?\s*[-–—]?\s*(?:\d{1,4}|[ivxlcdm]{1,7})\s*[-–—]?\s*(?:(?:/|of|trên)\s*\d{1,4})?\s*$",
    re.IGNORECASE,
)
_NUMBERED_RE = re.compile(r"^(?P<num>\d{1,2}(?:\.\d{1,2}){0,2})\.?\s+(?P<title>\S.*)$")
_ROMAN_RE = re.compile(r"^(?P<num>[IVX]{1,5})\.\s+(?P<title>\S.*)$")
_LETTER_RE = re.compile(r"^(?P<num>[A-H])\.\s+(?P<title>\S.*)$")
_CAPTION_RE = re.compile(r"^\s*(?:figure|fig\.|table|hình|bảng)\s*\d+", re.IGNORECASE)
# U+F0B7 / U+F0A7 are the Symbol/Wingdings bullets Word writes into exported PDFs.
_BULLET_RE = re.compile(r"^\s*[•▪◦●■‣*–-]\s+(?=\S)")
_ORDERED_MARKER_RE = re.compile(r"^\s*(?:\d{1,2}[.)]|\(\d{1,2}\)|\(?[a-z]\))\s+(?=\S)")
_KNOWN_SECTIONS = frozenset(
    {
        "abstract",
        "introduction",
        "related work",
        "background",
        "method",
        "methods",
        "methodology",
        "materials and methods",
        "experiments",
        "results",
        "discussion",
        "conclusion",
        "conclusions",
        "references",
        "bibliography",
        "acknowledgment",
        "acknowledgments",
        "acknowledgement",
        "acknowledgements",
        "appendix",
        "tóm tắt",
        "giới thiệu",
        "phương pháp",
        "kết quả",
        "thảo luận",
        "kết luận",
        "tài liệu tham khảo",
    }
)


@dataclass(frozen=True)
class PdfWord:
    text: str
    x0: float
    x1: float
    top: float
    bottom: float
    size: float
    bold: bool = False


@dataclass
class PdfLine:
    page: int
    text: str
    x0: float
    x1: float
    top: float
    bottom: float
    size: float
    bold: bool = False
    column: int = 0  # 0 = single column / full width, 1 = left, 2 = right
    page_height: float = 792.0

    @property
    def width(self) -> float:
        return self.x1 - self.x0

    @property
    def word_count(self) -> int:
        return len(self.text.split())


@dataclass
class PdfTable:
    """A table found on a page: its box (PDF points, top-down) and its cells as text."""

    page: int
    x0: float
    x1: float
    top: float
    bottom: float
    rows: list[list[str]]


@dataclass
class PdfImage:
    """A raster image on a page, rendered to PNG."""

    page: int
    x0: float
    x1: float
    top: float
    bottom: float
    png: bytes


@dataclass
class PdfExtraction:
    lines: list[PdfLine] = field(default_factory=list)
    tables: list[PdfTable] = field(default_factory=list)
    images: list[PdfImage] = field(default_factory=list)
    page_count: int = 0
    pages_read: int = 0
    metadata_title: str | None = None
    unmapped_glyphs: int = 0


# ── Line layout (pure) ───────────────────────────────────────────────────────


def normalize_pdf_text(text: str) -> tuple[str, int]:
    """NFC-normalise, expand ligatures and drop undecodable ``(cid:N)`` glyphs."""
    cleaned, removed = _CID_RE.subn("", text)
    cleaned = unicodedata.normalize("NFC", cleaned)
    for ligature, replacement in _LIGATURES.items():
        cleaned = cleaned.replace(ligature, replacement)
    return cleaned, removed


def group_words_into_lines(words: list[PdfWord]) -> list[list[PdfWord]]:
    """Cluster words whose vertical extents overlap (superscripts stay on their line)."""
    lines: list[list[PdfWord]] = []
    anchors: list[PdfWord] = []  # tallest word of each line
    for word in sorted(words, key=lambda w: (round(w.top, 1), w.x0)):
        if lines:
            anchor = anchors[-1]
            overlap = min(anchor.bottom, word.bottom) - max(anchor.top, word.top)
            height = max(0.1, min(anchor.bottom - anchor.top, word.bottom - word.top))
            if overlap / height >= 0.5:
                lines[-1].append(word)
                if word.size > anchor.size:
                    anchors[-1] = word
                continue
        lines.append([word])
        anchors.append(word)
    return [sorted(line, key=lambda w: w.x0) for line in lines]


def _make_line(words: list[PdfWord], page: int, column: int, page_height: float) -> PdfLine:
    parts: list[str] = []
    previous: PdfWord | None = None
    for word in words:
        if previous is not None and word.x0 - previous.x1 > 0.15 * max(previous.size, 1.0):
            parts.append(" ")
        parts.append(word.text)
        previous = word
    weights = Counter()
    for word in words:
        weights[round(word.size * 2) / 2] += len(word.text)
    size = weights.most_common(1)[0][0] if weights else 0.0
    return PdfLine(
        page=page,
        text=collapse_whitespace("".join(parts)),
        x0=min(w.x0 for w in words),
        x1=max(w.x1 for w in words),
        top=min(w.top for w in words),
        bottom=max(w.bottom for w in words),
        size=size,
        bold=all(w.bold for w in words),
        column=column,
        page_height=page_height,
    )


def detect_gutter(words: list[PdfWord], page_width: float, line_count: int | None = None) -> float | None:
    """Return the x position separating two text columns, or ``None`` for single-column pages."""
    if len(words) < 30 or page_width <= 0:
        return None
    start, end = int(page_width * 0.3), int(page_width * 0.7)
    # counts[x] = number of words crossing the vertical line at x (difference array, O(words + width)).
    diff = [0] * (end - start + 2)
    for word in words:
        low = max(start, math.floor(word.x0) + 1)
        high = min(end, math.ceil(word.x1) - 1)
        if low <= high:
            diff[low - start] += 1
            diff[high - start + 1] -= 1
    counts: list[tuple[int, int]] = []
    running = 0
    for offset in range(end - start + 1):
        running += diff[offset]
        counts.append((start + offset, running))
    minimum = min(count for _, count in counts)
    # +1 tolerance: a centred folio or a lone word sitting in the gutter must not hide it.
    ceiling = minimum + 1
    best_run: tuple[int, int] = (0, -1)
    run_start: int | None = None
    for x, count in [*counts, (end + 1, ceiling + 1)]:
        if count <= ceiling:
            if run_start is None:
                run_start = x
        elif run_start is not None:
            if x - run_start > best_run[1] - best_run[0] + 1:
                best_run = (run_start, x - 1)
            run_start = None
    if best_run[1] - best_run[0] + 1 < 6:
        return None
    gutter = (best_run[0] + best_run[1]) / 2
    left = sum(1 for w in words if w.x1 <= gutter)
    right = sum(1 for w in words if w.x0 >= gutter)
    if min(left, right) < 0.2 * len(words):
        return None
    line_estimate = line_count if line_count is not None else len(group_words_into_lines(words))
    if minimum > max(2, 0.2 * line_estimate):
        return None
    return gutter


def layout_page_lines(words: list[PdfWord], page_width: float, page_height: float, page: int) -> list[PdfLine]:
    """Group a page's words into lines in reading order (handles two-column layouts)."""
    words = [w for w in words if w.text.strip()]
    if not words:
        return []
    raw_lines = group_words_into_lines(words)
    gutter = detect_gutter(words, page_width, len(raw_lines))
    if gutter is None:
        return [_make_line(line, page, 0, page_height) for line in raw_lines]

    spanning: list[PdfLine] = []
    split_rows: list[tuple[list[PdfWord], list[PdfWord], list[PdfWord]]] = []
    for line_words in raw_lines:
        if any(w.x0 < gutter < w.x1 for w in line_words):
            spanning.append(_make_line(line_words, page, 0, page_height))
            continue
        left_words = [w for w in line_words if w.x1 <= gutter]
        right_words = [w for w in line_words if w.x0 >= gutter]
        if left_words and right_words:
            gap = min(w.x0 for w in right_words) - max(w.x1 for w in left_words)
            # An ordinary word space (well under the font size) means one full-width line, not two columns.
            if gap < 0.6 * statistics.median(w.size for w in line_words):
                spanning.append(_make_line(line_words, page, 0, page_height))
                continue
        split_rows.append((line_words, left_words, right_words))

    # Column edges = the most common left/right x of each column's lines. A row split by the gutter whose
    # parts touch none of these edges is centred front matter (e.g. side-by-side author names), not columns.
    def edge(values: list[float]) -> float | None:
        return Counter(round(v) for v in values).most_common(1)[0][0] if values else None

    left_x0 = edge([min(w.x0 for w in lw) for _, lw, _ in split_rows if lw])
    left_x1 = edge([max(w.x1 for w in lw) for _, lw, _ in split_rows if lw])
    right_x0 = edge([min(w.x0 for w in rw) for _, _, rw in split_rows if rw])
    right_x1 = edge([max(w.x1 for w in rw) for _, _, rw in split_rows if rw])

    def column_like(words: list[PdfWord], x0_edge: float | None, x1_edge: float | None) -> bool:
        x0, x1 = min(w.x0 for w in words), max(w.x1 for w in words)
        return (x0_edge is not None and abs(x0 - x0_edge) <= 3) or (x1_edge is not None and abs(x1 - x1_edge) <= 3)

    left: list[PdfLine] = []
    right: list[PdfLine] = []
    for line_words, left_words, right_words in split_rows:
        if (
            left_words
            and right_words
            and not column_like(left_words, left_x0, left_x1)
            and not column_like(right_words, right_x0, right_x1)
        ):
            spanning.append(_make_line(line_words, page, 0, page_height))
            continue
        if left_words:
            left.append(_make_line(left_words, page, 1, page_height))
        if right_words:
            right.append(_make_line(right_words, page, 2, page_height))

    ordered: list[PdfLine] = []
    remaining_left = sorted(left, key=lambda line: line.top)
    remaining_right = sorted(right, key=lambda line: line.top)
    for span in sorted(spanning, key=lambda line: line.top):
        ordered.extend(line for line in remaining_left if line.top < span.top)
        ordered.extend(line for line in remaining_right if line.top < span.top)
        remaining_left = [line for line in remaining_left if line.top >= span.top]
        remaining_right = [line for line in remaining_right if line.top >= span.top]
        ordered.append(span)
    ordered.extend(remaining_left)
    ordered.extend(remaining_right)
    return ordered


# ── Analysis (pure) ──────────────────────────────────────────────────────────


def _furniture_key(text: str) -> str:
    return collapse_whitespace(re.sub(r"\d+", "#", text.lower()))


def _in_margin(line: PdfLine) -> bool:
    return line.top < MARGIN_FRACTION * line.page_height or line.bottom > (1 - MARGIN_FRACTION) * line.page_height


def _furniture_rows(lines: list[PdfLine]) -> list[tuple[int, list[int], str]]:
    """Visual rows that may hold page furniture: the top-most / bottom-most row of each page, or rows in
    the margin bands. Returns ``(page, line indices, row text)``; a row joins lines split across columns."""
    by_page: dict[int, list[int]] = defaultdict(list)
    for index, line in enumerate(lines):
        by_page[line.page].append(index)
    rows_out: list[tuple[int, list[int], str]] = []
    for page, indices in by_page.items():
        min_top = min(lines[i].top for i in indices)
        max_bottom = max(lines[i].bottom for i in indices)
        rows: list[list[int]] = []
        for index in sorted(indices, key=lambda i: lines[i].top):
            if rows and abs(lines[index].top - lines[rows[-1][0]].top) < 2.0:
                rows[-1].append(index)
            else:
                rows.append([index])
        for row in rows:
            extreme = any(lines[i].top <= min_top + 1 or lines[i].bottom >= max_bottom - 1 for i in row)
            if not extreme and not any(_in_margin(lines[i]) for i in row):
                continue
            row.sort(key=lambda i: lines[i].x0)
            rows_out.append((page, row, " ".join(lines[i].text for i in row)))
    return rows_out


def remove_page_furniture(lines: list[PdfLine], page_count: int) -> list[PdfLine]:
    """Drop page numbers and running headers/footers repeated across pages."""
    rows = _furniture_rows(lines)
    pages_by_key: dict[str, set[int]] = defaultdict(set)
    for page, row, text in rows:
        pages_by_key[_furniture_key(text)].add(page)
        for index in row:
            pages_by_key[_furniture_key(lines[index].text)].add(page)
    threshold = max(2, math.ceil(page_count * 0.5)) if page_count >= 2 else math.inf

    def is_furniture(text: str) -> bool:
        return bool(_PAGE_NUMBER_RE.match(text)) or len(pages_by_key[_furniture_key(text)]) >= threshold

    drop: set[int] = set()
    for _page, row, text in rows:
        if is_furniture(text):
            drop.update(row)
        else:
            drop.update(index for index in row if is_furniture(lines[index].text))
    return [line for index, line in enumerate(lines) if index not in drop]


def dominant_font_size(lines: list[PdfLine]) -> float:
    weights: Counter[float] = Counter()
    for line in lines:
        if line.size > 0:
            weights[line.size] += len(line.text)
    if not weights:
        return 10.0
    # Most text wins; on a tie the smaller size is the body (titles and headings are larger).
    return max(weights.items(), key=lambda item: (item[1], -item[0]))[0]


def _section_label(text: str) -> str:
    return collapse_whitespace(strip_heading_number(text)).strip(" :.—–-").lower()


def detect_title(lines: list[PdfLine], body_size: float) -> list[int]:
    """Indices of the title lines: the largest text near the top of the first page."""
    if not lines:
        return []
    first_page = lines[0].page
    window = [(i, line) for i, line in enumerate(lines[:15]) if line.page == first_page]
    candidates = [
        (i, line)
        for i, line in window
        if line.size >= body_size * HEADING_SIZE_RATIO
        and not _NUMBERED_RE.match(line.text)
        and _section_label(line.text) not in _KNOWN_SECTIONS
    ]
    if not candidates:
        return []
    max_size = max(line.size for _, line in candidates)
    start = next(i for i, line in candidates if abs(line.size - max_size) < 0.5)
    indices = [start]
    for i in range(start + 1, min(len(lines), start + 4)):
        line, previous = lines[i], lines[indices[-1]]
        if line.page != previous.page or abs(line.size - max_size) >= 0.5:
            break
        if line.top - previous.bottom > 1.5 * max_size:
            break
        indices.append(i)
    return indices


def _heading_shape_ok(text: str) -> bool:
    words = text.split()
    if not words or len(words) > 16 or len(text) > 150:
        return False
    if not any(char.isalpha() for char in text):
        return False
    if text.endswith((",", ";", "-")):
        return False
    return not _CAPTION_RE.match(text)


def _is_all_caps(text: str) -> bool:
    letters = [char for char in text if char.isalpha()]
    return len(letters) >= 3 and all(char.isupper() for char in letters)


def _starts_upper(text: str) -> bool:
    first = next((char for char in text if char.isalpha()), "")
    return first.isupper()


@dataclass(frozen=True)
class HeadingCandidate:
    kind: str  # "numbered" | "size" | "caps"
    level: int
    size: float


def classify_headings(
    lines: list[PdfLine], body_size: float, *, has_front_matter: bool = False
) -> dict[int, HeadingCandidate]:
    """Heuristically decide which lines are headings (numbered, larger font, or ALL CAPS).

    ``has_front_matter``: a title was detected, so lines before the first real section on the first page
    are author/affiliation lines and never size-based headings.
    """
    found: dict[int, HeadingCandidate] = {}
    seen_roman = False
    for index, line in enumerate(lines):
        text = line.text.strip()
        if not _heading_shape_ok(text):
            continue
        larger = line.size >= body_size * HEADING_SIZE_RATIO
        emphasized = larger or line.bold
        ends_with_period = text.endswith(".")
        known = _section_label(text) in _KNOWN_SECTIONS

        numbered = _NUMBERED_RE.match(text)
        if numbered and _starts_upper(numbered.group("title")) and len(numbered.group("title").split()) <= 12:
            # "1. Short item" is usually a list item; only accept it when the line stands out typographically.
            multi_level = "." in numbered.group("num")
            if emphasized or (multi_level and line.word_count <= 6 and not ends_with_period):
                level = min(3, numbered.group("num").count(".") + 1)
                found[index] = HeadingCandidate("numbered", level, line.size)
                continue
        roman = _ROMAN_RE.match(text)
        if roman and (emphasized or _is_all_caps(roman.group("title"))) and len(roman.group("title").split()) <= 12:
            seen_roman = True
            found[index] = HeadingCandidate("numbered", 1, line.size)
            continue
        letter = _LETTER_RE.match(text)
        if letter and seen_roman and _starts_upper(letter.group("title")) and not ends_with_period:
            if len(letter.group("title").split()) <= 12:
                found[index] = HeadingCandidate("numbered", 2, line.size)
                continue
        if larger and (not ends_with_period or known):
            found[index] = HeadingCandidate("size", 0, line.size)
            continue
        if _is_all_caps(text) and line.word_count <= 8 and (not ends_with_period or known):
            found[index] = HeadingCandidate("caps", 1, line.size)
            continue
        if line.bold and known:
            found[index] = HeadingCandidate("caps", 1, line.size)

    if has_front_matter and lines:
        # Author / affiliation lines between the title and the first real section are often set in a
        # larger font; they are not headings.
        first_page = lines[0].page
        for index, line in enumerate(lines):
            candidate = found.get(index)
            strong = candidate is not None and candidate.kind != "size"
            if strong or line.page != first_page or _section_label(line.text) in _KNOWN_SECTIONS:
                break
            if has_abstract_prefix(line.text):
                break
            if candidate is not None:
                del found[index]

    size_levels = sorted({c.size for c in found.values() if c.kind == "size"}, reverse=True)
    for index, candidate in list(found.items()):
        if candidate.kind == "size":
            level = min(3, size_levels.index(candidate.size) + 1)
            found[index] = HeadingCandidate("size", level, candidate.size)
    return found


def join_lines(texts: list[str]) -> str:
    """Join wrapped lines, removing end-of-line hyphenation ("algo-" + "rithm" → "algorithm")."""
    out = ""
    for raw in texts:
        text = raw.strip()
        if not text:
            continue
        if not out:
            out = text
        elif out.endswith("­"):
            out = out[:-1] + text
        elif out.endswith("-") and len(out) >= 2 and out[-2].isalpha():
            # "algo-" + "rithm" → "algorithm"; "COVID-" + "19" / "state-" + "Of" keep the real hyphen.
            out = out[:-1] + text if text[0].islower() else out + text
        else:
            out = f"{out} {text}"
    return out


def _line_spacing(lines: list[PdfLine], body_size: float) -> float:
    deltas = [
        current.top - previous.top
        for previous, current in zip(lines, lines[1:], strict=False)
        if current.page == previous.page
        and current.column == previous.column
        and 0 < current.top - previous.top < 3 * body_size
    ]
    return statistics.median(deltas) if deltas else body_size * 1.2


def _typical_width(lines: list[PdfLine]) -> float:
    widths = [line.width for line in lines if len(line.text) > 30]
    if not widths:
        widths = [line.width for line in lines] or [1.0]
    return statistics.median(widths)


@dataclass(frozen=True)
class _FlowMetrics:
    spacing: float
    typical_width: float
    body_size: float
    left_edges: dict[tuple[int, int], int]  # (page, column) → most common line start x


def _left_edges(lines: list[PdfLine]) -> dict[tuple[int, int], int]:
    groups: dict[tuple[int, int], list[int]] = defaultdict(list)
    for line in lines:
        groups[(line.page, line.column)].append(round(line.x0))
    return {key: Counter(values).most_common(1)[0][0] for key, values in groups.items()}


def _starts_new_paragraph(previous: PdfLine, line: PdfLine, metrics: _FlowMetrics) -> bool:
    if _BULLET_RE.match(line.text) or _ORDERED_MARKER_RE.match(line.text) or _CAPTION_RE.match(line.text):
        return True
    same_flow = line.page == previous.page and line.column == previous.column and line.top > previous.top
    if same_flow and line.top - previous.top > metrics.spacing * 1.45:
        return True
    # First-line indent, measured against the column's left edge so it also works across column/page breaks.
    size = metrics.body_size
    indent = line.x0 - metrics.left_edges.get((line.page, line.column), round(line.x0))
    previous_indent = previous.x0 - metrics.left_edges.get((previous.page, previous.column), round(previous.x0))
    if size * 0.8 <= indent <= size * 6 and previous_indent < size * 0.8:
        return True
    return previous.text.rstrip().endswith((".", "!", "?", ":")) and previous.width < metrics.typical_width * 0.75


# ── Tables and figures (pure) ────────────────────────────────────────────────

_CAPTION_PREFIX_RE = re.compile(
    r"^\s*(?P<kind>figure|fig\.|table|hình|bảng)\s*(?P<num>\d{1,3})\s*[.:\-–—]?\s*", re.IGNORECASE
)


def clean_table_rows(raw_rows: list[list[object]]) -> list[list[str]] | None:
    """Cell texts of a detected table, or None when it does not look like a real table.

    Empty rows and columns go; rows stacked in one cell (booktabs bodies) are split. A "table" with one column, a single row, or prose-length cells is
    usually text between two rules (a boxed abstract, a page header) and is rejected.
    """
    rows: list[list[str]] = []
    for raw in raw_rows:
        parts = [normalize_pdf_text(str(value or ""))[0].split("\n") for value in raw]
        heights = {len(lines) for lines in parts if any(line.strip() for line in lines)}
        # A booktabs body has no rules between its rows, so several rows arrive as one, each cell
        # holding one line per row. Split them when every filled cell has the same number of lines;
        # otherwise the lines are wrapped text inside one cell and are joined.
        if len(heights) == 1 and (count := heights.pop()) > 1:
            split = [[lines[i] if len(lines) == count else "" for lines in parts] for i in range(count)]
        else:
            split = [[" ".join(lines) for lines in parts]]
        for cells in split:
            cells = [collapse_whitespace(cell) for cell in cells]
            if any(cells):
                rows.append(cells)
    if len(rows) < 2:
        return None
    width = max(len(row) for row in rows)
    rows = [row + [""] * (width - len(row)) for row in rows]
    keep = [col for col in range(width) if any(row[col] for row in rows)]
    rows = [[row[col] for col in keep] for row in rows]
    if len(keep) < 2:
        return None
    filled = [cell for row in rows for cell in row if cell]
    if any(len(cell) > MAX_TABLE_CELL_CHARS for cell in filled):
        return None
    # Most rows should use at least two columns; otherwise it is a list of lines, not a table.
    if sum(1 for row in rows if sum(1 for cell in row if cell) >= 2) * 2 < len(rows):
        return None
    return rows


def rows_from_words(words: list[PdfWord]) -> list[list[str]]:
    """Rows and columns of a table without vertical rules, rebuilt from where its words sit.

    pdfplumber's text strategy guesses column edges from words that share an x position, and in
    a small booktabs table two such words are enough to cut "Ours" into "Ou" and "rs". Here a
    column is a run of x positions covered by words in any row, and columns are split only where
    every row leaves a gap wider than a space (tabular puts 2 x tabcolsep = 12pt between columns).
    """
    if not words:
        return []
    spans = sorted((word.x0, word.x1) for word in words)
    columns: list[list[float]] = [list(spans[0])]
    for x0, x1 in spans[1:]:
        if x0 - columns[-1][1] < MIN_TABLE_COLUMN_GAP:
            columns[-1][1] = max(columns[-1][1], x1)
        else:
            columns.append([x0, x1])
    lines: list[list[PdfWord]] = []
    for word in sorted(words, key=lambda w: (w.top, w.x0)):
        if lines and word.top - lines[-1][0].top <= max(2.0, (word.bottom - word.top) / 2):
            lines[-1].append(word)
        else:
            lines.append([word])
    rows: list[list[str]] = []
    for line in lines:
        cells: list[list[str]] = [[] for _ in columns]
        for word in sorted(line, key=lambda w: w.x0):
            center = (word.x0 + word.x1) / 2
            col = next((i for i, (c0, c1) in enumerate(columns) if c0 <= center <= c1), len(columns) - 1)
            cells[col].append(word.text)
        rows.append([" ".join(cell) for cell in cells])
    return rows


def _object_column(lines: list[PdfLine], page: int, x0: float, x1: float) -> int:
    columns = Counter(
        line.column for line in lines if line.page == page and line.x0 < x1 and line.x1 > x0 and line.column
    )
    return columns.most_common(1)[0][0] if columns else 0


def insertion_index(lines: list[PdfLine], page: int, top: float, x0: float, x1: float) -> int:
    """Where an object at (page, top) belongs among ``lines`` (which are in reading order)."""
    column = _object_column(lines, page, x0, x1)
    last_on_page = None
    for index, line in enumerate(lines):
        if line.page < page:
            continue
        if line.page > page:
            return index if last_on_page is None else last_on_page + 1
        last_on_page = index
        same_flow = column == 0 or line.column in (0, column)
        if same_flow and line.top >= top:
            # In a two-column page the full-width lines come first; an object in the right column
            # goes after the left column's lines.
            if column == 2 and line.column == 1:
                continue
            return index
    return len(lines) if last_on_page is None else last_on_page + 1


def attach_captions(blocks: list[Block]) -> list[Block]:
    """Turn a "Table 2: …" paragraph next to a table (or "Figure 1. …" next to a figure) into its caption."""
    out: list[Block] = list(blocks)
    used: set[int] = set()
    for index, block in enumerate(out):
        if not isinstance(block, (TableBlock, FigureBlock)) or block.caption:
            continue
        want = ("table", "bảng") if isinstance(block, TableBlock) else ("figure", "fig.", "hình")
        # Tables are captioned above, figures below; look there first, then on the other side.
        order = (index - 1, index + 1) if isinstance(block, TableBlock) else (index + 1, index - 1)
        for near in order:
            if near in used or not 0 <= near < len(out):
                continue
            candidate = out[near]
            if not isinstance(candidate, ParagraphBlock):
                continue
            match = _CAPTION_PREFIX_RE.match(candidate.plain)
            if match and match.group("kind").lower() in want:
                block.caption = escape_latex(candidate.plain[match.end() :].strip()) or None
                used.add(near)
                break
    return [block for index, block in enumerate(out) if index not in used]


def build_pdf_blocks(
    lines: list[PdfLine],
    page_count: int,
    tables: list[PdfTable] | None = None,
    figures: list[tuple[PdfImage, str]] | None = None,
) -> tuple[str | None, list[Block], int]:
    """Return ``(title, blocks, heading_count)`` for extracted lines, with tables and figures
    (``(image, asset path)``) placed where they sat on the page."""
    lines = [line for line in remove_page_furniture(lines, page_count) if line.text.strip()]
    if not lines:
        return None, [], 0
    body_size = dominant_font_size(lines)
    title_indices = set(detect_title(lines, body_size))
    title = " ".join(lines[i].text for i in sorted(title_indices)) or None
    content = [line for i, line in enumerate(lines) if i not in title_indices]
    headings = classify_headings(content, body_size, has_front_matter=bool(title_indices))
    body_lines = [line for i, line in enumerate(content) if i not in headings]
    metrics = _FlowMetrics(
        spacing=_line_spacing(content, body_size),
        typical_width=_typical_width(body_lines),
        body_size=body_size,
        left_edges=_left_edges(body_lines),
    )

    blocks: list[Block] = []
    paragraph: list[PdfLine] = []
    previous_heading: tuple[int, HeadingCandidate] | None = None

    placed: dict[int, list[Block]] = defaultdict(list)
    for table in tables or []:
        rows = [[TableCell(latex=escape_latex(cell)) for cell in row] for row in table.rows]
        placed[insertion_index(content, table.page, table.top, table.x0, table.x1)].append(TableBlock(rows=rows))
    for image, path in figures or []:
        width = min(1.0, max(0.3, round((image.x1 - image.x0) / 470.0, 2)))
        placed[insertion_index(content, image.page, image.top, image.x0, image.x1)].append(
            FigureBlock(path=path, width=width)
        )

    def flush() -> None:
        if paragraph:
            text = join_lines([line.text for line in paragraph])
            bullet = _BULLET_RE.match(text)
            ordered = None if bullet else _ORDERED_MARKER_RE.match(text)
            if bullet or ordered:
                marker = bullet or ordered
                blocks.append(ListItemBlock(ordered=bool(ordered), level=0, latex=escape_latex(text[marker.end() :])))
            elif text:
                blocks.append(ParagraphBlock(latex=escape_latex(text), plain=text))
            paragraph.clear()

    for index, line in enumerate(content):
        if index in placed:
            flush()
            blocks.extend(placed.pop(index))
        candidate = headings.get(index)
        if candidate is not None:
            flush()
            last = blocks[-1] if blocks else None
            if (
                candidate.kind == "size"
                and previous_heading is not None
                and previous_heading[0] == index - 1
                and previous_heading[1].kind == "size"
                and previous_heading[1].size == candidate.size
                and isinstance(last, HeadingBlock)
                and line.top - content[index - 1].bottom < 1.5 * line.size
            ):
                merged = f"{last.plain} {line.text}"
                blocks[-1] = HeadingBlock(
                    level=last.level, latex=escape_latex(strip_heading_number(merged)), plain=merged
                )
            else:
                blocks.append(
                    HeadingBlock(
                        level=candidate.level, latex=escape_latex(strip_heading_number(line.text)), plain=line.text
                    )
                )
            previous_heading = (index, candidate)
            continue
        if paragraph and _starts_new_paragraph(paragraph[-1], line, metrics):
            flush()
        paragraph.append(line)
    flush()
    for index in sorted(placed):  # objects after the last line
        blocks.extend(placed[index])

    blocks = attach_captions(blocks)
    blocks = extract_abstract(blocks)  # an "Abstract" heading is folded into the abstract environment
    heading_count = sum(1 for block in blocks if isinstance(block, HeadingBlock))
    return title, blocks, heading_count


# ── pdfplumber extraction ────────────────────────────────────────────────────


def _is_bold_font(fontname: object) -> bool:
    name = str(fontname or "").lower()
    return any(token in name for token in ("bold", "black", "heavy", "semibold", ",b"))


def _clean_metadata_title(value: object) -> str | None:
    if isinstance(value, bytes):
        value = value.decode("utf-8", errors="ignore")
    if not isinstance(value, str):
        return None
    title = collapse_whitespace(value.replace("\x00", ""))
    title = re.sub(r"^microsoft\s+(?:word|powerpoint)\s*-\s*", "", title, flags=re.IGNORECASE)
    if not title or title.lower() in {"untitled", "title"}:
        return None
    if re.search(r"\.(?:docx?|tex|dvi|pdf|pptx?|odt|rtf)$", title, re.IGNORECASE):
        return None
    return title


def _pdf_error(exc: Exception) -> DocumentImportError:
    text = f"{exc!r} {exc.__cause__!r}".lower()
    if "password" in text or "encrypt" in text:
        return DocumentImportError("pdf_encrypted", "The PDF is password-protected. Remove the password and try again.")
    return DocumentImportError("pdf_invalid", "The PDF could not be read. It may be corrupt.")


# Ruled tables first (every cell boxed); then booktabs-style tables, which have only horizontal rules,
# with columns read from the alignment of the words between them.
_TABLE_STRATEGIES = (
    {"vertical_strategy": "lines", "horizontal_strategy": "lines"},
    {
        "vertical_strategy": "text",
        "horizontal_strategy": "lines",
        "snap_tolerance": 3,
        "intersection_tolerance": 5,
        "text_x_tolerance": PDF_X_TOLERANCE,
        "min_words_vertical": 2,
    },
)


def _overlaps(a: tuple[float, float, float, float], b: tuple[float, float, float, float]) -> bool:
    return a[0] < b[2] and b[0] < a[2] and a[1] < b[3] and b[1] < a[3]


def _page_tables(page, index: int, words: list[PdfWord]) -> list[PdfTable]:
    found: list[PdfTable] = []
    for settings in _TABLE_STRATEGIES:
        try:
            candidates = page.find_tables(table_settings=settings)
        except Exception:
            continue
        for candidate in candidates:
            x0, top, x1, bottom = (float(v) for v in candidate.bbox)
            if any(_overlaps((x0, top, x1, bottom), (t.x0, t.top, t.x1, t.bottom)) for t in found):
                continue
            try:
                if settings["vertical_strategy"] == "text":
                    inside = [
                        w for w in words if x0 <= (w.x0 + w.x1) / 2 <= x1 and top <= (w.top + w.bottom) / 2 <= bottom
                    ]
                    rows = clean_table_rows(rows_from_words(inside))
                else:
                    rows = clean_table_rows(candidate.extract(x_tolerance=PDF_X_TOLERANCE))
            except Exception:
                rows = None
            if rows:
                found.append(PdfTable(page=index, x0=x0, x1=x1, top=top, bottom=bottom, rows=rows))
        if found:
            break
    return found


def _page_images(page, index: int, budget: int) -> list[PdfImage]:
    out: list[PdfImage] = []
    # The whole page is drawn before the figure is cut out, and a page can be 200 inches wide.
    square_inches = float(page.width) * float(page.height) / 72**2
    resolution = min(FIGURE_DPI, int(math.sqrt(MAX_PAGE_PIXELS / max(square_inches, 1))))
    for raw in page.images or []:
        if len(out) >= budget:
            break
        try:
            x0, top = max(0.0, float(raw["x0"])), max(0.0, float(raw["top"]))
            x1, bottom = min(float(page.width), float(raw["x1"])), min(float(page.height), float(raw["bottom"]))
        except (KeyError, TypeError, ValueError):
            continue
        if x1 - x0 < MIN_FIGURE_WIDTH or bottom - top < MIN_FIGURE_HEIGHT:
            continue
        try:
            rendered = page.crop((x0, top, x1, bottom)).to_image(resolution=resolution).original
            buffer = io.BytesIO()
            rendered.save(buffer, format="PNG", optimize=True)
        except Exception:
            continue
        out.append(PdfImage(page=index, x0=x0, x1=x1, top=top, bottom=bottom, png=buffer.getvalue()))
    return out


def _inside_any(word: PdfWord, tables: list[PdfTable]) -> bool:
    cx, cy = (word.x0 + word.x1) / 2, (word.top + word.bottom) / 2
    return any(t.x0 - 1 <= cx <= t.x1 + 1 and t.top - 1 <= cy <= t.bottom + 1 for t in tables)


def extract_pdf(data: bytes, *, max_pages: int = MAX_PDF_PAGES) -> PdfExtraction:
    import pdfplumber

    try:
        pdf = pdfplumber.open(io.BytesIO(data))
    except Exception as exc:
        raise _pdf_error(exc) from exc

    result = PdfExtraction()
    with pdf:
        try:
            pages = pdf.pages
            result.page_count = len(pages)
            result.metadata_title = _clean_metadata_title((pdf.metadata or {}).get("Title"))
            for index, page in enumerate(pages[:max_pages]):
                # x_tolerance below the default 3pt: tightly justified columns squeeze inter-word
                # spaces to ~2pt and would otherwise glue words together.
                raw_words = page.extract_words(
                    x_tolerance=PDF_X_TOLERANCE, extra_attrs=["size", "fontname"], keep_blank_chars=False
                )
                words: list[PdfWord] = []
                for raw in raw_words:
                    if not raw.get("upright", True):
                        continue  # rotated margin text (e.g. arXiv stamps)
                    text, removed = normalize_pdf_text(str(raw.get("text", "")))
                    result.unmapped_glyphs += removed
                    if not text.strip():
                        continue
                    words.append(
                        PdfWord(
                            text=text,
                            x0=float(raw["x0"]),
                            x1=float(raw["x1"]),
                            top=float(raw["top"]),
                            bottom=float(raw["bottom"]),
                            size=float(raw.get("size") or 0.0),
                            bold=_is_bold_font(raw.get("fontname")),
                        )
                    )
                tables = _page_tables(page, index, words) if len(result.tables) < MAX_PDF_TABLES else []
                if tables:
                    # The table's words come back as cells, not also as paragraphs.
                    words = [word for word in words if not _inside_any(word, tables)]
                    result.tables.extend(tables[: MAX_PDF_TABLES - len(result.tables)])
                figure_budget = MAX_PDF_FIGURES - len(result.images)
                if figure_budget > 0:
                    result.images.extend(_page_images(page, index, figure_budget))
                result.lines.extend(layout_page_lines(words, float(page.width), float(page.height), index))
                result.pages_read = index + 1
                page.close()
        except DocumentImportError:
            raise
        except Exception as exc:
            raise _pdf_error(exc) from exc
    return result


def convert_pdf(data: bytes, filename: str) -> ImportedProject:
    extraction = extract_pdf(data)
    assets: list[ImportedAsset] = []
    figures: list[tuple[PdfImage, str]] = []
    total = 0
    for image in extraction.images:
        total += len(image.png)
        if total > MAX_PDF_FIGURE_BYTES:
            break
        path = f"figures/figure{len(assets) + 1}.png"
        assets.append(ImportedAsset(name=path, mime_type="image/png", data=image.png))
        figures.append((image, path))
    title, blocks, heading_count = build_pdf_blocks(extraction.lines, extraction.pages_read, extraction.tables, figures)
    if not blocks and not title:
        raise DocumentImportError(
            "pdf_no_text",
            "No extractable text was found. Scanned PDFs need OCR, which is not supported.",
        )

    rebuilt = []
    if extraction.tables:
        rebuilt.append(f"{len(extraction.tables)} table(s)")
    if figures:
        rebuilt.append(f"{len(figures)} image(s)")
    warnings = [
        ImportWarning(
            code="pdf_text_only",
            message=(
                "PDF import is lossy: "
                + (f"{' and '.join(rebuilt)} were rebuilt, but " if rebuilt else "")
                + "equations, vector drawings, tables without ruling lines and the original layout are not "
                "preserved. Review the converted text carefully."
            ),
        )
    ]
    if extraction.page_count > extraction.pages_read:
        warnings.append(
            ImportWarning(
                code="pdf_pages_truncated",
                message=f"Only the first {extraction.pages_read} of {extraction.page_count} pages were imported.",
                count=extraction.page_count,
            )
        )
    if heading_count == 0:
        warnings.append(
            ImportWarning(
                code="pdf_no_headings",
                message="No headings were detected; the text was imported as plain paragraphs.",
            )
        )
    if extraction.unmapped_glyphs:
        warnings.append(
            ImportWarning(
                code="pdf_unmapped_glyphs",
                message=f"{extraction.unmapped_glyphs} character(s) could not be decoded and were removed.",
                count=extraction.unmapped_glyphs,
            )
        )

    return build_project(
        blocks=blocks,
        title_plain=title or extraction.metadata_title,
        filename=filename,
        source_format="pdf",
        assets=assets,
        warnings=warnings,
    )
