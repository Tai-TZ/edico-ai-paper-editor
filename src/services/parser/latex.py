from __future__ import annotations

import logging
import re

import bibtexparser
from bibtexparser.middlewares import RemoveEnclosingMiddleware
from bibtexparser.model import Block, Entry, ParsingFailedBlock

logger = logging.getLogger(__name__)

# Heading openers only; the title itself is read with brace balancing (``_read_braced``) so a
# title such as ``\section{The \textbf{Big} Idea}`` is not cut at the first inner ``}``.
# The optional short title is bounded and cannot cross a line or another bracket, and whitespace
# is matched once on each side of it: no two quantifiers can claim the same characters, so a
# hostile run of "\section[\section[..." stays linear (CodeQL py/polynomial-redos).
SECTION_OPEN_RE = re.compile(r"\\section\*?\s*(?:\[[^\]\[\n]{0,300}\]\s*)?\{")
SUBSECTION_OPEN_RE = re.compile(r"\\subsection\*?\s*(?:\[[^\]\[\n]{0,300}\]\s*)?\{")
# Kept for callers that only need a quick, flat match (titles without nested braces).
SECTION_RE = re.compile(r"\\section\*?\{([^}]*)\}", re.MULTILINE)
SUBSECTION_RE = re.compile(r"\\subsection\*?\{([^}]*)\}", re.MULTILINE)
# \cite, natbib (\citep[pre][post]{…}, \citet, \citeauthor*, and the capitalised \Citep/\Citet/\Cite forms)
# and biblatex (\parencite, \textcite, \autocite, \Textcite, …).
#
# The command name is one run of letters checked for "cite"/"Cite" by a lookahead, not
# "[A-Za-z]*cite[A-Za-z]*": that form can split "\\citecitecite…" in many ways and is quadratic on
# hostile input (CodeQL py/polynomial-redos). The optional [pre][post] notes are bounded and
# whitespace is matched once around each, for the same reason.
CITE_RE = re.compile(r"\\(?=[A-Za-z]*[Cc]ite)([A-Za-z]+)\*?\s*(?:\[[^\]\[\n]{0,300}\]\s*){0,2}\{([^}]+)\}")
# Commands that match CITE_RE but do not cite a key in the text.
_NON_CITE_COMMANDS = frozenset({"nocite", "citestyle", "setcitestyle"})
# "@type{key," (or "@type(key,") — stripped from an entry's raw text to get its field body.
_BIB_ENTRY_HEADER_RE = re.compile(r"^\s*@\s*\w+\s*[{(]\s*[^,\s]*\s*,?")
_REMOVE_ENCLOSING = RemoveEnclosingMiddleware(allow_inplace_modification=True)


def find_section_for_query(query: str, sections: list[dict]) -> dict | None:
    """Match a manuscript section mentioned in the user query."""
    if not query or not sections:
        return None

    q = query.lower()
    aliases: dict[str, list[str]] = {
        "abstract": ["abstract", "tóm tắt", "tom tat", "phần abstract", "phan abstract"],
        "introduction": ["introduction", "mở đầu", "mo dau", "phần introduction"],
        "methods": ["methods", "methodology", "phương pháp", "phuong phap", "materials and methods"],
        "results": ["results", "kết quả", "ket qua"],
        "discussion": ["discussion", "thảo luận", "thao luan"],
        "conclusion": ["conclusion", "conclustion", "kết luận", "ket luan"],
    }

    for section in sections:
        name = (section.get("name") or "").strip()
        if not name:
            continue
        lower_name = name.lower()
        if lower_name in q:
            return section
        for key, terms in aliases.items():
            if lower_name == key or key in lower_name:
                if any(term in q for term in terms):
                    return section
    return None


def _read_braced(text: str, open_brace: int) -> tuple[str, int] | None:
    """The text inside the ``{`` at ``open_brace`` up to its matching ``}``, and the index after it.

    ``None`` when the group never closes. Escaped braces (``\\{``/``\\}``) do not count.
    """
    depth = 0
    i = open_brace
    while i < len(text):
        ch = text[i]
        if ch == "\\":
            i += 2
            continue
        if ch == "{":
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth == 0:
                return text[open_brace + 1 : i], i + 1
        i += 1
    return None


def _headings(pattern: re.Pattern[str], text: str) -> list[tuple[int, str, int]]:
    """``(start, title, end_of_heading)`` for every heading ``pattern`` opens in ``text``."""
    found: list[tuple[int, str, int]] = []
    for match in pattern.finditer(text):
        braced = _read_braced(text, match.end() - 1)
        if braced is None:
            continue
        title, after = braced
        found.append((match.start(), title.strip(), after))
    return found


# Where the last section's body stops: the end of the document or the start of the bibliography
# (neither belongs to the section's prose).
_BODY_TAIL_RE = re.compile(
    r"\\end\{document\}|\\bibliography\{|\\printbibliography\b|\\begin\{thebibliography\}|\\bibliographystyle\{"
)


