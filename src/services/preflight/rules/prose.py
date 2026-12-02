"""Prose checks for Submission Preflight (``writing.*``): slips a copy-editor would mark.

- ``writing.repeated_word``: the same word twice in a row ("the the", often across a line
  break). One finding per place, at most ``MAX_PER_RULE``.
- ``writing.straight_quotes``: ``"`` in running text. pdflatex prints it as a closing quote on
  both sides; LaTeX wants ````text''``. Silent when ``"`` is a babel shorthand (German, Dutch, …)
  or csquotes turns it into real quotes.
- ``writing.missing_tie``: "Figure \\ref{…}" with a plain space, so the number can be left alone
  at the start of the next line. ``Figure~\\ref{…}`` keeps them together.
- ``writing.long_sentence``: a sentence of more than ``LONG_SENTENCE_WORDS`` words. One finding
  per sentence, at most ``MAX_PER_RULE``.
- ``writing.contraction``: "don't", "it's", … which most journals' style guides rule out.

All are ``info`` or ``warning``: heuristics over the source. The English-only checks (repeated
words, long sentences, contractions) stay silent for a paper set in Vietnamese, where repeated
syllables are words of their own and a "word" is a syllable.

Text is read through the same masking as the acronym rules (comments, verbatim, math, the
preamble, command names and the arguments of referencing commands blanked to spaces, so offsets
and line numbers stay exact). Every pattern is bounded (CodeQL py/polynomial-redos).
"""

from __future__ import annotations

import re

from src.services.preflight.catalogue import Finding
from src.services.preflight.rules.acronyms import _blank, _prose_only
from src.services.preflight.source import PreflightSource

LONG_SENTENCE_WORDS = 50
MAX_PER_RULE = 10

_VIETNAMESE_RE = re.compile(
    r"\\usepackage(?:\[[^\]\n]{0,200}\])?\{(?:vietnam|vntex)\}"
    r"|\\usepackage\[[^\]\n]{0,200}\bvietnamese\b[^\]\n]{0,200}\]\{babel\}"
    r"|\\documentclass\[[^\]\n]{0,200}\bvietnamese\b"
    r"|\\set(?:main|default)language\{vietnamese\}"
)
_BABEL_RE = re.compile(r"\\usepackage\[([^\]\n]{0,300})\]\{babel\}")
_BABEL_LANGS_WITHOUT_QUOTE_SHORTHAND = frozenset(
    "english american british usenglish ukenglish australian canadian newzealand "
    "vietnamese vietnam french francais main".split()
)
_OUTER_QUOTE_RE = re.compile(r"\\MakeOuterQuote\{\"\}")

# Tables are not sentences: their cells are blanked before sentences are counted.
_TABULAR_RE = re.compile(r"\\begin\{(tabular\*?|tabularx|tabulary|longtable|array)\}[\s\S]{0,50000}?\\end\{\1\}")
# Places a sentence ends even without a full stop: list items, paragraphs, headings, floats.
_BREAK_RE = re.compile(
    r"\\(?:item|par|(?:sub){0,2}section|paragraph|chapter|caption|begin|end|maketitle)(?![A-Za-z])|\\\\|\n[ \t]{0,40}\n"
)
_SENTENCE_END_RE = re.compile(r"[.!?](?=[\s\"')\]}]|$)")
_WORD_RE = re.compile(r"[^\W_][^\W_'’\-]{0,60}(?:['’\-][^\W_]{1,40}){0,4}")

_REPEATED_RE = re.compile(r"(?<![^\W_])([A-Za-z]{1,30})\s{1,40}(\1)(?![^\W_])", re.IGNORECASE)
# "that that" and "had had" can be correct English.
_REPEAT_OK = frozenset({"that", "had"})

_REF_NAME = (
    r"Fig\.|Figs\.|Figures?|Tables?|Tab\.|Sections?|Sec\.|Secs\.|Eqs?\.|Equations?|Algorithms?|"
    r"Appendix|Appendices|Chapters?|Lemmas?|Theorems?|Definitions?|Corollary|Propositions?|Steps?|Lines?"
)
_MISSING_TIE_RE = re.compile(
    r"(?<![A-Za-z])(" + _REF_NAME + r")(?:[ \t]{1,10}(?:\n[ \t]{0,40})?|\n[ \t]{0,40})\\(?:ref|eqref)\{", re.IGNORECASE
)

