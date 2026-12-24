"""The passages of a paper a question is about, found by their words (no model call).

The paper is cut into paragraphs, tables and figures. A passage scores for each word of the question it
holds, rare words more than common ones (BM25). Words that mean the same count too (``paper_terms``):
without them, a question in Vietnamese would share almost nothing with a paper in English.
"""

from __future__ import annotations

import math
import re
import textwrap
import unicodedata
from collections import Counter
from collections.abc import Iterator, Mapping
from dataclasses import dataclass
from functools import lru_cache
from itertools import dropwhile

from rapidfuzz import process
from rapidfuzz.distance import OSA

from src.services.paper_terms import SAME_MEANING
from src.services.parser.latex import _read_braced
from src.services.research.manuscript import plain_text

MAX_PASSAGES = 16
MAX_PASSAGE_CHARS = 1200
_SHORT_PASSAGE_CHARS = 160
_QUOTE_CHARS = 160
_MAX_QUESTION_WORDS = 300  # of a longer message, only its beginning is searched for
_KEEP_ABOVE = 0.12  # of the best passage's score
_BM25_K1 = 1.2
_BM25_B = 0.6


@dataclass(frozen=True)
class Passage:
    file: str
    line: int  # of its first line in the file, from 1
    section: str
    text: str


# --- words ---------------------------------------------------------------------------------------

_MARKS_RE = re.compile(r"[\u0300-\u036f]")
_WORD_RE = re.compile(r"\d{1,12}(?:[.,]\d{1,12}){1,4}|[^\W_]{1,40}")
_SUFFIXES = sorted(
    """izations ization isations isation izers izer izing ising ized ised izes ises ize ise ations ation
    ators ator ating ated ates ate isons ison ances ance ences ence ants ant ents ent ments ment ness
    ities ity ives ive ings ing ers er est ed es is ly al s e""".split(),
    key=len,
    reverse=True,
)
_STOPWORDS = frozenset(
    """
    a an the and or but if of in on at to for from by with about into over under between is are was were be been
    being am do does did done have has had having can could may might must shall should will would not no nor
    this that these those there here it its he she they them their his her our ours us we you your i my me mine
    what which who whom whose when where why how many much any some all each every both few more most other
    such than then so too very just also only own same as please tell explain say said says give show me paper
    manuscript section part article study thing things use used using get got get make made one two
    là có không nào gì của cho tôi mình bạn em anh chị này đó kia được bị thì mà và hay hoặc với trong ngoài
    trên dưới từ đến ra vào lên xuống như thế sao vậy à nhé nha ơi bài báo phần mục giúp xem nói các những
    một hai ba nhiều đã đang sẽ rồi chưa còn cũng rất quá làm cách dùng ai đâu khi nếu tại bởi nên để họ nó
    chúng ta hả ừ nhỉ hơn ít cái chiếc theo về lại đi thôi gồm
    """.split()
)
_MAX_PHRASE_WORDS = 4
_MIN_TYPO_CHARS = 5


def _fold(text: str) -> str:
    """``text`` without accents: questions are often typed without them."""
    return _MARKS_RE.sub("", unicodedata.normalize("NFD", text)).replace("đ", "d")


@lru_cache(maxsize=20_000)
def _stem(word: str) -> str:
    """``word`` without its English ending, so "recruited" and "recruitment" are the same word."""
    word = word.replace("yz", "ys")
    if word.endswith("ies") and len(word) > 5:
        return word[:-3] + "y"
    for suffix in _SUFFIXES:
        if word.endswith(suffix) and len(word) - len(suffix) >= (3 if suffix == "s" else 4):
            stem = word[: -len(suffix)]
            return stem[:-1] if stem.endswith("e") and len(stem) > 4 else stem
    return word


def _words(text: str, folded: bool) -> list[str]:
    text = _fold(text.lower()) if folded else unicodedata.normalize("NFC", text.lower())
    return [_stem(word) for word in _WORD_RE.findall(text)]


@lru_cache(maxsize=2)
def _meanings(folded: bool) -> dict[str, list[str]]:
    """Each phrase of ``SAME_MEANING``, with the lines it is on."""
    lines_of: dict[str, list[str]] = {}
    for number, line in enumerate(SAME_MEANING.strip().splitlines()):
        for phrase in line.split("|"):
            words = _words(phrase, folded)
            if folded and len(words) == 1 and _fold(phrase) != phrase:
                continue
            lines_of.setdefault(" ".join(words), []).append(f"#{number}")
    return lines_of


@lru_cache(maxsize=2)
def _stopwords(folded: bool) -> frozenset[str]:
    return frozenset(_fold(word) for word in _STOPWORDS) if folded else _STOPWORDS


def _without_typos(words: list[str], known: set[str], folded: bool) -> list[str]:
    """Longer words that neither the paper nor ``SAME_MEANING`` knows, read as the closest one that they do."""
    skipped = _stopwords(folded)
    return [
        word
        if word in known or word in skipped or len(word) < _MIN_TYPO_CHARS
        else next(iter(process.extractOne(word, known, scorer=OSA.normalized_similarity, score_cutoff=0.8) or [word]))
        for word in words
    ]


