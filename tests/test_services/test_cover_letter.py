from __future__ import annotations

import io
import time

import pytest
from docx import Document
from pydantic import ValidationError

from src.models.cover_letter_schemas import CoverLetterDocxRequest
from src.services.cover_letter import MAX_LETTER_CHARS, letter_docx


def _paragraphs(text: str) -> list[str]:
    return [p.text for p in Document(io.BytesIO(letter_docx(text))).paragraphs]


def test_blank_lines_start_paragraphs_and_line_breaks_stay():
    letter = "26 December 2026\n\nDr. Ada Lovelace\nJournal of Tests\n\n \n\nDear Dr. Lovelace,\n"
    assert _paragraphs(letter) == ["26 December 2026", "Dr. Ada Lovelace\nJournal of Tests", "Dear Dr. Lovelace,"]


def test_vietnamese_and_symbols_are_kept():
    assert _paragraphs("Kính gửi Ban biên tập, α ≤ 5 & <x>") == ["Kính gửi Ban biên tập, α ≤ 5 & <x>"]


def test_line_ends_of_windows_and_characters_word_cannot_hold():
    assert _paragraphs("a\r\n\r\nb\x00\x0b\ud800c\ufffe") == ["a", "bc"]
    controls = "".join(chr(code) for code in range(0x20) if chr(code) not in "\n\r")
    assert _paragraphs(f"x{controls}y") == ["x\ty"]


def test_the_page_is_a4():
    section = Document(io.BytesIO(letter_docx("a"))).sections[0]
    assert (round(section.page_width.cm, 1), round(section.page_height.cm, 1)) == (21.0, 29.7)


@pytest.mark.parametrize("text", ["", " \n\t ", "x" * (MAX_LETTER_CHARS + 1)])
def test_an_empty_or_endless_letter_is_refused(text):
    with pytest.raises(ValidationError):
        CoverLetterDocxRequest(text=text)


@pytest.mark.parametrize("unit", ["\n", "\n ", "\n\n\t", " "])
def test_hostile_blank_lines_take_linear_time(unit):
    text = "a" + unit * (MAX_LETTER_CHARS // len(unit) - 2) + "b"
    start = time.perf_counter()
    letter_docx(text)
    assert time.perf_counter() - start < 2.0
