"""PDF document-information leak check for double-blind submissions (``anon.pdf_metadata_identity``).

``hyperref`` with ``pdfusetitle`` (or an explicit ``pdfauthor=``) copies the author list into the
PDF's Author field, and editors/reviewers see it in any viewer's "Document properties" even when
the page itself is blinded. The editor reads the last compiled PDF's metadata with pdf.js and sends
it along; this module only inspects what it was given, so a request without metadata reports
nothing here. Runs only under ``profile.double_blind`` (the runner gates it with the rest of the
``anon`` group).
"""

from __future__ import annotations

import re

from src.models.preflight_schemas import PreflightPdfMetadata
from src.services.preflight.catalogue import Finding
from src.services.preflight.rules.anonymity import EMAIL_RE as _EMAIL_RE

_ORCID_RE = re.compile(r"\b\d{4}-\d{4}-\d{4}-\d{3}[\dX]\b")
# Placeholder authors that do not identify anyone.
_ANONYMOUS_AUTHOR_RE = re.compile(
    r"(?:anonymous(?: authors?)?|anon\.?|blinded|author\(s\)|ẩn danh|an danh)", re.IGNORECASE
)


def check_pdf_metadata(metadata: PreflightPdfMetadata | None) -> list[Finding]:
    if metadata is None:
        return []
    findings: list[Finding] = []
    author = metadata.author.strip()
    # Whitespace is normalised first so the placeholder pattern needs no \s quantifiers at all.
    if author and not _ANONYMOUS_AUTHOR_RE.fullmatch(" ".join(author.split())):
        findings.append(Finding(rule="anon.pdf_metadata_identity", symbol="author", excerpt=author[:200]))
    for field in ("title", "subject", "keywords"):
        value = getattr(metadata, field).strip()
        if _EMAIL_RE.search(value) or _ORCID_RE.search(value):
            findings.append(Finding(rule="anon.pdf_metadata_identity", symbol=field, excerpt=value[:200]))
    return findings
