from __future__ import annotations

import re
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from src.config import LLMProvider, normalize_llm_provider
from src.services.model_allowlist import ClientModel

ChatTask = Literal["style", "structure", "logic", "citation", "chat", "edit", "template", "ask", "research"]
LogicAuditMode = Literal["quick", "deep", "gate"]
LogicAuditScope = Literal["selected", "full"]


class ChatHistoryTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(..., min_length=1, max_length=8000)


class AskOptions(BaseModel):
    """Where ``/ask`` and ``/research`` look: OpenAlex, or only the works in the project's .bib."""

    scope: Literal["all", "library"] = "all"
    from_year: int | None = Field(default=None, ge=1900, le=2100)
    bib_content: str = Field(default="", max_length=2_000_000)


class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=10000)
    session_id: str | None = None
    latex_content: str = Field(default="", max_length=500000)
    selection: str = Field(default="", max_length=20000)
    task: ChatTask | None = None
    llm_provider: LLMProvider | None = None
    llm_model: ClientModel = None
    integrity_strictness: Literal["relaxed", "standard", "strict"] | None = None
    logic_audit_mode: LogicAuditMode | None = None
    logic_audit_scope: LogicAuditScope | None = None
    logic_audit_sections: list[str] | None = None
    conversation_history: list[ChatHistoryTurn] = Field(default_factory=list, max_length=10)
    active_file: str | None = Field(default=None, max_length=500)
    main_file: str | None = Field(default=None, max_length=500)
    active_file_content: str = Field(default="", max_length=500000)
    latex_content_hash: str | None = Field(default=None, max_length=32)
    active_file_content_hash: str | None = Field(default=None, max_length=32)
    selection_start: int | None = Field(default=None, ge=0)
    selection_end: int | None = Field(default=None, ge=0)
    locale: Literal["vi", "en"] | None = None
    ask_options: AskOptions | None = None

    @field_validator("conversation_history", mode="before")
    @classmethod
    def _trim_conversation_history(cls, value: object) -> object:
        if not value:
            return []
        if not isinstance(value, list):
            return value
        return value[-10:]

    @field_validator("logic_audit_mode", mode="before")
    @classmethod
    def _normalize_logic_audit_mode(cls, value: object) -> object | None:
        if value == "" or value is None:
            return None
        if isinstance(value, str):
            normalized = value.strip().lower()
            if normalized in {"quick", "deep", "gate"}:
                return normalized
        return value

    @field_validator("logic_audit_scope", mode="before")
    @classmethod
    def _normalize_logic_audit_scope(cls, value: object) -> object | None:
        if value == "" or value is None:
            return None
        if isinstance(value, str):
            normalized = value.strip().lower()
            if normalized in {"selected", "full"}:
                return normalized
        return value

    @field_validator("logic_audit_sections", mode="before")
    @classmethod
    def _normalize_logic_audit_sections(cls, value: object) -> object | None:
        if value is None:
            return None
        if isinstance(value, list):
            cleaned = [str(item).strip() for item in value if str(item).strip()]
            return cleaned or None
        return value

    @field_validator("llm_provider", mode="before")
    @classmethod
    def _normalize_llm_provider(cls, value: object) -> object | None:
        if value == "":
            return None
        if isinstance(value, str):
            return normalize_llm_provider(value)
        return value

    @field_validator("llm_model", "session_id", "active_file", "main_file", mode="before")
    @classmethod
    def _empty_optional_to_none(cls, value: object) -> object | None:
        if value == "":
            return None
        return value

    @field_validator("message", mode="before")
    @classmethod
    def _strip_message(cls, value: object) -> object:
        if isinstance(value, str):
            return value.strip()
        return value


class IntegrityFlagSchema(BaseModel):
    code: str
    message: str
    severity: str


class ProposedEditSchema(BaseModel):
    id: str = ""
    file: str = "main.tex"
    section: str = ""
    apply_mode: Literal["selection", "document"] | None = None
    original_text: str = ""
    replacement_text: str = ""
    description: str = ""
    selection_start: int | None = None
    selection_end: int | None = None


class ChatResponse(BaseModel):
    response: str
    analysis: str = ""
    task: str = "chat"
    suggestion: str = ""
    original_text: str = ""
    diff: str = ""
    apply_mode: Literal["selection", "document"] | None = None
    revision_id: str = ""
    integrity_flags: list[IntegrityFlagSchema] = Field(default_factory=list)
    edits: list[ProposedEditSchema] = Field(default_factory=list)
    citation_results: list[dict] = Field(default_factory=list)
    structure_suggestions: list[dict] = Field(default_factory=list)
    logic_audit_report: dict = Field(default_factory=dict)


class SessionCreate(BaseModel):
    id: str | None = None
    name: str = Field(default="Untitled", max_length=512)
    latex_content: str = Field(default="", max_length=500_000)
    metadata: dict = Field(default_factory=dict)


