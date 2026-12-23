"""Add a reference from a DOI or an arXiv ID: registry metadata → one BibTeX entry.

Every field comes from the registry's own record (CrossRef, then DataCite, for a DOI; the arXiv
API for an arXiv ID); nothing is guessed or completed by a model. A field the registry does not
return is simply absent from the entry. Requests only ever go to those three fixed hosts, with the
identifier validated and percent-encoded first, so user input can never choose the host (no SSRF).

The entry is returned for the editor to propose as an edit to the project's ``.bib``; this module
never writes anything.
"""

from __future__ import annotations

import re
import unicodedata
import xml.etree.ElementTree as ET
from dataclasses import dataclass, field
from typing import Any
from urllib.parse import quote

import httpx

from src.services.citations.openalex import http_client

LOOKUP_TIMEOUT_SEC = 10.0
_USER_AGENT = "Edico/1.0 (reference lookup)"

_DOI_RE = re.compile(r"^10\.\d{4,9}(?:\.\d+)*/[^\s]{1,300}$")
_DOI_PREFIX_RE = re.compile(r"^(?:https?://(?:dx\.)?doi\.org/|doi:\s{0,5})", re.IGNORECASE)
# New-style (2007+) arXiv IDs, optional version; old-style "hep-th/9901001".
_ARXIV_NEW_RE = re.compile(r"^(\d{4}\.\d{4,5})(v\d{1,3})?$")
_ARXIV_OLD_RE = re.compile(r"^([a-z][a-z.-]{1,20}/\d{7})(v\d{1,3})?$", re.IGNORECASE)
_ARXIV_PREFIX_RE = re.compile(r"^(?:https?://(?:www\.)?arxiv\.org/(?:abs|pdf)/|arxiv:\s{0,5})", re.IGNORECASE)

_ATOM = "{http://www.w3.org/2005/Atom}"
_ARXIV_NS = "{http://arxiv.org/schemas/atom}"

# CrossRef work type → BibTeX entry type.
_CROSSREF_TYPES = {
    "journal-article": "article",
    "proceedings-article": "inproceedings",
    "book": "book",
    "monograph": "book",
    "edited-book": "book",
    "book-chapter": "incollection",
    "book-section": "incollection",
    "dissertation": "phdthesis",
    "report": "techreport",
    "posted-content": "misc",
    "dataset": "misc",
}
# DataCite resourceTypeGeneral → BibTeX entry type.
_DATACITE_TYPES = {
    "JournalArticle": "article",
    "ConferencePaper": "inproceedings",
    "Book": "book",
    "BookChapter": "incollection",
    "Dissertation": "phdthesis",
    "Report": "techreport",
    "Preprint": "misc",
}
_MONTHS = ("jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec")
# Words skipped when picking the title word of a cite key.
# Registries prefix the title of a retracted / withdrawn work ("RETRACTED: Hydroxychloroquine…");
# the cite key should name the work, not the notice.
_NOTICE_PREFIX_RE = re.compile(r"^\s{0,5}(?:retracted|retraction|withdrawn|expression of concern)\s{0,3}:\s{0,5}", re.I)
_STOPWORDS = frozenset("a an the on of for in to and with from by at as is are via towards toward".split())
_BIBTEX_SPECIALS = {"&": r"\&", "%": r"\%", "#": r"\#", "$": r"\$", "_": r"\_"}


@dataclass
class LookupResult:
    found: bool
    identifier_type: str = ""  # "doi" | "arxiv" | ""
    identifier: str = ""
    source: str = ""  # "crossref" | "datacite" | "arxiv"
    entry_type: str = ""
    fields: dict[str, str] = field(default_factory=dict)
    authors: list[tuple[str, str]] = field(default_factory=list)  # (family, given)
    reason: str = ""  # "invalid_identifier" | "not_found" | "unavailable" when not found


def _no_answer(resp: httpx.Response | None) -> bool:
    """The registry did not say whether it has the record: unreachable, failing or refusing for now."""
    return resp is None or resp.status_code == 429 or resp.status_code >= 500


