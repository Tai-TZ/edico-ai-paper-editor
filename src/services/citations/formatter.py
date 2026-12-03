"""Deterministic reference-list formatter: BibTeX entries → IEEE, APA 7 or Vancouver.

No LLM and no network: every string comes from the entry's own fields, so the formatter can never
invent a volume, a page range or a DOI. A field the style wants but the entry lacks is simply left
out and reported in ``warnings`` (the panel lists them, the author fixes the ``.bib``).

Each reference is built as a list of ``_Part`` (plain text, its LaTeX form, italic or not) and
rendered twice: ``text`` for display/copying (LaTeX accents decoded to Unicode) and ``latex`` for a
``thebibliography`` block (field values are already LaTeX, so they are kept as written; names and
connective punctuation are escaped). Titles keep the author's capitalisation: converting to
sentence case (APA, Vancouver) cannot be done safely without knowing which words are proper nouns,
and BibTeX's ``{protected}`` braces are not used consistently enough to rely on.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Literal

from pylatexenc.latex2text import LatexNodes2Text, MacroTextSpec, get_default_latex_context_db

ReferenceStyle = Literal["ieee", "apa", "vancouver"]

# \bibliographystyle that produces the closest result with BibTeX, offered as a hint.
BIBTEX_STYLE_HINT: dict[str, str] = {"ieee": "IEEEtran", "apa": "apalike", "vancouver": "vancouver"}

_MONTHS = {
    "jan": ("January", "Jan."),
    "feb": ("February", "Feb."),
    "mar": ("March", "Mar."),
    "apr": ("April", "Apr."),
    "may": ("May", "May"),
    "jun": ("June", "Jun."),
    "jul": ("July", "Jul."),
    "aug": ("August", "Aug."),
    "sep": ("September", "Sep."),
    "oct": ("October", "Oct."),
    "nov": ("November", "Nov."),
    "dec": ("December", "Dec."),
}

_LATEX_SPECIALS = {
    "&": r"\&",
    "%": r"\%",
    "$": r"\$",
    "#": r"\#",
    "_": r"\_",
    "{": r"\{",
    "}": r"\}",
    "~": r"\textasciitilde{}",
    "^": r"\textasciicircum{}",
    "\\": r"\textbackslash{}",
}


def _text_context():
    # pylatexenc drops the logo macros entirely ("The {\\TeX}book" → "The book"); spell them out.
    db = get_default_latex_context_db()
    logos = {
        "TeX": "TeX",
        "LaTeX": "LaTeX",
        "LaTeXe": "LaTeX2e",
        "BibTeX": "BibTeX",
        "XeTeX": "XeTeX",
        "LuaTeX": "LuaTeX",
    }
    db.add_context_category(
        "edico-logos", macros=[MacroTextSpec(name, text) for name, text in logos.items()], prepend=True
    )
    return db


_TO_TEXT = LatexNodes2Text(latex_context=_text_context(), math_mode="verbatim", strict_latex_spaces=True)
_AND_RE = re.compile(r"\s+and\s+", re.IGNORECASE)
_DOI_PREFIX_RE = re.compile(r"^(?:https?://(?:dx\.)?doi\.org/|doi:\s*)", re.IGNORECASE)


def latex_to_text(value: str) -> str:
    """LaTeX field text → plain Unicode (``{\\"o}`` → ``ö``, ``--`` → ``–``); never raises."""
    if not value:
        return ""
    try:
        text = _TO_TEXT.latex_to_text(value)
    except Exception:
        text = value.replace("{", "").replace("}", "")
    return " ".join(text.replace("---", "—").replace("--", "–").split())


def escape_latex(text: str) -> str:
    return "".join(_LATEX_SPECIALS.get(ch, ch) for ch in text)


# --------------------------------------------------------------------------------------------
# Names
# --------------------------------------------------------------------------------------------


@dataclass(frozen=True)
class PersonName:
    given: str = ""  # plain text
    family: str = ""  # plain text, including any "von" particle
    suffix: str = ""
    corporate: bool = False  # "{World Health Organization}" — never abbreviated
    others: bool = False  # BibTeX "and others"


def _split_top_level(text: str, pattern: re.Pattern[str]) -> list[str]:
    """Split ``text`` on ``pattern`` only where it occurs outside braces."""
    pieces: list[str] = []
    depth = 0
    start = 0
    i = 0
    while i < len(text):
        ch = text[i]
        if ch == "{":
            depth += 1
        elif ch == "}":
            depth = max(0, depth - 1)
        elif depth == 0:
            match = pattern.match(text, i)
            if match and match.end() > i:
                pieces.append(text[start:i])
                start = i = match.end()
                continue
        i += 1
    pieces.append(text[start:])
    return [p.strip() for p in pieces if p.strip()]


def _starts_lowercase(token: str) -> bool:
    plain = latex_to_text(token)
    return bool(plain) and plain[0].islower()


def _one_braced_group(raw: str) -> bool:
    """True for ``{World Health Organization}``: the first ``{`` closes at the very last character."""
    if not (raw.startswith("{") and raw.endswith("}")):
        return False
    depth = 0
    for index, ch in enumerate(raw):
        if ch == "{":
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth == 0:
                return index == len(raw) - 1
    return False


def parse_name(raw: str) -> PersonName:
    raw = raw.strip()
    if raw.lower() == "others":
        return PersonName(others=True)
    if _one_braced_group(raw):
        return PersonName(family=latex_to_text(raw[1:-1]), corporate=True)

    parts = _split_top_level(raw, re.compile(r","))
    if len(parts) >= 3:  # "von Last, Jr, First"
        return PersonName(given=latex_to_text(parts[2]), family=latex_to_text(parts[0]), suffix=latex_to_text(parts[1]))
    if len(parts) == 2:  # "von Last, First"
        return PersonName(given=latex_to_text(parts[1]), family=latex_to_text(parts[0]))

    tokens = _split_top_level(raw, re.compile(r"\s+"))
    if len(tokens) == 1:
        return PersonName(family=latex_to_text(tokens[0]))
    # "First von Last": the family name is the last token plus any lowercase "von" particles before it.
    family_start = len(tokens) - 1
    while family_start > 1 and _starts_lowercase(tokens[family_start - 1]):
        family_start -= 1
    given = " ".join(tokens[:family_start])
    family = " ".join(tokens[family_start:])
    return PersonName(given=latex_to_text(given), family=latex_to_text(family))


def parse_names(field_value: str) -> list[PersonName]:
    if not field_value.strip():
        return []
    return [parse_name(chunk) for chunk in _split_top_level(field_value, _AND_RE)]


def initials(given: str, *, dots: bool = True, hyphen: bool = True) -> str:
    """``"Jean-Paul Marie"`` → ``"J.-P. M."`` (dots) or ``"JPM"`` (Vancouver)."""
    out: list[str] = []
    for word in given.replace(".", ". ").split():
        pieces = [p for p in word.split("-") if p]
        letters = [p[0].upper() for p in pieces if p[0].isalpha()]
        if not letters:
            continue
        if dots:
            out.append(("-" if hyphen else "").join(f"{letter}." for letter in letters))
        else:
            out.append("".join(letters))
    return (" " if dots else "").join(out)


# --------------------------------------------------------------------------------------------
# Rendering parts
# --------------------------------------------------------------------------------------------


@dataclass
class _Part:
    text: str
    latex: str
    italic: bool = False


def _plain(text: str) -> _Part:
    return _Part(text, escape_latex(text))


def _field(fields: dict[str, str], name: str, *, italic: bool = False) -> _Part | None:
    raw = (fields.get(name) or "").strip()
    if not raw:
        return None
    return _Part(latex_to_text(raw), raw, italic)


def _url_part(url: str) -> _Part:
    return _Part(url, rf"\url{{{url}}}")


@dataclass
class FormattedReference:
    key: str
    entry_type: str
    label: str  # "[3]" (IEEE), "3." (Vancouver), "" (APA)
    text: str
    latex: str
    parts: list[dict] = field(default_factory=list)  # [{text, italic}] for rich display
    warnings: list[str] = field(default_factory=list)  # missing fields, e.g. "year"
    cited: bool = True


# A field that already ends in "." (an abbreviated journal, "et al.") followed by the style's own period.
_DOUBLE_PERIOD_RE = re.compile(r"(?<!\.)\.\.(?!\.)")


def _tidy(rendered: str) -> str:
    tidied = _DOUBLE_PERIOD_RE.sub(".", rendered)
    # A trailing space left before the closing period when the fields after it were all missing.
    # String ops, not r"\s+\.$": that regex is quadratic on long whitespace runs.
    if tidied.endswith(".") and tidied[:-1] != tidied[:-1].rstrip():
        tidied = tidied[:-1].rstrip() + "."
    return tidied


class _Builder:
    def __init__(self) -> None:
        self.parts: list[_Part] = []

    def add(self, part: _Part | str | None) -> None:
        if part is None:
            return
        if isinstance(part, str):
            part = _plain(part)
        if part.text:
            self.parts.append(part)

    def render(self) -> tuple[str, str, list[dict]]:
        merged: list[_Part] = []
        for part in self.parts:
            if merged and merged[-1].italic == part.italic:
                merged[-1] = _Part(merged[-1].text + part.text, merged[-1].latex + part.latex, part.italic)
            else:
                merged.append(_Part(part.text, part.latex, part.italic))
        text = _tidy(" ".join("".join(p.text for p in merged).split()))
        latex = "".join(rf"\emph{{{p.latex}}}" if p.italic else p.latex for p in merged)
        latex = _tidy(" ".join(latex.split()))
        return text, latex, [{"text": p.text, "italic": p.italic} for p in merged]


def _pages(fields: dict[str, str]) -> tuple[str, str]:
    """(plain, latex) page range; ``12--20`` → ``12–20`` / ``12--20``."""
    raw = (fields.get("pages") or "").strip()
    if not raw:
        return "", ""
    normalized = re.sub(r"\s*-{1,3}\s*", "--", raw)
    return normalized.replace("--", "–"), normalized


_DOI_SHAPE_RE = re.compile(r"^10\.\d{4,9}(?:\.\d+)*/\S+$")


def _doi(fields: dict[str, str]) -> str:
    """The DOI without resolver prefix, or "" when the field does not hold a DOI at all
    ("see publisher site", a URL): printing that as a doi.org link would be a broken reference."""
    doi = _DOI_PREFIX_RE.sub("", (fields.get("doi") or "").strip())
    return doi if _DOI_SHAPE_RE.match(doi) else ""


def _doi_warning(fields: dict[str, str]) -> list[str]:
    return ["doi"] if (fields.get("doi") or "").strip() and not _doi(fields) else []


def _month(fields: dict[str, str], *, abbreviated: bool) -> str:
    raw = latex_to_text(fields.get("month") or "").strip().lower()
    if not raw:
        return ""
    if raw.isdigit() and 1 <= int(raw) <= 12:
        raw = list(_MONTHS)[int(raw) - 1]
    full, short = _MONTHS.get(raw[:3], (raw.title(), raw.title()))
    return short if abbreviated else full


def _ordinal_edition(edition: str) -> str:
    plain = latex_to_text(edition).strip()
    if plain.isdigit():
        n = int(plain)
        suffix = "th" if 10 <= n % 100 <= 20 else {1: "st", 2: "nd", 3: "rd"}.get(n % 10, "th")
        return f"{n}{suffix}"
    return plain


def _join_with(names: list[str], *, last_sep: str, sep: str = ", ") -> str:
    if len(names) <= 1:
        return "".join(names)
    return sep.join(names[:-1]) + last_sep + names[-1]


def _missing(fields: dict[str, str], *names: str) -> list[str]:
    return [name for name in names if not (fields.get(name) or "").strip()]


# --------------------------------------------------------------------------------------------
# IEEE
# --------------------------------------------------------------------------------------------


def _ieee_name(name: PersonName) -> str:
    if name.corporate or not name.given:
        return name.family
    full = f"{initials(name.given)} {name.family}"
    return f"{full}, {name.suffix}" if name.suffix else full


def _ieee_authors(names: list[PersonName]) -> str:
    real = [n for n in names if not n.others]
    if not real:
        return ""
    if len(real) > 6 or any(n.others for n in names):
        return f"{_ieee_name(real[0])} et al."
    return _join_with([_ieee_name(n) for n in real], last_sep=", and " if len(real) > 2 else " and ")


def _format_ieee(entry_type: str, f: dict[str, str]) -> tuple[_Builder, list[str]]:
    b = _Builder()
    authors = _ieee_authors(parse_names(f.get("author", "")) or parse_names(f.get("editor", "")))
    year = latex_to_text(f.get("year", ""))
    pages_text, pages_latex = _pages(f)
    title = _field(f, "title")
    warnings = _missing(f, "author", "title", "year")

    if authors:
        b.add(authors + ", ")
    if entry_type == "book":
        if title:
            b.add(_Part(title.text, title.latex, True))
            b.add(", ")
        if f.get("edition"):
            b.add(f"{_ordinal_edition(f['edition'])} ed. ")
        if f.get("address"):
            b.add(_field(f, "address"))
            b.add(": ")
        b.add(_field(f, "publisher"))
        b.add(", " if f.get("publisher") else "")
        b.add(year)
        b.add(".")
        warnings += _missing(f, "publisher")
    else:
        if title:
            b.add("“")
            b.add(title)
            b.add(",” ")
        if entry_type == "article":
            b.add(_field(f, "journal", italic=True))
            if f.get("volume"):
                b.add(f", vol. {latex_to_text(f['volume'])}")
            if f.get("number"):
                b.add(f", no. {latex_to_text(f['number'])}")
            if pages_text:
                b.add(_Part(f", pp. {pages_text}", f", pp. {pages_latex}"))
            month = _month(f, abbreviated=True)
            b.add(f", {month} {year}" if month else f", {year}" if year else "")
            warnings += _missing(f, "journal")
        elif entry_type in {"inproceedings", "conference", "incollection"}:
            booktitle = _field(f, "booktitle", italic=True)
            if booktitle:
                b.add("in ")
                b.add(booktitle)
            if f.get("address"):
                b.add(", ")
                b.add(_field(f, "address"))
            b.add(f", {year}" if year else "")
            if pages_text:
                b.add(_Part(f", pp. {pages_text}", f", pp. {pages_latex}"))
            warnings += _missing(f, "booktitle")
        elif entry_type in {"phdthesis", "mastersthesis"}:
            b.add("Ph.D. dissertation" if entry_type == "phdthesis" else "M.S. thesis")
            if f.get("school"):
                b.add(", ")
                b.add(_field(f, "school"))
            b.add(f", {year}" if year else "")
        elif entry_type == "techreport":
            b.add(_field(f, "institution"))
            b.add(", Tech. Rep.")
            if f.get("number"):
                b.add(f" {latex_to_text(f['number'])}")
            b.add(f", {year}" if year else "")
        else:  # misc, online, unpublished, …
            b.add(_field(f, "howpublished") or _field(f, "publisher") or _field(f, "journal"))
            if f.get("howpublished") or f.get("publisher") or f.get("journal"):
                b.add(", ")
            b.add(year)
        b.add(".")
    doi = _doi(f)
    if doi:
        b.add(_Part(f" doi: {doi}.", f" doi: \\url{{{doi}}}."))
    elif f.get("url"):
        b.add(" [Online]. Available: ")
        b.add(_url_part(f["url"].strip()))
    return b, warnings


# --------------------------------------------------------------------------------------------
# APA 7
# --------------------------------------------------------------------------------------------


def _apa_name(name: PersonName) -> str:
    if name.corporate or not name.given:
        return name.family
    full = f"{name.family}, {initials(name.given)}"
    return f"{full}, {name.suffix}" if name.suffix else full


def _apa_authors(names: list[PersonName]) -> str:
    real = [n for n in names if not n.others]
    if not real:
        return ""
    rendered = [_apa_name(n) for n in real]
    if len(rendered) > 20:
        return ", ".join(rendered[:19]) + ", . . . " + rendered[-1]
    if len(rendered) == 1:
        return rendered[0]
    return ", ".join(rendered[:-1]) + ", & " + rendered[-1]


def _format_apa(entry_type: str, f: dict[str, str]) -> tuple[_Builder, list[str]]:
    b = _Builder()
    authors = _apa_authors(parse_names(f.get("author", "")) or parse_names(f.get("editor", "")))
    year = latex_to_text(f.get("year", "")) or "n.d."
    title = _field(f, "title")
    pages_text, pages_latex = _pages(f)
    warnings = _missing(f, "author", "title", "year")
    italic_title = entry_type in {"book", "phdthesis", "mastersthesis", "techreport", "misc", "online"}

    # APA puts the edition / thesis kind / report number in brackets right after the title, then the period.
    title_note = ""
    if entry_type == "book" and f.get("edition"):
        title_note = f" ({_ordinal_edition(f['edition'])} ed.)"
    elif entry_type in {"phdthesis", "mastersthesis"}:
        kind = "Doctoral dissertation" if entry_type == "phdthesis" else "Master's thesis"
        school = latex_to_text(f.get("school", ""))
        title_note = f" [{kind}{', ' + school if school else ''}]"
    elif entry_type == "techreport" and f.get("number"):
        title_note = f" (Report No. {latex_to_text(f['number'])})"

    def add_title() -> None:
        if title:
            b.add(_Part(title.text, title.latex, italic_title))
        b.add(title_note)
        if title and (title_note or not title.text.endswith(("?", "!", "."))):
            b.add(".")

    if authors:
        b.add(authors if authors.endswith(".") else authors + ".")
        b.add(f" ({year}). ")
        add_title()
    else:  # APA: with no author the title moves to the author position.
        add_title()
        b.add(f" ({year}).")

    if entry_type == "article":
        journal = _field(f, "journal", italic=True)
        if journal:
            b.add(" ")
            b.add(journal)
        if f.get("volume"):
            b.add(", ")
            b.add(_Part(latex_to_text(f["volume"]), f["volume"].strip(), True))
        if f.get("number"):
            b.add(f"({latex_to_text(f['number'])})")
        if pages_text:
            b.add(_Part(f", {pages_text}", f", {pages_latex}"))
        b.add(".")
        warnings += _missing(f, "journal")
    elif entry_type in {"inproceedings", "conference", "incollection"}:
        booktitle = _field(f, "booktitle", italic=True)
        if booktitle:
            b.add(" In ")
            b.add(booktitle)
            if pages_text:
                b.add(_Part(f" (pp. {pages_text})", f" (pp. {pages_latex})"))
            b.add(".")
        if f.get("publisher"):
            b.add(" ")
            b.add(_field(f, "publisher"))
            b.add(".")
        warnings += _missing(f, "booktitle")
    elif entry_type == "book":
        if f.get("publisher"):
            b.add(" ")
            b.add(_field(f, "publisher"))
            b.add(".")
        warnings += _missing(f, "publisher")
    elif entry_type in {"phdthesis", "mastersthesis"}:
        pass  # kind and school already sit in brackets after the title
    elif entry_type == "techreport":
        if f.get("institution"):
            b.add(" ")
            b.add(_field(f, "institution"))
            b.add(".")
    else:
        source = _field(f, "howpublished") or _field(f, "publisher")
        if source:
            b.add(" ")
            b.add(source)
            b.add(".")
    doi = _doi(f)
    if doi:
        b.add(" ")
        b.add(_url_part(f"https://doi.org/{doi}"))
    elif f.get("url"):
        b.add(" ")
        b.add(_url_part(f["url"].strip()))
    return b, warnings


# --------------------------------------------------------------------------------------------
# Vancouver (ICMJE / NLM)
# --------------------------------------------------------------------------------------------


def _vancouver_name(name: PersonName) -> str:
    if name.corporate or not name.given:
        return name.family
    return f"{name.family} {initials(name.given, dots=False)}"


def _vancouver_authors(names: list[PersonName]) -> str:
    real = [n for n in names if not n.others]
    if not real:
        return ""
    rendered = [_vancouver_name(n) for n in real]
    if len(rendered) > 6 or any(n.others for n in names):
        return ", ".join(rendered[:6]) + ", et al."
    return ", ".join(rendered) + "."


def _format_vancouver(entry_type: str, f: dict[str, str]) -> tuple[_Builder, list[str]]:
    b = _Builder()
    authors = _vancouver_authors(parse_names(f.get("author", "")) or parse_names(f.get("editor", "")))
    year = latex_to_text(f.get("year", ""))
    title = _field(f, "title")
    pages_text, pages_latex = _pages(f)
    warnings = _missing(f, "author", "title", "year")

    # NLM puts the medium / thesis kind in brackets between the title and its period.
    title_note = ""
    if entry_type == "phdthesis":
        title_note = " [dissertation]"
    elif entry_type == "mastersthesis":
        title_note = " [master's thesis]"
    elif entry_type not in {"article", "inproceedings", "conference", "incollection", "book"} and f.get("url"):
        title_note = " [Internet]"

    if authors:
        b.add(authors + " ")
    if title:
        b.add(title)
    b.add(title_note)
    if title and (title_note or not title.text.endswith(("?", "!", "."))):
        b.add(".")
    if entry_type == "article":
        journal = _field(f, "journal")
        if journal:
            b.add(" ")
            b.add(journal)
            b.add(".")
        b.add(f" {year}" if year else "")
        if f.get("volume"):
            b.add(f";{latex_to_text(f['volume'])}")
        if f.get("number"):
            b.add(f"({latex_to_text(f['number'])})")
        if pages_text:
            b.add(_Part(f":{pages_text}", f":{pages_latex}"))
        b.add(".")
        warnings += _missing(f, "journal")
    elif entry_type in {"inproceedings", "conference", "incollection"}:
        booktitle = _field(f, "booktitle")
        if booktitle:
            b.add(" In: ")
            b.add(booktitle)
            b.add(";")
        b.add(f" {year}." if year else "")
        if pages_text:
            b.add(_Part(f" p. {pages_text}.", f" p. {pages_latex}."))
        warnings += _missing(f, "booktitle")
    elif entry_type == "book":
        if f.get("edition"):
            b.add(f" {_ordinal_edition(f['edition'])} ed.")
        if f.get("address"):
            b.add(" ")
            b.add(_field(f, "address"))
            b.add(":")
        if f.get("publisher"):
            b.add(" ")
            b.add(_field(f, "publisher"))
            b.add(";")
        b.add(f" {year}." if year else "")
        warnings += _missing(f, "publisher")
    elif entry_type in {"phdthesis", "mastersthesis"}:
        if f.get("school"):
            b.add(" ")
            b.add(_field(f, "school"))
            b.add(";")
        b.add(f" {year}." if year else "")
    else:
        source = _field(f, "howpublished") or _field(f, "publisher") or _field(f, "institution")
        if source:
            b.add(" ")
            b.add(source)
            b.add(";")
        b.add(f" {year}." if year else "")
    doi = _doi(f)
    if doi:
        b.add(_Part(f" doi:{doi}", f" doi:\\url{{{doi}}}"))
    elif f.get("url"):
        b.add(" Available from: ")
        b.add(_url_part(f["url"].strip()))
    return b, warnings


_FORMATTERS = {"ieee": _format_ieee, "apa": _format_apa, "vancouver": _format_vancouver}


_SENTENCE_STARTS = (":", "?", "!")


def _lower_title_cased(part: str) -> str:
    # Title-cased ("Learning", "Self") goes down; acronyms and inner capitals (DNA, BERT, McCarthy) stay.
    rest = part[1:]
    if part[:1].isupper() and not any(ch.isupper() for ch in rest):
        return part[:1].lower() + rest
    return part


def _sentence_case_word(word: str, *, first: bool) -> str:
    if not any(ch.isalpha() for ch in word):
        return word
    if not first and (word == "I" or any(ch.isdigit() for ch in word)):
        return word
    head, *tail = word.split("-")
    if first:
        # Only the first letter goes up; "iPhone"-style words stay as written.
        if head and not head[0].isupper() and not any(ch.isupper() for ch in head[1:]):
            head = head[0].upper() + head[1:]
    else:
        head = _lower_title_cased(head)
    return "-".join([head, *(_lower_title_cased(part) for part in tail)])


def sentence_case_latex(title: str) -> str:
    """APA / Vancouver title capitalisation of a BibTeX title, LaTeX kept intact.

    Only the first word and the first word after ``:``, ``?`` or ``!`` start with a capital; other
    title-cased words are lowered. Anything in braces (``{Vietnam}``, the BibTeX way to protect a
    proper noun), commands, math, acronyms and words with inner capitals are left as written.
    """
    out: list[str] = []
    i = 0
    first = True
    word = ""

    def flush() -> None:
        nonlocal word, first
        if word:
            out.append(_sentence_case_word(word, first=first))
            first = False
            word = ""

    while i < len(title):
        ch = title[i]
        if ch == "{":
            flush()
            depth, j = 0, i
            while j < len(title):
                if title[j] == "{" and (j == 0 or title[j - 1] != "\\"):
                    depth += 1
                elif title[j] == "}" and title[j - 1] != "\\":
                    depth -= 1
                    if depth == 0:
                        break
                j += 1
            out.append(title[i : j + 1])
            first = False
            i = j + 1
        elif ch == "\\":
            flush()
            j = i + 1
            while j < len(title) and title[j].isalpha():
                j += 1
            j = max(j, i + 2)
            out.append(title[i:j])
            i = j
        elif ch == "$":
            flush()
            j = title.find("$", i + 1)
            j = len(title) - 1 if j < 0 else j
            out.append(title[i : j + 1])
            first = False
            i = j + 1
        elif ch.isalnum() or ch in "'-":
            word += ch
            i += 1
        else:
            flush()
            out.append(ch)
            if ch in _SENTENCE_STARTS:
                first = True
            i += 1
    flush()
    return "".join(out)


def _apa_sort_key(record: dict) -> tuple[str, str, str]:
    fields = record["fields"]
    names = parse_names(fields.get("author", "")) or parse_names(fields.get("editor", ""))
    lead = names[0].family if names else latex_to_text(fields.get("title", ""))
    return (lead.casefold(), latex_to_text(fields.get("year", "")), latex_to_text(fields.get("title", "")).casefold())


def format_references(
    records: list[dict],
    style: ReferenceStyle,
    cite_order: list[str],
    *,
    include_uncited: bool = False,
    sentence_case: bool = False,
) -> list[FormattedReference]:
    """Format ``records`` (from ``parse_bib_records``) in ``style``.

    IEEE and Vancouver number references in order of first citation (``cite_order``); APA sorts
    alphabetically by first author. Only cited entries are returned unless ``include_uncited``;
    uncited ones then follow the cited ones (numbered styles) or join the alphabetical list (APA).
    """
    by_key = {record["key"]: record for record in records}
    cited_keys = [key for key in dict.fromkeys(cite_order) if key in by_key]
    cited_set = set(cited_keys)
    chosen = [by_key[key] for key in cited_keys]
    if include_uncited:
        chosen += [record for record in records if record["key"] not in cited_set]
    if style == "apa":
        chosen.sort(key=_apa_sort_key)

    formatter = _FORMATTERS[style]
    out: list[FormattedReference] = []
    for index, record in enumerate(chosen, start=1):
        fields = record["fields"]
        if sentence_case and style in ("apa", "vancouver") and fields.get("title"):
            fields = {**fields, "title": sentence_case_latex(fields["title"])}
        builder, warnings = formatter(record["type"], fields)
        warnings += _doi_warning(record["fields"])
        text, latex, parts = builder.render()
        label = f"[{index}]" if style == "ieee" else f"{index}." if style == "vancouver" else ""
        out.append(
            FormattedReference(
                key=record["key"],
                entry_type=record["type"],
                label=label,
                text=text,
                latex=latex,
                parts=parts,
                warnings=list(dict.fromkeys(warnings)),
                cited=record["key"] in cited_set,
            )
        )
    return out


def thebibliography_block(references: list[FormattedReference]) -> str:
    """A drop-in ``thebibliography`` environment for the formatted list."""
    if not references:
        return ""
    widest = "9" * len(str(len(references)))
    lines = [rf"\begin{{thebibliography}}{{{widest}}}"]
    lines += [rf"\bibitem{{{ref.key}}} {ref.latex}" for ref in references]
    lines.append(r"\end{thebibliography}")
    return "\n".join(lines)