class SessionUpdate(BaseModel):
    name: str | None = Field(default=None, max_length=512)
    latex_content: str | None = Field(default=None, max_length=500_000)
    metadata: dict | None = None


class SessionResponse(BaseModel):
    id: str
    name: str
    latex_content: str
    metadata: dict
    created_at: datetime
    updated_at: datetime


class StyleEditRequest(BaseModel):
    session_id: str
    text: str = Field(..., min_length=1, max_length=20000)
    section: str = ""
    llm_provider: LLMProvider | None = None
    llm_model: ClientModel = None


class StyleEditResponse(BaseModel):
    original_text: str
    suggestion: str
    diff: str
    integrity_flags: list[IntegrityFlagSchema] = Field(default_factory=list)
    revision_id: str = ""


class RevisionAction(BaseModel):
    action: Literal["accepted", "rejected", "modified"]


class RevisionRecordResponse(BaseModel):
    id: str
    section: str = ""
    original: str
    suggestion: str
    action: str
    created_at: datetime


class RevisionsListResponse(BaseModel):
    revisions: list[RevisionRecordResponse] = Field(default_factory=list)


class CitationVerifyRequest(BaseModel):
    session_id: str
    bib_content: str = Field(default="", max_length=2_000_000)


class CitationVerifyResponse(BaseModel):
    results: list[dict]
    summary: str


class ModelOption(BaseModel):
    id: str
    label: str


class ProviderInfo(BaseModel):
    id: str
    name: str
    default_model: str
    models: list[ModelOption]


class ProvidersResponse(BaseModel):
    default_provider: str
    providers: list[ProviderInfo]


class CompileAssetFile(BaseModel):
    name: str = Field(..., min_length=1, max_length=512)
    content_base64: str | None = Field(default=None, max_length=50_000_000)
    content_hash: str | None = Field(
        default=None,
        min_length=64,
        max_length=64,
        description="sha256 hex digest; omit content_base64 when workspace already has this file.",
    )

    @model_validator(mode="after")
    def content_or_hash(self) -> CompileAssetFile:
        has_content = bool(self.content_base64 and self.content_base64.strip())
        has_hash = bool(self.content_hash and self.content_hash.strip())
        if not has_content and not has_hash:
            raise ValueError("Each asset must include content_base64 or content_hash")
        if has_hash and not re.fullmatch(r"[a-f0-9]{64}", self.content_hash.strip().lower()):
            raise ValueError("content_hash must be a sha256 hex digest")
        return self


class CompileEnginesInfo(BaseModel):
    pdflatex: str | None = None
    xelatex: str | None = None
    lualatex: str | None = None
    latex: str | None = None
    latexmk: str | None = None
    biber: str | None = None
    bibtex: str | None = None


CompileMode = Literal["full", "fast"]

_MAIN_FILE_CHARS = re.compile(r"[A-Za-z0-9._/-]+")
_MAIN_FILE_SUFFIXES = (".tex", ".latex")


def validate_main_file_path(value: object) -> str:
    """Relative `.tex`/`.latex` path inside the compile workspace (no `..`, drive or root)."""
    if value is None:
        return "main.tex"
    if not isinstance(value, str):
        raise ValueError("main_file must be a string")
    name = value.strip()
    if not name:
        return "main.tex"
    if name.startswith(("/", "\\")) or re.match(r"[A-Za-z]:", name):
        raise ValueError("main_file must be a relative path")
    if not _MAIN_FILE_CHARS.fullmatch(name):
        raise ValueError("main_file may only contain letters, digits, '.', '_', '-' and '/'")
    if ".." in name.split("/"):
        raise ValueError("main_file must not contain '..'")
    if not name.lower().endswith(_MAIN_FILE_SUFFIXES):
        raise ValueError("main_file must end with .tex or .latex")
    return name


class CompileRequest(BaseModel):
    latex: str = Field(..., min_length=1, max_length=500_000)
    main_file: str = Field(default="main.tex", max_length=512)
    compiler: Literal["auto", "pdflatex", "xelatex", "lualatex", "latex"] = "auto"
    assets: list[CompileAssetFile] = Field(default_factory=list)
    cache_id: str | None = Field(
        default=None,
        max_length=128,
        description="Stable project id so incremental compile workspaces do not leak across projects.",
    )
    mode: CompileMode = Field(
        default="full",
        description="fast: for the automatic preview, stops a little earlier when page numbers keep moving.",
    )

    @field_validator("main_file", mode="before")
    @classmethod
    def _safe_main_file(cls, value: object) -> str:
        return validate_main_file_path(value)


class CompileResponse(BaseModel):
    success: bool
    pdf_base64: str = ""
    log: str = ""
    error: str = ""
    engine: str = ""
    compiler: str = ""
    warning: str = ""
    synctex_base64: str = ""
    main_file: str = "main.tex"
    # The bibliography BibTeX/biber wrote (``<main>.bbl``): arXiv does not run BibTeX, so its source
    # upload needs this file. Empty when the paper has no bibliography.
    bbl: str = ""