def parse_identifier(text: str) -> tuple[str, str] | None:
    """``("doi", "10.…")`` or ``("arxiv", "2101.00001")`` from a DOI, arXiv ID or their URLs."""
    value = (text or "").strip().strip("{}<>").strip()
    if not value or len(value) > 400:
        return None
    doi = _DOI_PREFIX_RE.sub("", value).rstrip(".,;")
    if _DOI_RE.match(doi):
        return "doi", doi
    arxiv = _ARXIV_PREFIX_RE.sub("", value)
    arxiv = arxiv.removesuffix(".pdf").rstrip("/")
    for pattern in (_ARXIV_NEW_RE, _ARXIV_OLD_RE):
        match = pattern.match(arxiv)
        if match:
            return "arxiv", match.group(1)  # version dropped: cite the work, not one revision
    return None


# --- registry records → fields -------------------------------------------------------------------


def _crossref_fields(message: dict[str, Any], doi: str) -> tuple[str, dict[str, str], list[tuple[str, str]]]:
    entry_type = _CROSSREF_TYPES.get(str(message.get("type") or ""), "misc")
    fields: dict[str, str] = {}
    titles = message.get("title") or []
    if titles:
        subtitle = (message.get("subtitle") or [""])[0]
        fields["title"] = f"{titles[0]}: {subtitle}" if subtitle else str(titles[0])
    container = (message.get("container-title") or [""])[0]
    if container:
        key = {"article": "journal", "inproceedings": "booktitle", "incollection": "booktitle"}.get(entry_type)
        if key:
            fields[key] = str(container)
    for source_key, bib_key in (("volume", "volume"), ("issue", "number"), ("publisher", "publisher")):
        if message.get(source_key):
            fields[bib_key] = str(message[source_key])
    if message.get("page"):
        fields["pages"] = re.sub(r"\s*[-–—]\s*", "--", str(message["page"]))
    parts = (message.get("published-print") or message.get("published-online") or message.get("issued") or {}).get(
        "date-parts"
    ) or [[]]
    date = parts[0] if parts else []
    if date and date[0]:
        fields["year"] = str(date[0])
        if len(date) > 1 and date[1] and 1 <= int(date[1]) <= 12:
            fields["month"] = _MONTHS[int(date[1]) - 1]
    fields["doi"] = str(message.get("DOI") or doi)
    authors = [
        (str(a.get("family") or a.get("name") or "").strip(), str(a.get("given") or "").strip())
        for a in message.get("author") or []
        if a.get("family") or a.get("name")
    ]
    return entry_type, fields, authors


def _datacite_fields(attributes: dict[str, Any], doi: str) -> tuple[str, dict[str, str], list[tuple[str, str]]]:
    general = str((attributes.get("types") or {}).get("resourceTypeGeneral") or "")
    entry_type = _DATACITE_TYPES.get(general, "misc")
    fields: dict[str, str] = {}
    title = next((t.get("title") for t in attributes.get("titles") or [] if isinstance(t, dict) and t.get("title")), "")
    if title:
        fields["title"] = str(title)
    if attributes.get("publisher"):
        publisher = attributes["publisher"]
        fields["publisher"] = str(publisher.get("name") if isinstance(publisher, dict) else publisher)
    if attributes.get("publicationYear"):
        fields["year"] = str(attributes["publicationYear"])
    if entry_type == "misc" and general:
        fields["howpublished"] = general
    fields["doi"] = str(attributes.get("doi") or doi)
    authors: list[tuple[str, str]] = []
    for creator in attributes.get("creators") or []:
        family = str(creator.get("familyName") or "").strip()
        given = str(creator.get("givenName") or "").strip()
        if not family:
            family, given = str(creator.get("name") or "").strip(), ""
        if family:
            authors.append((family, given))
    return entry_type, fields, authors


