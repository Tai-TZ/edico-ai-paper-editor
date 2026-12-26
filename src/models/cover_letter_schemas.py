from __future__ import annotations

from pydantic import BaseModel, Field, field_validator

from src.services.cover_letter import MAX_LETTER_CHARS


class CoverLetterFactsRequest(BaseModel):
    # Manuscript source (main file first, then inputs); only the title and the abstract are read.
    latex_content: str = Field(default="", max_length=500_000)


class CoverLetterFacts(BaseModel):
    """Plain text; empty when the paper does not have it yet."""

    title: str
    abstract: str


class CoverLetterDocxRequest(BaseModel):
    text: str = Field(max_length=MAX_LETTER_CHARS)

    @field_validator("text")
    @classmethod
    def _not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("The letter is empty.")
        return value
