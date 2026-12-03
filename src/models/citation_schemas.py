"""Schemas for Citation Layer 4 — LLM relevance (does the cited source support the claim?)."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from src.config import LLMProvider

RELEVANCE_MAX_KEYS_PER_REQUEST = 15

RelevanceVerdict = Literal["supports", "partial", "unrelated", "insufficient_info"]
# Why a verdict was produced — lets the UI explain `insufficient_info` without inventing text.
RelevanceReason = Literal["judged", "not_cited", "no_abstract", "llm_error", "invalid_output"]


class CitationRelevanceRequest(BaseModel):
    session_id: str
    # Cite keys to check (typically the verified ones). Empty → every cite key in the manuscript.
    # Only the first RELEVANCE_MAX_KEYS_PER_REQUEST unique keys are judged; the rest are reported as skipped.
    keys: list[str] = Field(default_factory=list, max_length=500)
    bib_content: str = Field(default="", max_length=2_000_000)
    # Live editor source; falls back to the session's stored LaTeX when empty. Never persisted here.
    latex_content: str = Field(default="", max_length=500_000)
    locale: Literal["vi", "en"] | None = None
    llm_provider: LLMProvider | None = None

    @field_validator("keys", mode="before")
    @classmethod
    def _clean_keys(cls, value: object) -> object:
        if not isinstance(value, list):
            return value
        cleaned: list[str] = []
        for item in value:
            key = str(item or "").strip()[:200]
            if key and key not in cleaned:
                cleaned.append(key)
        return cleaned


class RelevanceLLMOutput(BaseModel):
    """Strict shape the LLM must return; anything else is treated as `insufficient_info`."""

    model_config = ConfigDict(extra="ignore")

    verdict: RelevanceVerdict
    rationale: str = Field(min_length=1)
    confidence: float = Field(ge=0.0, le=1.0)

    @field_validator("rationale")
    @classmethod
    def _trim_rationale(cls, value: str) -> str:
        text = " ".join(value.split())
        if not text:
            raise ValueError("rationale must not be blank")
        return text[:400]


class CitationRelevanceItem(BaseModel):
    key: str
    verdict: RelevanceVerdict
    reason: RelevanceReason
    rationale: str = ""
    confidence: float = Field(default=0.0, ge=0.0, le=1.0)
    claim_snippets: list[str] = Field(default_factory=list)
    source_title: str = ""
    source: Literal["openalex", "semantic_scholar", ""] = ""


class CitationRelevanceResponse(BaseModel):
    results: list[CitationRelevanceItem]
    summary: str
    skipped_keys: list[str] = Field(default_factory=list)
    max_keys: int = RELEVANCE_MAX_KEYS_PER_REQUEST


# --- Reference-list formatting (deterministic, no LLM) ------------------------------------------

ReferenceStyle = Literal["ieee", "apa", "vancouver"]


class CitationFormatRequest(BaseModel):
    style: ReferenceStyle = "ieee"
    # Manuscript source (every .tex concatenated is fine): only used for the order of first citation.
    latex_content: str = Field(default="", max_length=2_000_000)
    bib_content: str = Field(default="", max_length=2_000_000)
    include_uncited: bool = False
    # APA / Vancouver: put titles in sentence case (braced words in the .bib stay as written).
    sentence_case: bool = False


class FormattedReferencePart(BaseModel):
    text: str
    italic: bool = False


class FormattedReferenceItem(BaseModel):
    key: str
    entry_type: str
    label: str
    text: str
    latex: str
    parts: list[FormattedReferencePart] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    cited: bool = True


class CitationFormatResponse(BaseModel):
    style: ReferenceStyle
    bibtex_style: str
    references: list[FormattedReferenceItem] = Field(default_factory=list)
    thebibliography: str = ""
    # Cited in the manuscript but absent from the bibliography.
    missing_keys: list[str] = Field(default_factory=list)


# --- Add a reference from a DOI / arXiv ID ------------------------------------------------------

LookupFailure = Literal["invalid_identifier", "not_found", "unavailable"]


class CitationLookupRequest(BaseModel):
    identifier: str = Field(..., min_length=1, max_length=400)
    # The project's bibliography: used for a key that does not collide and to report duplicates.
    bib_content: str = Field(default="", max_length=2_000_000)


class CitationLookupResponse(BaseModel):
    found: bool
    reason: LookupFailure | None = None
    identifier_type: Literal["doi", "arxiv"] | None = None
    identifier: str = ""
    source: Literal["crossref", "datacite", "arxiv"] | None = None
    key: str = ""
    bibtex: str = ""
    entry_type: str = ""
    title: str = ""
    authors: list[str] = Field(default_factory=list)  # "Given Family", for display
    year: str = ""
    container: str = ""  # journal / proceedings / publisher, for display
    # Cite key of an entry already in the bibliography with the same DOI / arXiv ID.
    duplicate_key: str = ""
    # OpenAlex (Retraction Watch) says the work was retracted; None when that could not be checked.
    is_retracted: bool | None = None
