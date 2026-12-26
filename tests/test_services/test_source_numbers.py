"""Which numbers of an answer reach the reader: those that name a source, and any in code or LaTeX."""

from __future__ import annotations

import time

import pytest

from src.services.source_numbers import AnswerFilter, without_source_numbers


def _filtered(text: str, sources: int, size: int) -> tuple[str, AnswerFilter]:
    out = AnswerFilter(sources)
    shown = "".join(out.feed(text[i : i + size]) for i in range(0, len(text), size))
    return shown + out.flush(), out


@pytest.mark.parametrize("size", [1, 3, 7, 1000])
def test_only_real_source_numbers_reach_the_reader(size):
    text = "RAG helps [1][3]. Not always [9]. Both hold [2, 7]; see [1-3]. In 2020 [2020] and [0, 1] stay."
    shown, out = _filtered(text, 3, size)
    assert shown == "RAG helps [1][3]. Not always. Both hold [2]; see [1][2][3]. In 2020 [2020] and [0, 1] stay."
    assert out.cited == {1, 2, 3}


@pytest.mark.parametrize("size", [1, 5, 1000])
def test_follow_ups_are_split_off_and_never_shown(size):
    text = (
        "Answer [1].\n\n<followups>\n- How is it measured? [1]\n2. Does it scale?\n\n"
        "* how is it measured?\n- Third one?\n- Fourth one?\n</followups>"
    )
    shown, out = _filtered(text, 1, size)
    assert shown.strip() == "Answer [1]."
    assert out.follow_ups == ["How is it measured?", "Does it scale?", "Third one?"]


def test_unfinished_markers_are_released_at_the_end():
    shown, out = _filtered("a < b and [open", 2, 1)
    assert shown == "a < b and [open"
    assert out.follow_ups == [] and out.cited == set()


def test_answer_filter_stays_fast_on_hostile_input():
    started = time.perf_counter()
    hostile = ("[", "[1,", " ", "<", "[1 - ", "`", "`[", "\\", "\\a", "\\" + "a" * 60, "}", "}[", "}[1")
    for text in (part * (60_000 // len(part)) + "[" for part in hostile):
        _filtered(text, 8, 2000)
    assert time.perf_counter() - started < 2.0


@pytest.mark.parametrize("size", [1, 2, 5, 1000])
def test_numbers_in_code_and_latex_are_not_citations(size):
    code = "```python\nx[1] = y[7]  # ``\n```"
    text = (
        "Write \\newcommand{\\f}[2]{#1} or $\\sqrt[3]{x}$ [1]. Here `a[2]` stays [9].\n"
        f"{code}\nA lone ` ends with its line [8]\nand \\LaTeX [9] goes on [3]."
    )
    shown, out = _filtered(text, 3, size)
    assert shown == text.replace(" [9]", "")
    assert out.cited == {1, 3}


def test_an_earlier_answer_keeps_the_numbers_in_its_code():
    answer = "Take two arguments [1][2]:\n```latex\n\\newcommand{\\f}[2]{#1}\n```\nSee [3]."
    assert without_source_numbers(answer) == answer.replace(" [1][2]", "").replace(" [3]", "")
