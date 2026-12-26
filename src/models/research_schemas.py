"""Schemas for Tools → Research (OpenAlex only, no LLM) and the Related Work draft of ``/research``."""

from __future__ import annotations

import re
from datetime import date
from typing import Literal

from pydantic import BaseModel, Field, field_validator

from src.config import LLMProvider
from src.services.model_allowlist import ClientModel

_WORK_ID_RE = re.compile(r"W\d{1,15}")

OverlapLevel = Literal["high", "moderate", "low"]
ReferenceStatus = Literal["found", "not_found", "no_identifier", "not_checked"]


class _YearFilter(BaseModel):
    from_year: int | None = Field(default=None, ge=1900, le=2100)


class ResearchRelatedRequest(_YearFilter):
    # Manuscript source (main file first, then inputs); only title / abstract / keywords are used.
    latex_content: str = Field(default="", max_length=500_000)
    bib_content: str = Field(default="", max_length=2_000_000)
    # Optional search text replacing the one built from the title and keywords.
    query: str = Field(default="", max_length=300)
    limit: int = Field(default=25, ge=5, le=50)


class ResearchLandscapeRequest(_YearFilter):
    terms: list[str] = Field(min_length=2, max_length=8)

    @field_validator("terms", mode="before")
    @classmethod
    def _clean(cls, value: object) -> object:
        if not isinstance(value, list):
            return value
        return [" ".join(str(item or "").split())[:120] for item in value if str(item or "").strip()]


class ResearchReferencesRequest(BaseModel):
    bib_content: str = Field(default="", max_length=2_000_000)


class ResearchWork(BaseModel):
    id: str
    title: str
    year: int | None = None
    authors: list[str] = []
    author_count: int = 0
    venue: str = ""
    venue_id: str = ""
    venue_type: str = ""  # journal | conference | repository | book series | …
    venue_is_oa: bool = False
    venue_in_doaj: bool = False
    doi: str = ""
    arxiv_id: str = ""
    type: str = ""
    cited_by_count: int = 0
    is_retracted: bool = False
    oa_url: str = ""
    url: str
    topics: list[str] = []
    abstract_snippet: str = ""


class RelatedWork(ResearchWork):
    similarity: float
    overlap: OverlapLevel
    shared_terms: list[str] = []
    has_abstract: bool = False
    in_bib_key: str = ""
    same_title: bool = False


class VenueCount(BaseModel):
    name: str
    count: int
    is_oa: bool = False
    in_doaj: bool = False


class YearCount(BaseModel):
    year: int
    count: int


class ResearchManuscript(BaseModel):
    title: str = ""
    has_abstract: bool = False
    keywords: list[str] = []


class ResearchRelatedResponse(BaseModel):
    manuscript: ResearchManuscript
    query: str
    total: int
    works: list[RelatedWork]
    venues: list[VenueCount]
    years: list[YearCount]
    key_terms: list[str]


class TopicTerm(BaseModel):
    term: str
    total: int
    trend: float | None = None  # last 3 complete years vs the 3 before; None with too little data
    series: list[YearCount]


class PairExample(BaseModel):
    id: str
    title: str
    year: int | None = None
    url: str
    doi: str = ""


class TopicPair(BaseModel):
    a: str
    b: str
    count: int
    share: float  # count / works of the smaller topic
    level: Literal["rare", "emerging", "common"]  # rare: < 1 % → under-explored combination
    examples: list[PairExample] = []


class ResearchLandscapeResponse(BaseModel):
    terms: list[TopicTerm]
    pairs: list[TopicPair]
    current_year: int


class PublishedVersion(BaseModel):
    doi: str = ""  # empty when the venue (e.g. a conference) has no DOI
    venue: str = ""
    year: int | None = None


class ReferenceHealthEntry(BaseModel):
    key: str
    title: str = ""
    year: int | None = None
    status: ReferenceStatus
    is_retracted: bool = False
    cited_by_count: int | None = None
    openalex_id: str = ""
    oa_url: str = ""
    published_version: PublishedVersion | None = None
    matched_by: Literal["doi", "title", ""] = ""
    doi_suggestion: str = ""  # DOI found by title for an entry without one


class ReferenceAge(BaseModel):
    with_year: int
    median_year: int | None = None
    newest: int | None = None
    oldest: int | None = None
    recent_share: float = 0.0  # last 5 years
    old_share: float = 0.0  # older than 15 years


class SuggestedWork(ResearchWork):
    shared_by: int  # how many of your references cite it / it cites


class ResearchReferencesResponse(BaseModel):
    total: int
    checked: int
    found: int
    retracted: int
    published_versions: int
    age: ReferenceAge
    entries: list[ReferenceHealthEntry]
    foundational: list[SuggestedWork]
    building_on: list[SuggestedWork]