class CompileStatusResponse(BaseModel):
    available: bool
    engine: str | None = None
    engines: CompileEnginesInfo = Field(default_factory=CompileEnginesInfo)


class SyncTeXLookupRequest(BaseModel):
    cache_id: str | None = Field(
        default=None,
        max_length=128,
        description="Reuse compile workspace PDF/SyncTeX on disk instead of uploading base64 blobs.",
    )
    synctex_base64: str = Field(default="", max_length=50_000_000)
    pdf_base64: str = Field(default="", max_length=50_000_000)
    page: int = Field(..., ge=1)
    x: float = 0.0
    y: float = 0.0
    jobname: str = Field(default="main", max_length=128)
    word: str = Field(default="", max_length=256)
    context: str = Field(default="", max_length=512)
    latex: str = Field(default="", max_length=2_000_000)

    @model_validator(mode="after")
    def payload_or_cache(self) -> SyncTeXLookupRequest:
        if self.cache_id and self.cache_id.strip():
            return self
        if not self.synctex_base64.strip() or not self.pdf_base64.strip():
            raise ValueError("synctex_base64 and pdf_base64 are required without cache_id")
        return self


class SyncTeXLookupResponse(BaseModel):
    file: str = ""
    line: int = 0
    synctex_line: int = 0
    column: int = -1
    page: int = 0
    found: bool = False


class DefenseConversationTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=20_000)


class DefenseRequest(BaseModel):
    latex_content: str = Field(..., max_length=500_000)
    # Bounded: one metered turn must not carry an unbounded prompt.
    conversation_history: list[DefenseConversationTurn] = Field(default_factory=list, max_length=60)
    mode: Literal["proactive"] = "proactive"
    paper_id: str | None = None
    llm_provider: LLMProvider | None = None
    llm_model: ClientModel = None
    locale: Literal["en", "vi"] = "vi"
    user_name: str | None = Field(default=None, max_length=128)

    @field_validator("llm_provider", mode="before")
    @classmethod
    def _normalize_provider(cls, value: object) -> object | None:
        if value == "":
            return None
        if isinstance(value, str):
            return normalize_llm_provider(value)
        return value

    @field_validator("llm_model", "paper_id", mode="before")
    @classmethod
    def _empty_str_to_none(cls, value: object) -> object | None:
        if value == "":
            return None
        return value


class DefenseQuotaResponse(BaseModel):
    plan: Literal["free", "pro"]
    limit: int
    used: int
    remaining: int
    period: str
    period_type: Literal["daily", "monthly"] = "daily"
    resets_at: str | None = None


class PaperCreate(BaseModel):
    name: str = Field(default="Untitled", min_length=1, max_length=512)
    latex: str = Field(default="", max_length=500_000)
    metadata: dict = Field(default_factory=dict)


class PaperAssetUpload(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    name: str = Field(..., min_length=1, max_length=512)
    mime_type: str | None = Field(default=None, alias="mimeType")
    data_url: str = Field(..., min_length=1, alias="dataUrl")


class PaperAssetChange(BaseModel):
    """Rename one image of the paper, or delete it (``new_name`` left out)."""

    name: str = Field(..., min_length=1, max_length=512)
    new_name: str | None = Field(default=None, min_length=1, max_length=512)


class PaperUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=512)
    latex: str | None = Field(default=None, max_length=500_000)
    metadata: dict | None = None
    assets: list[PaperAssetUpload] = Field(default_factory=list)
    # ``metadata.files`` and ``assets`` only add and replace. These take text files out, and rename and
    # delete images (in order, before ``assets`` are added).
    removed_files: list[str] = Field(default_factory=list, max_length=1000)
    asset_changes: list[PaperAssetChange] = Field(default_factory=list, max_length=1000)
    # The version the client's content is based on; a stale one gets 409 instead of overwriting.
    expected_version: int | None = Field(default=None, ge=0)


PaperRole = Literal["owner", "editor", "commenter", "viewer"]


class PaperSummary(BaseModel):
    id: str
    name: str
    created_at: datetime
    updated_at: datetime
    role: PaperRole = "owner"
    owner_name: str = ""  # set for papers shared with the caller


class PaperResponse(BaseModel):
    id: str
    name: str
    latex: str
    metadata: dict
    created_at: datetime
    updated_at: datetime
    role: PaperRole = "owner"
    version: int = 0
    shared: bool = False  # the paper has collaborators: saves must send expected_version


class PaperSaved(BaseModel):
    """The short answer to a save: what changed on the server that the client did not send."""

    id: str
    version: int
    shared: bool
    updated_at: datetime


class PaperShareStatusResponse(BaseModel):
    enabled: bool
    token: str | None = None
    created_at: str | None = None


class PaperSharePublicResponse(BaseModel):
    id: str
    name: str
    latex: str
    metadata: dict
    updated_at: datetime