def _terms(words: list[str], folded: bool) -> Counter[str]:
    """What a text says: its words and phrases, the meaning of each, and words that stand together.

    The longest phrase wins, so "hình" (figure) is not found inside "mô hình" (model). Pairs matter in
    Vietnamese, where most words are written as two.
    """
    meanings, stopwords = _meanings(folded), _stopwords(folded)
    terms: Counter[str] = Counter()
    before = ""
    i = 0
    while i < len(words):
        length, phrase, lines = 1, words[i], meanings.get(words[i], [])
        for n in range(min(_MAX_PHRASE_WORDS, len(words) - i), 1, -1):
            longer = " ".join(words[i : i + n])
            if longer in meanings:
                length, phrase, lines = n, longer, meanings[longer]
                break
        i += length
        if not lines and phrase in stopwords:
            before = ""
            continue
        terms[phrase] += 1
        terms.update(lines)
        if before:
            terms[f"{before} {phrase}"] += 1
        before = phrase
    return terms


# --- the paper -----------------------------------------------------------------------------------

_COMMENT_RE = re.compile(r"(?<!\\)%.*")
_HEADING_RE = re.compile(
    r"\\(chapter|section|subsection|subsubsection)\*?\s{0,5}(?:\[[^\]\n]{0,300}\]\s{0,5})?"
    r"\{((?:[^{}\n]|\{[^{}\n]{0,200}\}){0,300})\}"
)
_GAP_BEFORE_MARK_RE = re.compile(r" (?=[.,;:)])")
_LEVELS = ("chapter", "section", "subsection", "subsubsection")
_FLOAT_RE = re.compile(r"\\(begin|end)\{(?:table|figure|sidewaystable|wrapfigure|longtable|algorithm)\*?\}")
_CAPTION_RE = re.compile(r"\\caption\*?\s{0,5}(?:\[[^\]\n]{0,300}\]\s{0,5})?\{")
_COMMAND_RE = re.compile(r"\\[a-zA-Z@]{1,40}\*?")
_SENTENCE_END_RE = re.compile(r"(?<=[.!?;])\s{1,20}")
_NOT_TEXT_RE = re.compile(
    r"\s{0,40}\\(?:input|include|maketitle|tableofcontents|newpage|clearpage|appendix|bibliographystyle|bibliography"
    r"|printbibliography)\b"
)
_LABEL_RE = re.compile(r"\\label\{[^{}\n]{0,200}\}")
_BEGIN_DOCUMENT = r"\begin{document}"
_THE_END_RE = re.compile(r"\\end\{document\}|\\begin\{thebibliography\}")


def _body(text: str) -> str:
    """What stands between ``\\begin{document}`` and the end, each line where it was."""
    begin = text.find(_BEGIN_DOCUMENT)
    if begin >= 0:
        text = "\n" * text.count("\n", 0, begin) + text[begin + len(_BEGIN_DOCUMENT) :]
    end = _THE_END_RE.search(text)
    return text[: end.start()] if end else text


def _plain(heading: str) -> str:
    return " ".join(_COMMAND_RE.sub(" ", heading).replace("{", " ").replace("}", " ").split())


def outline(files: Mapping[str, str], *, max_chars: int) -> str:
    """The headings in reading order, also those with nothing under them yet; the lowest levels go first."""
    found = [
        (level, _plain(title))
        for text in files.values()
        for level, title in _HEADING_RE.findall(_COMMENT_RE.sub("", text))
    ]
    levels = [level for level in _LEVELS if any(level == used for used, _ in found)]
    line = "; ".join(title for _, title in found)
    while len(line) > max_chars and len(levels) > 1:
        levels.pop()
        line = "; ".join(title for level, title in found if level in levels)
    return line[:max_chars]


def _pieces(lines: list[tuple[int, str]]) -> Iterator[tuple[int, str]]:
    """One paragraph, cut where a sentence or a line ends when it is too long for one passage."""
    kept, size, first = "", 0, 0
    for number, line in lines:
        sentences = _SENTENCE_END_RE.split(line) if len(line) > MAX_PASSAGE_CHARS else [line]
        parts = [s[i : i + MAX_PASSAGE_CHARS] for s in sentences for i in range(0, len(s), MAX_PASSAGE_CHARS)]
        for i, part in enumerate(parts):
            if kept and size + len(part) > MAX_PASSAGE_CHARS:
                yield first, kept.strip()
                kept, size = "", 0
            first = first if kept else number
            kept += part + (" " if i + 1 < len(parts) else "\n")
            size += len(part) + 1
    if kept.strip():
        yield first, kept.strip()