_ABSTRACT_OPEN_RE = re.compile(r"\\begin\{abstract\}", re.IGNORECASE)
_ABSTRACT_CLOSE_RE = re.compile(r"\\end\{abstract\}", re.IGNORECASE)
_BIBLIOGRAPHY_OPEN_RE = re.compile(r"\\begin\{thebibliography\}")
_BIBLIOGRAPHY_CLOSE_RE = re.compile(r"\\end\{thebibliography\}")


def _between(open_re: re.Pattern[str], close_re: re.Pattern[str], text: str) -> str | None:
    """Text of the first environment, or ``None``.

    Two linear searches: a single ``open(.*?)close`` regex rescans the rest of the document from every
    opening when nothing closes it.
    """
    opened = open_re.search(text)
    closed = close_re.search(text, opened.end()) if opened else None
    return text[opened.end() : closed.start()] if opened and closed else None


def parse_latex_sections(latex: str) -> list[dict]:
    sections: list[dict] = []
    abstract = _between(_ABSTRACT_OPEN_RE, _ABSTRACT_CLOSE_RE, latex)
    if abstract is not None:
        sections.append(
            {
                "name": "Abstract",
                "content": abstract.strip(),
                "kind": "abstract",
            }
        )

    headings = _headings(SECTION_OPEN_RE, latex)
    for index, (_start, name, after) in enumerate(headings):
        if index + 1 < len(headings):
            end = headings[index + 1][0]
        else:
            tail = _BODY_TAIL_RE.search(latex, after)
            end = tail.start() if tail else len(latex)
        body = latex[after:end].strip()
        subsections = [title for _s, title, _a in _headings(SUBSECTION_OPEN_RE, body) if title]
        sections.append(
            {
                "name": name,
                "content": body,
                "kind": "section",
                "subsections": subsections,
            }
        )
    return sections


def extract_cite_keys(latex: str) -> list[str]:
    keys: list[str] = []
    seen: set[str] = set()
    for match in CITE_RE.finditer(latex):
        if match.group(1) in _NON_CITE_COMMANDS:
            continue
        for key in match.group(2).split(","):
            k = key.strip()
            if k and k not in seen:
                seen.add(k)
                keys.append(k)
    return keys


def extract_bib_content(latex: str, bib_content: str = "") -> str:
    if bib_content.strip():
        return bib_content
    return _between(_BIBLIOGRAPHY_OPEN_RE, _BIBLIOGRAPHY_CLOSE_RE, latex) or ""


def _usable_entry(block: Block, library: bibtexparser.Library) -> Entry | None:
    """The entry a parsed block stands for; ``None`` for non-entries and blocks that failed to parse.

    A duplicate cite key or a duplicate field makes bibtexparser set the entry aside as a failed block.
    It is still used (later duplicates win, as with the former regex parser), so its enclosing is removed here.
    """
    if isinstance(block, Entry):
        return block
    inner = getattr(block, "ignore_error_block", None)
    if not isinstance(inner, Entry):
        return None
    if RemoveEnclosingMiddleware.metadata_key() not in inner.parser_metadata:
        inner = _REMOVE_ENCLOSING.transform_entry(inner, library)
    return inner


def _iter_bib_entries(bib: str, caller: str):
    """Yield ``(key, type, fields, raw_entry)`` for every usable entry; never raises.

    ``fields`` maps lower-cased field names to their text with only the outer ``{…}`` / ``"…"`` removed.
    """
    if not bib.strip():
        return
    try:
        library = bibtexparser.parse_string(bib)
    except Exception:
        logger.warning("%s: bibtexparser failed on the bibliography", caller, exc_info=True)
        return

    skipped = 0
    for block in library.blocks:
        entry = _usable_entry(block, library)
        if entry is None:
            if isinstance(block, ParsingFailedBlock):
                skipped += 1
            continue
        fields = {field.key.lower(): str(field.value).strip() for field in entry.fields}
        yield entry.key.strip(), entry.entry_type.lower(), fields, entry.raw or ""
    if skipped:
        logger.warning("%s: skipped %d BibTeX block(s) that could not be parsed", caller, skipped)


def parse_bib_entries(bib: str) -> dict[str, dict]:
    """Map cite key → ``{key, type, title, author, year, doi, eprint, journal, raw}`` (all strings).

    Field values are the BibTeX field text with only the outer ``{…}`` / ``"…"`` removed — inner braces and
    LaTeX macros are kept and ``@string`` macros are resolved. ``raw`` is the entry body after ``key,``.
    Blocks that cannot be parsed are skipped (and logged); this never raises.
    """
    entries: dict[str, dict] = {}
    for key, entry_type, fields, raw in _iter_bib_entries(bib, "parse_bib_entries"):
        entries[key] = {
            "key": key,
            "type": entry_type,
            "title": fields.get("title", ""),
            "author": fields.get("author", ""),
            "year": fields.get("year", ""),
            "doi": fields.get("doi", ""),
            "eprint": fields.get("eprint", ""),
            "journal": fields.get("journal", ""),
            "raw": _BIB_ENTRY_HEADER_RE.sub("", raw, count=1).strip(),
        }
    return entries


