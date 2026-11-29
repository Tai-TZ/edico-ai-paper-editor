"""Acronym consistency rules for Submission Preflight (``writing.*``).

Copy-editors and reviewers ask for every acronym to be spelled out at first use, once. Three
findings, all ``info`` (a keyword heuristic is never allowed above that):

- ``writing.acronym_undefined``: an acronym used at least twice and never introduced.
- ``writing.acronym_used_before_definition``: used before the place it is spelled out.
- ``writing.acronym_redefined``: spelled out more than once in the body.

An acronym is a standalone run of 2-7 capital letters, optionally with a plural "s" ("CNNs").
It counts as *defined* where it appears as ``Long Form (ABC)`` or ``ABC (long form)``. The
abstract is its own unit (journals require acronyms to be spelled out again in the body), so a
definition there satisfies "undefined" but is neither a redefinition nor an ordering anchor, and
uses inside it are never "before definition".

Deliberately ignored, all by blanking them to spaces so offsets (and line numbers) stay exact:
the preamble, math, the arguments of referencing/structural commands (``\\cite``, ``\\ref``,
``\\label``, ``\\url``, ``\\includegraphics``, ``\\begin``…), and command names themselves. Roman
numerals, all-caps shouting ("RESULTS AND DISCUSSION") and a short list of acronyms no venue asks
to spell out (PDF, DNA, GPU, …) are skipped. A paper that uses the ``acronym`` / ``glossaries``
packages manages acronyms itself, so the whole group stays silent for it.

Every pattern below is bounded so matching stays linear on any input (CodeQL py/polynomial-redos).
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field

from src.services.preflight.catalogue import Finding
from src.services.preflight.source import _INPUT_RE, PreflightSource, _with_tex_extension

_ACRONYM_PACKAGE_RE = re.compile(
    r"\\(?:newacronym|acrodef|acro|DeclareAcronym|newabbreviation)\b|\\usepackage(?:\[[^\]\n]{0,200}\])?\{[^}\n]{0,200}\b(?:acronym|acro|glossaries)\b"
)
_BEGIN_DOCUMENT = "\\begin{document}"
_ABSTRACT_BEGIN = "\\begin{abstract}"
_ABSTRACT_END = "\\end{abstract}"

_ESCAPED_DOLLAR_RE = re.compile(r"\\\$")
_DISPLAY_DOLLARS_RE = re.compile(r"\$\$[^$]{0,5000}\$\$")
_INLINE_MATH_RE = re.compile(r"\$[^$]{0,2000}\$")
_BRACKET_MATH_RE = re.compile(r"\\\[[\s\S]{0,5000}?\\\]|\\\([\s\S]{0,2000}?\\\)")
_MATH_ENV_RE = re.compile(
    r"\\begin\{(equation|align|alignat|gather|multline|flalign|eqnarray|math|displaymath)(\*?)\}"
    r"[\s\S]{0,20000}?\\end\{\1\2\}"
)
_ARGUMENT_COMMANDS_RE = re.compile(
    r"\\(?:(?=[A-Za-z]{0,24}[Cc]ite)[A-Za-z]{1,30}|nocite|ref|eqref|autoref|[cC]ref|pageref|label|url|href|"
    r"includegraphics|input|include|begin|end|bibliography|bibliographystyle|usepackage|documentclass|"
    r"newcommand|renewcommand|providecommand|hypersetup|graphicspath)\*?"
    r"(?:\s{0,3}\[[^\]\n]{0,300}\])?(?:\s{0,3}\{[^}\n]{0,500}\})?"
)
_COMMAND_NAME_RE = re.compile(r"\\(?:[A-Za-z]{1,40}|.)")

_TOKEN_RE = re.compile(r"(?<![A-Za-z0-9\-])([A-Z]{2,7})(s?)(?![A-Za-z0-9\-])")
_ROMAN_RE = re.compile(r"^M{0,3}(?:CM|CD|D?C{0,3})(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3})$")
_LONG_FORM_BEFORE_RE = re.compile(r"\(\s{0,3}$")  # "... (" right before the token
_PAREN_CLOSE_AFTER_RE = re.compile(r"^\s{0,3}\)")  # ")" right after the token
_LONG_FORM_AFTER_RE = re.compile(r"^\s{0,3}\(\s{0,3}[A-Za-z][a-z]")  # "ABC (long form"
_ALLCAPS_WORD_RE = re.compile(r"[A-Z]{2,}")

# Acronyms no venue asks authors to spell out.
_WELL_KNOWN = frozenset(
    """
    AI API CPU GPU RAM USB PDF URL HTTP HTTPS HTML XML JSON CSV SQL ID IDS OK PC TV IT IQ
    DNA RNA HIV AIDS MRI CT COVID SARS WHO UN EU UK USA US NASA IEEE ACM ISO SI GPS LED
    LCD AM PM AD BC CEO NA FAQ
    """.split()
)


# A position in reading order: the offsets of the \input chain that leads to a file, then the
# offset inside it. ("main offset 20 → \input{intro}", offset 10 in intro) is (20, 10), which sorts
# before main offset 50, i.e. (50,). Uses inside the abstract get ``None`` and never order.
_Key = tuple[int, ...]


@dataclass
class _Usage:
    uses: list[tuple[_Key | None, int, str]] = field(default_factory=list)  # (reading key, offset, path)
    definitions: list[tuple[_Key, int, str]] = field(default_factory=list)  # outside the abstract
    defined_in_abstract: bool = False


def _reading_prefixes(src: PreflightSource) -> dict[str, _Key]:
    """Reading-order prefix of every file: the ``\\input`` offsets that lead to it from the main file."""
    prefixes: dict[str, _Key] = {src.main_file: ()}
    for path, masked in src.iter_masked():  # include-resolution order: a parent precedes its children
        parent = prefixes.get(path)
        if parent is None:
            continue
        for match in _INPUT_RE.finditer(masked):
            prefixes.setdefault(_with_tex_extension(match.group(1).strip()), (*parent, match.start()))
    return prefixes


def _blank(pattern: re.Pattern[str], text: str) -> str:
    return pattern.sub(lambda m: re.sub(r"[^\n]", " ", m.group(0)), text)


def _prose_only(masked: str, *, is_main: bool) -> str:
    """``masked`` with everything but running prose replaced by spaces (same length)."""
    text = masked
    if is_main:
        start = text.find(_BEGIN_DOCUMENT)
        if start != -1:
            cut = start + len(_BEGIN_DOCUMENT)
            text = re.sub(r"[^\n]", " ", text[:cut]) + text[cut:]
    for pattern in (
        _ESCAPED_DOLLAR_RE,
        _DISPLAY_DOLLARS_RE,
        _INLINE_MATH_RE,
        _BRACKET_MATH_RE,
        _MATH_ENV_RE,
        _ARGUMENT_COMMANDS_RE,
        _COMMAND_NAME_RE,
    ):
        text = _blank(pattern, text)
    return text


def _abstract_spans(masked: str) -> list[tuple[int, int]]:
    spans: list[tuple[int, int]] = []
    start = masked.find(_ABSTRACT_BEGIN)
    while start != -1:
        end = masked.find(_ABSTRACT_END, start)
        if end == -1:
            break
        spans.append((start, end))
        start = masked.find(_ABSTRACT_BEGIN, end)
    return spans


def _is_shouting(prose: str, start: int, end: int) -> bool:
    """True inside all-caps text ("RESULTS AND DISCUSSION"): the neighbouring word is all caps too."""
    before = prose[max(0, start - 40) : start].split()
    after = prose[end : end + 40].split()
    neighbours = [before[-1] if before else "", after[0] if after else ""]
    return any(_ALLCAPS_WORD_RE.fullmatch(word.strip(".,;:()")) for word in neighbours if word)


def _is_definition(prose: str, start: int, end: int) -> bool:
    if _LONG_FORM_BEFORE_RE.search(prose[max(0, start - 5) : start]) and _PAREN_CLOSE_AFTER_RE.match(
        prose[end : end + 5]
    ):
        return True  # Long Form (ABC)
    return bool(_LONG_FORM_AFTER_RE.match(prose[end : end + 12]))  # ABC (long form)


def check_acronyms(src: PreflightSource) -> list[Finding]:
    if any(_ACRONYM_PACKAGE_RE.search(masked) for _path, masked in src.iter_masked()):
        return []

    usage: dict[str, _Usage] = {}
    prefixes = _reading_prefixes(src)
    for file_index, (path, masked) in enumerate(src.iter_masked()):
        prefix = prefixes.get(path, (10**9, file_index))
        prose = _prose_only(masked, is_main=path == src.main_file)
        abstracts = _abstract_spans(masked)
        for match in _TOKEN_RE.finditer(prose):
            token = match.group(1)
            if token in _WELL_KNOWN or _ROMAN_RE.match(token) or _is_shouting(prose, match.start(), match.end()):
                continue
            entry = usage.setdefault(token, _Usage())
            in_abstract = any(a <= match.start() < b for a, b in abstracts)
            position = ((*prefix, match.start()), match.start(), path)
            if _is_definition(prose, match.start(), match.end()):
                if in_abstract:
                    entry.defined_in_abstract = True
                else:
                    entry.definitions.append(position)
            elif not in_abstract:
                entry.uses.append(position)
            else:
                entry.uses.append((None, match.start(), path))  # abstract use: counts, never "before"

    findings: list[Finding] = []
    for token, entry in sorted(usage.items(), key=lambda item: _first_position(item[1])):
        body_uses = sorted((u for u in entry.uses if u[0] is not None), key=lambda u: u[0])
        if not entry.definitions and not entry.defined_in_abstract:
            if len(entry.uses) >= 2:
                first = body_uses[0] if body_uses else entry.uses[0]
                findings.append(
                    Finding(
                        rule="writing.acronym_undefined",
                        file=first[2],
                        line=src.locate(first[2], first[1]),
                        symbol=token,
                        count=len(entry.uses),
                    )
                )
            continue
        if entry.definitions:
            definition = min(entry.definitions, key=lambda d: d[0])
            early = [u for u in body_uses if u[0] < definition[0]]
            if early:
                findings.append(
                    Finding(
                        rule="writing.acronym_used_before_definition",
                        file=early[0][2],
                        line=src.locate(early[0][2], early[0][1]),
                        symbol=token,
                        count=len(early),
                    )
                )
        if len(entry.definitions) > 1:
            second = sorted(entry.definitions, key=lambda d: d[0])[1]
            findings.append(
                Finding(
                    rule="writing.acronym_redefined",
                    file=second[2],
                    line=src.locate(second[2], second[1]),
                    symbol=token,
                    count=len(entry.definitions),
                )
            )
    return findings


def _first_position(entry: _Usage) -> _Key:
    positions = [p[0] for p in [*entry.uses, *entry.definitions] if p[0] is not None]
    return min(positions) if positions else (10**9,)
