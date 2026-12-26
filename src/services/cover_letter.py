"""The letter to the editor that goes with a submission, as a Word file.

The client writes the letter from a fixed template and what the author typed, so nothing here (and no
LLM) puts words in it: this module only lays out the text it is given.
"""

from __future__ import annotations

import io
import re

from docx import Document
from docx.shared import Cm, Pt

MAX_LETTER_CHARS = 20_000

# Characters a Word file (XML) cannot hold; python-docx raises on them.
_CONTROLS = (code for code in range(0x20) if chr(code) not in "\t\n\r")
_NOT_XML = dict.fromkeys([*_CONTROLS, *range(0xD800, 0xE000), 0xFFFE, 0xFFFF])
_BLANK_LINES_RE = re.compile(r"\n[ \t]{0,20}\n\s{0,200}")


def letter_docx(text: str) -> bytes:
    """``text`` on A4 pages: a blank line starts a paragraph, a single line break stays one."""
    clean = text.replace("\r\n", "\n").replace("\r", "\n").translate(_NOT_XML).strip()
    doc = Document()
    section = doc.sections[0]
    section.page_width, section.page_height = Cm(21), Cm(29.7)
    section.left_margin = section.right_margin = Cm(2.5)
    section.top_margin = section.bottom_margin = Cm(2.5)
    normal = doc.styles["Normal"]
    normal.font.name = "Times New Roman"
    normal.font.size = Pt(11)
    normal.paragraph_format.space_after = Pt(8)
    for paragraph in _BLANK_LINES_RE.split(clean):
        doc.add_paragraph(paragraph)  # python-docx writes "\n" as a line break
    out = io.BytesIO()
    doc.save(out)
    return out.getvalue()