def _arxiv_fields(xml_text: str, arxiv_id: str) -> tuple[str, dict[str, str], list[tuple[str, str]]] | None:
    # The arXiv API is a fixed, trusted host; ElementTree does not resolve external entities.
    root = ET.fromstring(xml_text)  # noqa: S314
    entry = root.find(f"{_ATOM}entry")
    if entry is None:
        return None
    entry_id = (entry.findtext(f"{_ATOM}id") or "").strip()
    if arxiv_id not in entry_id:
        return None
    title = " ".join((entry.findtext(f"{_ATOM}title") or "").split())
    if not title or title.lower() == "error":
        return None
    fields: dict[str, str] = {"title": title, "eprint": arxiv_id, "archiveprefix": "arXiv"}
    published = (entry.findtext(f"{_ATOM}published") or "").strip()
    if published[:4].isdigit():
        fields["year"] = published[:4]
    primary = entry.find(f"{_ARXIV_NS}primary_category")
    if primary is not None and primary.get("term"):
        fields["primaryclass"] = primary.get("term", "")
    doi = (entry.findtext(f"{_ARXIV_NS}doi") or "").strip()
    if doi:
        fields["doi"] = doi
    journal_ref = " ".join((entry.findtext(f"{_ARXIV_NS}journal_ref") or "").split())
    if journal_ref:
        fields["note"] = journal_ref
    fields["url"] = f"https://arxiv.org/abs/{arxiv_id}"
    authors: list[tuple[str, str]] = []
    for author in entry.findall(f"{_ATOM}author"):
        name = " ".join((author.findtext(f"{_ATOM}name") or "").split())
        if not name:
            continue
        given, _, family = name.rpartition(" ")
        authors.append((family or name, given))
    return "misc", fields, authors


# --- network -------------------------------------------------------------------------------------


async def _get(http: httpx.AsyncClient, url: str, **params: str) -> httpx.Response | None:
    try:
        resp = await http.get(url, params=params or None, headers={"User-Agent": _USER_AGENT})
    except httpx.HTTPError:
        return None
    return resp


async def lookup_reference(text: str, *, mailto: str = "", client: httpx.AsyncClient | None = None) -> LookupResult:
    parsed = parse_identifier(text)
    if parsed is None:
        return LookupResult(found=False, reason="invalid_identifier")
    kind, ident = parsed
    unavailable = False
    async with http_client(client, LOOKUP_TIMEOUT_SEC) as http:
        if kind == "doi":
            encoded = quote(ident, safe="/")
            params = {"mailto": mailto} if mailto else {}
            resp = await _get(http, f"https://api.crossref.org/works/{encoded}", **params)
            if resp is not None and resp.status_code == 200:
                message = (resp.json() or {}).get("message") or {}
                entry_type, fields, authors = _crossref_fields(message, ident)
                return LookupResult(True, kind, ident, "crossref", entry_type, fields, authors)
            unavailable = _no_answer(resp)
            resp = await _get(http, f"https://api.datacite.org/dois/{encoded}")
            if resp is not None and resp.status_code == 200:
                attributes = ((resp.json() or {}).get("data") or {}).get("attributes") or {}
                entry_type, fields, authors = _datacite_fields(attributes, ident)
                return LookupResult(True, kind, ident, "datacite", entry_type, fields, authors)
            # A DOI is in one of the two, so a missing answer from either leaves it open.
            unavailable = unavailable or _no_answer(resp)
        else:
            resp = await _get(http, "https://export.arxiv.org/api/query", id_list=ident)
            if resp is not None and resp.status_code == 200:
                try:
                    parsed_entry = _arxiv_fields(resp.text, ident)
                except ET.ParseError:
                    parsed_entry = None
                if parsed_entry:
                    entry_type, fields, authors = parsed_entry
                    return LookupResult(True, kind, ident, "arxiv", entry_type, fields, authors)
            unavailable = _no_answer(resp)
    return LookupResult(False, kind, ident, reason="unavailable" if unavailable else "not_found")


# --- BibTeX --------------------------------------------------------------------------------------


