"""The source numbers of an answer, like [2]: only those that name a source reach the reader."""

from __future__ import annotations

import re
from collections.abc import Callable

MAX_FOLLOW_UPS = 3
_FOLLOW_UPS_TAG = "<followups>"
# A bracket right after a LaTeX command or argument belongs to it: \sqrt[3]{x}, \newcommand{\f}[2]{}.
_CITE_RE = re.compile(
    r"(?P<latex>(?:\\[a-zA-Z@]{1,40}\*?|\\\\|\})(?=\[))?"
    r"(?P<space>\s{0,3})\[(?P<numbers>\d{1,3}(?:\s{0,2}[,;–-]\s{0,2}\d{1,3}){0,11})\]"
)
_CITE_PART_RE = re.compile(r"(\d{1,3})(?:\s{0,2}[–-]\s{0,2}(\d{1,3}))?")
_BEFORE_CITE_RE = re.compile(r"(?:\\[a-zA-Z@]{0,40}\*?|\\\\|\}|\s{1,3})\Z")
_MAX_MARKER_CHARS = 80  # longer than any citation group _CITE_RE accepts
_CODE_MARK_RE = re.compile(r"(`+|\n)")
_LIST_MARK_RE = re.compile(r"^\s{0,8}(?:[-*•]|\d{1,2}[.)])\s{0,8}")


class _Prose:
    """Rewrites the source numbers of a text that arrives in pieces, but never inside code or LaTeX."""

    def __init__(self, rewrite: Callable[[re.Match[str]], str]) -> None:
        self._rewrite = rewrite
        self._code = ""  # the backticks that opened the code we are in

    def __call__(self, text: str) -> str:
        parts = _CODE_MARK_RE.split(text)
        for i, part in enumerate(parts):
            if part == "\n":
                if len(self._code) < 3:  # inline code ends with its line
                    self._code = ""
            elif part.startswith("`"):
                if not self._code:
                    self._code = part
                elif part == self._code:
                    self._code = ""
            elif not self._code:
                parts[i] = _CITE_RE.sub(lambda m: m[0] if m["latex"] else self._rewrite(m), part)
        return "".join(parts)


class AnswerFilter:
    """Lets the answer through while it streams, minus unknown source numbers and the follow-ups block.

    Text that could still turn out to be a citation or the block's opening tag is held back until
    enough of it has arrived to tell. An answer that was given no sources keeps every number.
    """

    def __init__(self, source_count: int) -> None:
        self.cited: set[int] = set()
        self._count = source_count
        self._prose = _Prose(self._check)
        self._held = ""
        self._follow_ups: list[str] | None = None

    def feed(self, delta: str) -> str:
        if self._follow_ups is not None:
            self._follow_ups.append(delta)
            return ""
        text = self._held + delta
        tag = text.lower().find(_FOLLOW_UPS_TAG)
        if tag >= 0:
            self._held = ""
            self._follow_ups = [text[tag + len(_FOLLOW_UPS_TAG) :]]
            return self._checked(text[:tag])
        cut = self._safe_length(text)
        self._held = text[cut:]
        return self._checked(text[:cut])

    def flush(self) -> str:
        held, self._held = self._held, ""
        return self._checked(held)

    @staticmethod
    def _safe_length(text: str) -> int:
        cut = len(text.rstrip("`"))
        tail_from = max(0, cut - _MAX_MARKER_CHARS)
        bracket = text.rfind("[", tail_from)
        if bracket >= 0 and "]" not in text[bracket:]:
            cut = bracket
        angle = text.rfind("<", tail_from)
        if angle >= 0 and _FOLLOW_UPS_TAG.startswith(text[angle:].lower()):
            cut = min(cut, angle)
        # What stands before a bracket tells whether it is a citation, and a space goes with a dropped one.
        before = _BEFORE_CITE_RE.search(text[max(0, cut - _MAX_MARKER_CHARS) : cut])
        return cut - len(before[0]) if before else cut

    def _checked(self, text: str) -> str:
        return self._prose(text) if self._count else text

    def _check(self, match: re.Match[str]) -> str:
        numbers: list[int] = []
        for part in _CITE_PART_RE.finditer(match["numbers"]):
            first, last = int(part.group(1)), int(part.group(2) or part.group(1))
            if first == 0:
                return match.group(0)  # an interval such as [0, 1], not a citation
            numbers.extend(range(first, min(last, self._count) + 1))
        known = [n for n in dict.fromkeys(numbers) if n <= self._count]
        self.cited.update(known)
        return match["space"] + "".join(f"[{n}]" for n in known) if known else ""

    @property
    def follow_ups(self) -> list[str]:
        block = "".join(self._follow_ups or [])[:2000].split("</", 1)[0]
        found: dict[str, str] = {}
        for line in block.splitlines():
            question = " ".join(without_source_numbers(_LIST_MARK_RE.sub("", line)).split())
            if 3 < len(question) <= 200:
                found.setdefault(question.casefold(), question)
        return list(found.values())[:MAX_FOLLOW_UPS]


def without_source_numbers(text: str) -> str:
    """An earlier answer for the model to read again: its numbers named the sources of that turn."""
    return _Prose(lambda _: "")(text)
