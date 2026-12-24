"""The source numbers of an answer, like [2]: only those that name a source reach the reader."""

from __future__ import annotations

import re

MAX_FOLLOW_UPS = 3
_FOLLOW_UPS_TAG = "<followups>"
_CITE_RE = re.compile(r"\s{0,3}\[(\d{1,3}(?:\s{0,2}[,;–-]\s{0,2}\d{1,3}){0,11})\]")
_CITE_PART_RE = re.compile(r"(\d{1,3})(?:\s{0,2}[–-]\s{0,2}(\d{1,3}))?")
_MAX_MARKER_CHARS = 80  # longer than any citation group _CITE_RE accepts
_LIST_MARK_RE = re.compile(r"^\s{0,8}(?:[-*•]|\d{1,2}[.)])\s{0,8}")


class AnswerFilter:
    """Lets the answer through while it streams, minus unknown source numbers and the follow-ups block.

    Text that could still turn out to be a citation or the block's opening tag is held back until
    enough of it has arrived to tell. An answer that was given no sources keeps every number.
    """

    def __init__(self, source_count: int) -> None:
        self.cited: set[int] = set()
        self._count = source_count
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
        cut = len(text)
        tail_from = max(0, cut - _MAX_MARKER_CHARS)
        bracket = text.rfind("[", tail_from)
        if bracket >= 0 and "]" not in text[bracket:]:
            cut = bracket
        angle = text.rfind("<", tail_from)
        if angle >= 0 and _FOLLOW_UPS_TAG.startswith(text[angle:].lower()):
            cut = min(cut, angle)
        # The space before a citation goes with it if the citation is dropped.
        for _ in range(3):
            if cut > 0 and text[cut - 1].isspace():
                cut -= 1
        return cut

    def _checked(self, text: str) -> str:
        return _CITE_RE.sub(self._check, text) if self._count else text

    def _check(self, match: re.Match[str]) -> str:
        numbers: list[int] = []
        for part in _CITE_PART_RE.finditer(match.group(1)):
            first, last = int(part.group(1)), int(part.group(2) or part.group(1))
            if first == 0:
                return match.group(0)  # an interval such as [0, 1], not a citation
            numbers.extend(range(first, min(last, self._count) + 1))
        known = [n for n in dict.fromkeys(numbers) if n <= self._count]
        self.cited.update(known)
        if not known:
            return ""
        lead = match.group(0)[: match.group(0).index("[")]
        return lead + "".join(f"[{n}]" for n in known)

    @property
    def follow_ups(self) -> list[str]:
        block = "".join(self._follow_ups or [])[:2000].split("</", 1)[0]
        found: dict[str, str] = {}
        for line in block.splitlines():
            question = " ".join(_CITE_RE.sub("", _LIST_MARK_RE.sub("", line)).split())
            if 3 < len(question) <= 200:
                found.setdefault(question.casefold(), question)
        return list(found.values())[:MAX_FOLLOW_UPS]


def without_source_numbers(text: str) -> str:
    """An earlier answer for the model to read again: its numbers named the sources of that turn."""
    return _CITE_RE.sub("", text)