def parse_bib_records(bib: str) -> list[dict]:
    """Every usable entry as ``{key, type, fields}`` in file order, with *all* fields kept.

    The fixed-shape ``parse_bib_entries`` drops volume/pages/booktitle/publisher; the reference
    formatter needs them. A duplicated key keeps its last occurrence (as ``parse_bib_entries`` does).
    """
    records: dict[str, dict] = {}
    for key, entry_type, fields, _raw in _iter_bib_entries(bib, "parse_bib_records"):
        records.pop(key, None)
        records[key] = {"key": key, "type": entry_type, "fields": fields}
    return list(records.values())


STANDARD_SECTIONS = [
    "abstract",
    "introduction",
    "related work",
    "methods",
    "methodology",
    "materials and methods",
    "experiments",
    "results",
    "discussion",
    "conclusion",
]

# IMRaD groups — any alias match counts as present.
_IMRAD_GROUPS: list[tuple[str, tuple[str, ...]]] = [
    ("Abstract", ("abstract", "tóm tắt", "tom tat")),
    ("Introduction", ("introduction", "intro", "giới thiệu", "gioi thieu", "mở đầu", "mo dau")),
    (
        "Methods",
        (
            "method",
            "methodology",
            "materials and methods",
            "materials",
            "experiment",
            "approach",
            "phương pháp",
            "phuong phap",
            "experimental setup",
        ),
    ),
    ("Results", ("result", "kết quả", "ket qua", "findings")),
    ("Discussion", ("discussion", "thảo luận", "thao luan")),
    ("Conclusion", ("conclusion", "kết luận", "ket luan")),
]

_IMRAD_ORDER = ("Introduction", "Methods", "Results", "Discussion", "Conclusion")


def _section_name_matches(name: str, patterns: tuple[str, ...]) -> bool:
    lower = name.lower()
    return any(pattern in lower for pattern in patterns)


def _find_group_index(section_names: list[str], patterns: tuple[str, ...]) -> int | None:
    for idx, name in enumerate(section_names):
        if _section_name_matches(name, patterns):
            return idx
    return None


def _group_patterns(label: str) -> tuple[str, ...]:
    for group_label, patterns in _IMRAD_GROUPS:
        if group_label == label:
            return patterns
    return ()


def analyze_structure(sections: list[dict]) -> list[dict]:
    """Rule-based structure suggestions (no LLM)."""
    suggestions: list[dict] = []
    all_names = [str(s.get("name", "")).strip() for s in sections if str(s.get("name", "")).strip()]
    heading_names = [
        str(s.get("name", "")).strip()
        for s in sections
        if s.get("kind") == "section" and str(s.get("name", "")).strip()
    ]
    name_list = [n.lower() for n in all_names]

    group_present: dict[str, bool] = {}
    group_index: dict[str, int | None] = {}
    for label, patterns in _IMRAD_GROUPS:
        present = any(_section_name_matches(n, patterns) for n in all_names)
        group_present[label] = present
        group_index[label] = _find_group_index(heading_names, patterns)

    for label, patterns in _IMRAD_GROUPS:
        if group_present[label]:
            continue
        if label == "Abstract":
            msg = "Thiếu Abstract — nên có \\begin{abstract} hoặc section tóm tắt."
        elif label == "Methods":
            msg = "Thiếu phần Methods/Phương pháp — bài IMRaD cần mô tả phương pháp trước Results."
        else:
            msg = f"Thiếu phần {label} — khung IMRaD thường cần section này."
        suggestions.append(
            {
                "type": "missing",
                "section": label,
                "message": msg,
                "severity": "warning",
            }
        )

    # IMRaD order on \\section headings (skip abstract block).
    ordered: list[tuple[str, int]] = []
    for label in _IMRAD_ORDER:
        idx = group_index.get(label)
        if idx is not None:
            ordered.append((label, idx))
    for i in range(1, len(ordered)):
        prev_label, prev_idx = ordered[i - 1]
        curr_label, curr_idx = ordered[i]
        if curr_idx < prev_idx:
            suggestions.append(
                {
                    "type": "misplaced",
                    "section": curr_label,
                    "message": (f"Thứ tự IMRaD: {prev_label} nên đứng trước {curr_label}."),
                    "severity": "warning",
                }
            )

    for idx, section in enumerate(sections):
        content_len = len(section.get("content", ""))
        if content_len < 80 and section.get("kind") == "section":
            suggestions.append(
                {
                    "type": "length",
                    "section": section["name"],
                    "message": f"Section '{section['name']}' rất ngắn ({content_len} ký tự).",
                    "severity": "info",
                }
            )
        lower = section["name"].lower()
        if (
            section.get("kind") == "section"
            and any(p in lower for p in _group_patterns("Methods"))
            and idx > 0
            and any(p in name_list[max(0, idx - 1)] for p in _group_patterns("Results"))
        ):
            suggestions.append(
                {
                    "type": "misplaced",
                    "section": section["name"],
                    "message": "Methods thường đứng trước Results trong khung IMRaD.",
                    "severity": "warning",
                }
            )

    return suggestions
