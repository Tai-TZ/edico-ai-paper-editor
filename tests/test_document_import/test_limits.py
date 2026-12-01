"""Hostile documents are refused before they cost memory."""

from __future__ import annotations

import io
import zipfile

import pytest

from src.services.document_import import docx_adapter
from src.services.document_import.models import DocumentImportError
from src.services.document_import.validation import MAX_DOCX_XML_BYTES, validate_document


def _docx(xml_size: int) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("[Content_Types].xml", "<Types/>")
        archive.writestr("word/document.xml", b"<w/>" + b" " * xml_size)
    return buf.getvalue()


def test_docx_with_too_much_xml_is_refused():
    # Compresses to a few KB, inflates past the XML cap that lxml would have to load.
    with pytest.raises(DocumentImportError) as err:
        validate_document("paper.docx", _docx(MAX_DOCX_XML_BYTES + 1))
    assert err.value.status_code == 413


def test_huge_canvas_images_are_dropped(monkeypatch):
    from PIL import Image

    monkeypatch.setattr(docx_adapter, "MAX_IMAGE_PIXELS", 10_000)
    out = io.BytesIO()
    Image.new("1", (200, 100)).save(out, format="BMP")  # 20,000 pixels: over the (lowered) cap
    assert docx_adapter._normalize_image("image/bmp", ".bmp", out.getvalue()) is None
    small = io.BytesIO()
    Image.new("1", (50, 50)).save(small, format="BMP")
    assert docx_adapter._normalize_image("image/bmp", ".bmp", small.getvalue())[0] == "png"