class _Cutter:
    """Cuts one file, remembering the line and the headings each passage stands under."""

    def __init__(self, path: str) -> None:
        self.path = path
        self.passages: list[Passage] = []
        self._headings: dict[int, str] = {}
        self._lines: list[tuple[int, str]] = []

    def heading(self, level: int, title: str) -> None:
        self.flush()
        self._headings = {above: name for above, name in self._headings.items() if above < level}
        if title:
            self._headings[level] = title

    def add(self, number: int, line: str) -> None:
        if line.strip():
            self._lines.append((number, line.rstrip()))

    def flush(self) -> None:
        # A label after a heading is not where the text starts.
        lines = list(dropwhile(lambda line: not _LABEL_RE.sub("", line[1]).strip(), self._lines))
        self._lines = []
        section = " / ".join(self._headings.values())
        for number, text in _pieces(lines):
            before = self.passages[-1] if self.passages else None
            if before and before.section == section and len(before.text) < _SHORT_PASSAGE_CHARS:
                self.passages[-1] = Passage(self.path, before.line, section, f"{before.text}\n{text}")
            else:
                self.passages.append(Passage(self.path, number, section, text))


def _cut_file(path: str, text: str) -> list[Passage]:
    cutter = _Cutter(path)
    written = text.split("\n")
    open_floats = 0  # a blank line inside a table or figure does not end it
    for number, line in enumerate(_body(_COMMENT_RE.sub("", text)).split("\n"), start=1):
        if not line.strip():
            if not open_floats and not written[number - 1].strip():  # a line with only a comment is not blank
                cutter.flush()
            continue
        if _NOT_TEXT_RE.match(line):
            continue
        if r"\begin{abstract}" in line:
            cutter.heading(0, "Abstract")
            line = line.replace(r"\begin{abstract}", "")
        line, *after_abstract = line.split(r"\end{abstract}", 1)
        while heading := _HEADING_RE.search(line):
            cutter.add(number, line[: heading.start()])
            cutter.heading(_LEVELS.index(heading.group(1)), _plain(heading.group(2)))
            line = line[heading.end() :]
        floats = _FLOAT_RE.findall(line)
        if floats and not open_floats:
            cutter.flush()
        cutter.add(number, line)
        open_floats = max(0, open_floats + floats.count("begin") - floats.count("end"))
        if floats and not open_floats:
            cutter.flush()
        if after_abstract:
            cutter.heading(0, "")
            cutter.add(number, after_abstract[0])
    cutter.flush()
    return cutter.passages


def quote(passage: Passage) -> str:
    """How the passage starts, as plain text; for a table or a figure, its caption."""
    caption = _CAPTION_RE.search(passage.text)
    read = _read_braced(passage.text, caption.end() - 1) if caption else None
    text = plain_text(read[0] if read else passage.text, _QUOTE_CHARS + 40, keep_math=True)
    text = _GAP_BEFORE_MARK_RE.sub("", text)  # where a citation stood
    return textwrap.shorten(text, _QUOTE_CHARS, placeholder="…")


def cut_passages(files: Mapping[str, str]) -> list[Passage]:
    """Every paragraph, table and figure of the files, in the order given."""
    return [passage for path, text in files.items() for passage in _cut_file(path, text)]


# --- finding -------------------------------------------------------------------------------------


def find_passages(question: str, passages: list[Passage], *, max_chars: int, earlier: str = "") -> list[Passage]:
    """The passages that hold most of the question, as many as ``max_chars`` allows, in reading order.

    ``earlier`` is the question before a short follow-up ("and the other group?"): its words count half.
    """
    folded = _fold(question.lower()) == question.lower()
    # The heading counts twice: a paragraph under "Limitations" seldom repeats the word.
    written = [_words(f"{p.section}\n{p.section}\n{_COMMAND_RE.sub(' ', p.text)}", folded) for p in passages]
    known = {word for words in (*written, _meanings(folded)) for word in words}
    weights = {
        term: weight
        for text, weight in ((earlier, 0.5), (question, 1.0))
        for term in _terms(_without_typos(_words(text, folded)[:_MAX_QUESTION_WORDS], known, folded), folded)
    }
    if not weights or not passages:
        return []

    held = [_terms(words, folded) for words in written]
    sizes = [sum(terms.values()) for terms in held]
    average = sum(sizes) / len(sizes) or 1.0
    scores = [0.0] * len(passages)
    for term, weight in weights.items():
        holders = [i for i, terms in enumerate(held) if term in terms]
        rarity = weight * math.log(1 + (len(passages) - len(holders) + 0.5) / (len(holders) + 0.5))
        for i in holders:
            times, size = held[i][term], sizes[i] / average
            scores[i] += rarity * times * (_BM25_K1 + 1) / (times + _BM25_K1 * (1 - _BM25_B + _BM25_B * size))

    best = max(scores)
    ranked = sorted((i for i, score in enumerate(scores) if score > best * _KEEP_ABOVE), key=lambda i: (-scores[i], i))
    # With room left, the paragraphs next to the best ones: the answer often follows the words asked about.
    beside = [
        j for i in ranked for j in (i + 1, i - 1) if 0 <= j < len(passages) and passages[j].file == passages[i].file
    ]
    chosen: list[int] = []
    left = max_chars
    for i in dict.fromkeys(ranked + beside):
        if len(chosen) < MAX_PASSAGES and len(passages[i].text) <= left:
            chosen.append(i)
            left -= len(passages[i].text)
    return [passages[i] for i in sorted(chosen)]