def _ascii_fold(text: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFKD", text) if not unicodedata.combining(c))


def make_cite_key(result: LookupResult, existing_keys: set[str]) -> str:
    """``he2016deep``-style key: first author's family name, year, first content word of the title."""
    family = result.authors[0][0] if result.authors else ""
    surname = re.sub(r"[^a-z]", "", _ascii_fold(family.split()[-1] if family else "").lower()) or "anon"
    year = re.sub(r"\D", "", result.fields.get("year", ""))[:4]
    title = _NOTICE_PREFIX_RE.sub("", _ascii_fold(result.fields.get("title", "")))
    words = re.findall(r"[a-z]+", title.lower())
    word = next((w for w in words if w not in _STOPWORDS), "")
    base = f"{surname}{year}{word}"[:60] or "ref"
    taken = {k.lower() for k in existing_keys}
    if base.lower() not in taken:
        return base
    for suffix in "abcdefghijklmnopqrstuvwxyz":
        if f"{base}{suffix}".lower() not in taken:
            return f"{base}{suffix}"
    n = 2
    while f"{base}{n}".lower() in taken:
        n += 1
    return f"{base}{n}"


def _escape_value(value: str, *, verbatim: bool = False) -> str:
    """Registry text → a BibTeX field body: balanced braces, LaTeX specials escaped."""
    text = " ".join(value.split())
    if verbatim:  # doi / url / eprint are read verbatim by most styles
        return text.replace("{", "").replace("}", "")
    text = re.sub(r"<[^>]{0,40}>", "", text)  # JATS tags CrossRef leaves in titles (<i>, <sub>, …)
    text = "".join(_BIBTEX_SPECIALS.get(ch, ch) for ch in text)
    depth = 0
    out: list[str] = []
    for ch in text:
        if ch == "{":
            depth += 1
        elif ch == "}":
            if depth == 0:
                continue
            depth -= 1
        out.append(ch)
    return "".join(out) + "}" * depth


_FIELD_ORDER = (
    "author",
    "title",
    "journal",
    "booktitle",
    "volume",
    "number",
    "pages",
    "year",
    "month",
    "publisher",
    "howpublished",
    "note",
    "doi",
    "eprint",
    "archiveprefix",
    "primaryclass",
    "url",
)
_VERBATIM_FIELDS = frozenset({"doi", "url", "eprint"})
_FIELD_NAMES = {"archiveprefix": "archivePrefix", "primaryclass": "primaryClass"}


def to_bibtex(result: LookupResult, key: str) -> str:
    fields = dict(result.fields)
    if result.authors:
        fields["author"] = " and ".join(
            f"{_escape_value(family)}, {_escape_value(given)}" if given else f"{{{_escape_value(family)}}}"
            for family, given in result.authors
        )
    lines = [f"@{result.entry_type or 'misc'}{{{key},"]
    for name in _FIELD_ORDER:
        value = fields.get(name, "")
        if not value:
            continue
        if name == "author":
            body = value
        elif name == "month":
            lines.append(f"  month = {value},")
            continue
        else:
            body = _escape_value(value, verbatim=name in _VERBATIM_FIELDS)
        lines.append(f"  {_FIELD_NAMES.get(name, name)} = {{{body}}},")
    lines.append("}")
    return "\n".join(lines)


def find_duplicate(result: LookupResult, records: list[dict]) -> str:
    """Key of an entry already in the bibliography with the same DOI or arXiv ID, else ""."""
    doi = result.fields.get("doi", "").lower()
    eprint = result.fields.get("eprint", "").lower()
    for record in records:
        fields = record.get("fields", {})
        other_doi = _DOI_PREFIX_RE.sub("", fields.get("doi", "")).strip().lower()
        if doi and other_doi == doi:
            return record["key"]
        other_eprint = re.sub(r"v\d{1,3}$", "", fields.get("eprint", "").strip().lower())
        if eprint and other_eprint == eprint:
            return record["key"]
    return ""