_CONTRACTION_RE = re.compile(
    r"(?<![A-Za-z])(?:"
    r"(?:do|does|did|is|are|was|were|has|have|had|wo|would|should|could|ca|must|need)n['’]t"
    r"|(?:it|that|there|here|what|let|we|they|you|i|he|she)['’](?:s|re|ve|ll|d|m)"
    r")(?![A-Za-z])",
    re.IGNORECASE,
)


def _is_vietnamese(src: PreflightSource) -> bool:
    return any(_VIETNAMESE_RE.search(masked) for _path, masked in src.iter_masked())


def _quote_is_shorthand(src: PreflightSource) -> bool:
    for _path, masked in src.iter_masked():
        if _OUTER_QUOTE_RE.search(masked):
            return True
        for match in _BABEL_RE.finditer(masked):
            langs = {part.strip().lower().split("=")[-1] for part in match.group(1).split(",") if part.strip()}
            if langs - _BABEL_LANGS_WITHOUT_QUOTE_SHORTHAND:
                return True
    return False


def _first_words(text: str, n: int = 8) -> str:
    words = " ".join(text.split()).split(" ")
    return " ".join(words[:n]) + (" …" if len(words) > n else "")


def _long_sentences(src: PreflightSource, path: str, masked: str) -> list[Finding]:
    text = _blank(_TABULAR_RE, masked)
    breaks = [m.start() for m in _BREAK_RE.finditer(text)]
    prose = list(_prose_only(text, is_main=path == src.main_file))
    for offset in breaks:
        prose[offset] = "."
    flat = "".join(prose)
    findings: list[Finding] = []
    start = 0
    for end_match in [*_SENTENCE_END_RE.finditer(flat), None]:
        end = end_match.end() if end_match else len(flat)
        sentence = flat[start:end]
        words = _WORD_RE.findall(sentence)
        if len(words) > LONG_SENTENCE_WORDS:
            first = next(m.start() for m in _WORD_RE.finditer(sentence))
            findings.append(
                Finding(
                    rule="writing.long_sentence",
                    file=path,
                    line=src.locate(path, start + first),
                    count=len(words),
                    excerpt=_first_words(sentence),
                )
            )
        start = end
    return findings


def check_prose(src: PreflightSource) -> list[Finding]:
    english = not _is_vietnamese(src)
    quotes_checked = not _quote_is_shorthand(src)
    repeated: list[Finding] = []
    long: list[Finding] = []
    quotes: list[tuple[str, int]] = []
    ties: list[tuple[str, int, str]] = []
    contractions: list[tuple[str, int, str]] = []

    for path, masked in src.iter_masked():
        prose = _prose_only(masked, is_main=path == src.main_file)
        if english:
            for match in _REPEATED_RE.finditer(prose):
                word = match.group(1)
                gap = masked[match.end(1) : match.start(2)]
                if word.lower() in _REPEAT_OK or gap.strip():
                    continue  # something (a citation, a command) sat between the two words
                repeated.append(
                    Finding(
                        rule="writing.repeated_word",
                        file=path,
                        line=src.locate(path, match.start(2)),
                        symbol=f"{word} {match.group(2)}",
                    )
                )
            long.extend(_long_sentences(src, path, masked))
            contractions.extend((path, m.start(), m.group(0)) for m in _CONTRACTION_RE.finditer(prose))
        if quotes_checked:
            quotes.extend((path, i) for i, ch in enumerate(prose) if ch == '"')
        body = masked
        if path == src.main_file:
            begin = masked.find("\\begin{document}")
            body = " " * begin + masked[begin:] if begin != -1 else masked
        ties.extend((path, m.start(), m.group(1)) for m in _MISSING_TIE_RE.finditer(body))

    findings = repeated[:MAX_PER_RULE] + long[:MAX_PER_RULE]
    if quotes:
        path, offset = quotes[0]
        findings.append(
            Finding(rule="writing.straight_quotes", file=path, line=src.locate(path, offset), count=len(quotes))
        )
    if ties:
        path, offset, name = ties[0]
        findings.append(
            Finding(
                rule="writing.missing_tie",
                file=path,
                line=src.locate(path, offset),
                symbol=f"{name} \\ref",
                count=len(ties),
            )
        )
    if contractions:
        path, offset, word = contractions[0]
        findings.append(
            Finding(
                rule="writing.contraction",
                file=path,
                line=src.locate(path, offset),
                symbol=word,
                count=len(contractions),
            )
        )
    return findings
