"""Title, abstract and author keywords of a LaTeX manuscript, as plain text.

Only what the author wrote is used to search the literature: no LLM rewrites the query. Every
pattern is bounded or anchored on a literal so matching stays linear (CodeQL py/polynomial-redos).
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field

from src.services.citations.formatter import latex_to_text
from src.services.parser.latex import CITE_RE, _read_braced

_COMMENT_RE = re.compile(r"(?<!\\)%[^\n]*")
_TITLE_OPEN_RE = re.compile(r"\\title\*?\s{0,5}(?:\[[^\]\[\n]{0,300}\]\s{0,5})?\{")
_KEYWORDS_CMD_RE = re.compile(r"\\(?:keywords|keyword|IEEEkeywords)\s{0,5}\{")
_KEYWORD_ENVS = ("keywords", "keyword", "IEEEkeywords")
_DROP_ARG_RE = re.compile(
    r"\\(?:label|ref|eqref|autoref|cref|Cref|pageref|url|footnote|thanks|href)\*?\s{0,3}\{[^{}\n]{0,500}\}"
)
_INLINE_MATH_RE = re.compile(r"\$[^$]{0,500}\$")
_KEYWORD_SPLIT_RE = re.compile(r"\s{0,3}(?:[,;·•]|\n\s{0,20}\n)\s{0,3}")
_KEYWORD_LABEL_RE = re.compile(r"^(?:index\s{1,3}terms|key\s{0,2}words?)\s{0,3}[:.\-—–]?\s{0,3}", re.IGNORECASE)

MAX_TITLE_CHARS = 400
MAX_ABSTRACT_CHARS = 6000
MAX_KEYWORDS = 12


@dataclass
class Manuscript:
    title: str = ""
    abstract: str = ""
    keywords: list[str] = field(default_factory=list)

    @property
    def empty(self) -> bool:
        return not (self.title or self.abstract or self.keywords)


# LaTeX source kept per output character before conversion: markup (commands, \cite keys, math)
# shrinks in the conversion, so the cut keeps a generous margin. Cutting *before* pylatexenc
# matters: it tokenizes at ~10 µs a character, so a 500 kB "abstract" would hold a worker for seconds.
_SOURCE_PER_TEXT_CHAR = 4


def _plain(fragment: str, limit: int, *, keep_math: bool = False) -> str:
    text = CITE_RE.sub(" ", fragment[: limit * _SOURCE_PER_TEXT_CHAR])
    text = _DROP_ARG_RE.sub(" ", text)
    if not keep_math:
        text = _INLINE_MATH_RE.sub(" ", text)
    return " ".join(latex_to_text(text).split())[:limit]


def plain_text(fragment: str, limit: int, *, keep_math: bool = False) -> str:
    """Plain text of a LaTeX fragment (comments, \\cite, \\ref, inline math dropped), at most ``limit`` chars."""
    return _plain(_COMMENT_RE.sub("", fragment or ""), limit, keep_math=keep_math)


def _environment(text: str, name: str) -> str:
    begin = f"\\begin{{{name}}}"
    start = text.find(begin)
    if start == -1:
        return ""
    end = text.find(f"\\end{{{name}}}", start)
    return text[start + len(begin) : end] if end != -1 else ""


def _braced_after(pattern: re.Pattern[str], text: str) -> str:
    match = pattern.search(text)
    if not match:
        return ""
    read = _read_braced(text, match.end() - 1)
    return read[0] if read else ""


_KEYWORD_SEPARATOR_CMD_RE = re.compile(r"\\(?:sep|and|par)\b")


def _split_keywords(raw: str) -> list[str]:
    # Separator commands (Elsevier's \sep, \and) would vanish in the LaTeX → text step.
    text = _KEYWORD_LABEL_RE.sub("", _plain(_KEYWORD_SEPARATOR_CMD_RE.sub(",", raw), 2000))
    out: list[str] = []
    for part in _KEYWORD_SPLIT_RE.split(text):
        keyword = part.strip(" .;:-–—")
        if 1 < len(keyword) <= 80 and keyword.lower() not in (k.lower() for k in out):
            out.append(keyword)
        if len(out) >= MAX_KEYWORDS:
            break
    return out


def _title(text: str) -> str:
    return _plain(_braced_after(_TITLE_OPEN_RE, text), MAX_TITLE_CHARS)


def manuscript_title(latex: str) -> str:
    """The title alone: converting the abstract as well takes several times as long."""
    return _title(_COMMENT_RE.sub("", latex or ""))


def extract_manuscript(latex: str) -> Manuscript:
    """Title / abstract / keywords from the manuscript source (main file first, inputs after)."""
    text = _COMMENT_RE.sub("", latex or "")
    title = _title(text)
    abstract_raw = _environment(text, "abstract") or _braced_after(re.compile(r"\\abstract\s{0,5}\{"), text)
    abstract = _plain(abstract_raw, MAX_ABSTRACT_CHARS)
    keywords_raw = next((body for name in _KEYWORD_ENVS if (body := _environment(text, name))), "")
    if not keywords_raw:
        keywords_raw = _braced_after(_KEYWORDS_CMD_RE, text)
    if not keywords_raw and abstract_raw:
        # "\textbf{Keywords:} a, b, c" written as the abstract's last paragraph.
        marker = re.search(r"(?:Key\s?words|Index\s{1,3}Terms)\s{0,3}[:.\-—–]", abstract_raw, re.IGNORECASE)
        if marker:
            keywords_raw = abstract_raw[marker.start() :]
            abstract = _plain(abstract_raw[: marker.start()], MAX_ABSTRACT_CHARS)
    return Manuscript(title=title, abstract=abstract, keywords=_split_keywords(keywords_raw) if keywords_raw else [])