class ReferenceGateRequest(BaseModel):
    latex_content: str = Field(default="", max_length=500_000)
    bib_content: str = Field(default="", max_length=2_000_000)


GateStatus = Literal["ok", "retracted", "missing_entry", "not_found", "id_mismatch", "title_differs", "unverified"]


class ReferenceGateItem(BaseModel):
    key: str
    title: str = ""
    status: GateStatus
    severity: Literal["blocker", "warning", "ok"]
    doi: str = ""
    found_title: str = ""  # the registry record's title (for a mismatch: the paper the DOI really is)
    sources: list[str] = []


class ReferenceGateResponse(BaseModel):
    cited: int
    truncated: bool = False
    ok: int
    blockers: int
    warnings: int
    retraction_checked: bool  # False when OpenAlex could not be reached: retractions unknown
    items: list[ReferenceGateItem]


class CiteSuggestionsRequest(_YearFilter):
    # The selected claim and its paragraph, as LaTeX source; existing \cite commands are ignored.
    sentence: str = Field(min_length=1, max_length=2000)
    context: str = Field(default="", max_length=6000)
    bib_content: str = Field(default="", max_length=2_000_000)
    limit: int = Field(default=10, ge=1, le=25)


class CiteSuggestion(ResearchWork):
    similarity: float
    shared_terms: list[str] = []
    has_abstract: bool = False
    in_bib_key: str = ""


class CiteSuggestionsResponse(BaseModel):
    query: str
    terms: list[str]
    total: int
    works: list[CiteSuggestion]


class JournalFinderRequest(_YearFilter):
    latex_content: str = Field(default="", max_length=500_000)
    bib_content: str = Field(default="", max_length=2_000_000)
    query: str = Field(default="", max_length=300)
    limit: int = Field(default=12, ge=3, le=25)


class VenueExample(BaseModel):
    id: str
    title: str
    year: int | None = None
    url: str
    similarity: float


class VenueSuggestion(BaseModel):
    id: str
    name: str
    type: str = ""
    publisher: str = ""
    issn: str = ""
    homepage: str = ""
    is_oa: bool = False
    in_doaj: bool = False
    is_core: bool = False
    apc_usd: int | None = None
    h_index: int | None = None
    mean_citedness_2yr: float | None = None
    works_count: int | None = None
    fit: float  # summed overlap of its similar works, relative to the best venue (1.0)
    matched: int  # how many of the closest works it published
    cited_in_bib: int  # entries of your .bib published there
    examples: list[VenueExample] = []


class JournalFinderResponse(BaseModel):
    query: str
    from_year: int
    pool: int
    venues: list[VenueSuggestion]


class ResearchWatchRequest(BaseModel):
    latex_content: str = Field(default="", max_length=500_000)
    bib_content: str = Field(default="", max_length=2_000_000)
    query: str = Field(default="", max_length=300)
    since: date
    seen_ids: list[str] = Field(default_factory=list, max_length=500)

    @field_validator("seen_ids", mode="before")
    @classmethod
    def _ids(cls, value: object) -> object:
        if not isinstance(value, list):
            return value
        return [str(v) for v in value if isinstance(v, str) and _WORK_ID_RE.fullmatch(v)]


class ResearchWatchResponse(BaseModel):
    query: str
    since: str
    total: int
    works: list[RelatedWork]


class DraftSource(BaseModel):
    """A paper the report cites: its number there and its OpenAlex id. Its text is loaded again here."""

    n: int = Field(ge=1, le=99)
    id: str = Field(pattern=r"^W\d{1,15}$")


class ResearchDraftRequest(BaseModel):
    session_id: str = Field(min_length=1, max_length=100)
    topic: str = Field(min_length=1, max_length=1000)
    report: str = Field(default="", max_length=30_000)
    sources: list[DraftSource] = Field(min_length=1, max_length=15)
    latex_content: str = Field(default="", max_length=500_000)
    bib_content: str = Field(default="", max_length=2_000_000)
    cite_command: Literal["cite", "citep", "parencite", "autocite", "footcite"] = "cite"
    integrity_strictness: Literal["relaxed", "standard", "strict"] = "standard"
    llm_provider: LLMProvider | None = None
    llm_model: ClientModel = None
    locale: Literal["vi", "en"] | None = None  # of the interface, for error messages


class IntegrityFlag(BaseModel):
    code: str
    message: str
    severity: str


class ResearchDraftResponse(BaseModel):
    text: str  # LaTeX paragraphs, without a heading
    bib_entries: str  # new entries only, "" when the .bib already has every cited paper
    new_keys: list[str]
    papers: int  # cited in the text
    skipped: list[str]  # titles left out: no usable registry record
    flags: list[IntegrityFlag]
    revision_id: str = ""
