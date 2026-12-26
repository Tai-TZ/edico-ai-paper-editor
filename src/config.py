from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

LLMProvider = Literal["openai", "anthropic", "openrouter", "zai", "google"]

# Active providers for admin UI and editor selector (order = display priority).
ENABLED_LLM_PROVIDERS: tuple[LLMProvider, ...] = ("google", "openrouter", "zai")

# JWT signing secret: the default is for local dev only; production refuses it (validate_production_settings).
DEFAULT_AUTH_SECRET_KEY = "dev-only-change-in-production"
MIN_PRODUCTION_SECRET_LENGTH = 32


def is_llm_provider_enabled(provider: str | None) -> bool:
    normalized = normalize_llm_provider(provider)
    return normalized in ENABLED_LLM_PROVIDERS if normalized else False


def normalize_llm_provider(provider: str | None) -> LLMProvider | None:
    """Map legacy provider ids to current ones."""
    if not provider:
        return None
    if provider in {"nvidia", "tokenrouter"}:
        return "openrouter"
    return provider  # type: ignore[return-value]


def _with_psycopg2_driver(url: str) -> str:
    """Pin the psycopg2 driver on bare postgres URLs.

    SQLAlchemy 2.1 made psycopg 3 the default driver for ``postgresql://``; only psycopg2 is
    installed, so a bare URL would fail to connect and the app would fall back to the
    in-memory store. URLs that already name a driver (``postgresql+...://``) are kept.
    """
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            return "postgresql+psycopg2://" + url[len(prefix) :]
    return url


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        # Load repo-root .env regardless of current working directory.
        # `config.py` lives in `src/`, so repo root is one level up.
        env_file=str(Path(__file__).resolve().parents[1] / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # App
    app_name: str = "Edico Academic Editor"
    app_env: Literal["development", "production", "test"] = "development"
    app_port: int = Field(default=8000, ge=1, le=65535)
    app_host: str = "0.0.0.0"
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR"] = "INFO"
    cors_origins: str = "http://localhost:3000,http://localhost:5173"
    # Production only: extra allowed origins as a regex, e.g. r"https://([a-z0-9-]+\.)*example\.com".
    cors_origin_regex: str = ""

    # LLM — default provider & model
    llm_provider: LLMProvider = "zai"
    model_name: str = "glm-4.7-flash"
    llm_temperature: float = Field(default=0.3, ge=0.0, le=2.0)

    # Provider API keys (set at least one)
    openai_api_key: str = ""
    anthropic_api_key: str = ""
    openrouter_api_key: str = ""
    zai_api_key: str = ""
    google_api_key: str = ""

    # Provider base URLs
    openai_base_url: str = "https://api.openai.com/v1"
    anthropic_base_url: str = "https://api.anthropic.com"
    openrouter_base_url: str = "https://openrouter.ai/api/v1"
    zai_base_url: str = "https://api.z.ai/api/paas/v4"

    # OpenRouter optional headers
    openrouter_site_url: str = ""
    openrouter_app_name: str = "Edico Academic Editor"

    # Inngest — chat pipeline observability
    inngest_app_id: str = "dico-academic-editor"
    inngest_event_key: str = ""
    inngest_signing_key: str = ""
    inngest_dev: bool = False

    @field_validator("inngest_dev", mode="before")
    @classmethod
    def _parse_inngest_dev(cls, value: object) -> bool:
        if isinstance(value, bool):
            return value
        if isinstance(value, str):
            return value.strip().lower() in {"1", "true", "yes", "on"}
        return False

    def inngest_enabled(self) -> bool:
        return self.inngest_dev or bool(self.inngest_event_key.strip())

    def inngest_serve_enabled(self) -> bool:
        return self.inngest_dev or bool(self.inngest_signing_key.strip())

    # Default models per provider (used when client does not specify)
    openai_default_model: str = "gpt-4o-mini"
    anthropic_default_model: str = "claude-sonnet-4-20250514"
    openrouter_default_model: str = "nvidia/nemotron-3-ultra-550b-a55b:free"
    openrouter_logic_audit_quick_model: str = "openai/gpt-4o-mini"
    zai_default_model: str = "glm-4.7-flash"
    google_default_model: str = "gemini-3.1-flash-lite"
    google_logic_audit_quick_model: str = "gemini-2.5-flash"
    google_logic_audit_deep_model: str = "gemini-3.5-flash"

    # Agent Defense council (independent of editor default LLM)
    defense_llm_provider: LLMProvider = "google"
    defense_llm_model: str = "gemini-3.1-flash-lite"

    # LLM HTTP + logic-audit stream timeouts (seconds)
    llm_request_timeout_sec: float = Field(default=180.0, ge=30.0, le=900.0)
    logic_audit_persona_timeout_sec: float = Field(default=90.0, ge=30.0, le=900.0)
    logic_audit_persona_timeout_reasoning_sec: float = Field(default=240.0, ge=60.0, le=900.0)
    logic_audit_synth_timeout_sec: float = Field(default=120.0, ge=30.0, le=900.0)
    logic_audit_synth_timeout_reasoning_sec: float = Field(default=240.0, ge=60.0, le=900.0)
    logic_audit_gate_timeout_sec: float = Field(default=120.0, ge=30.0, le=900.0)
    logic_audit_stream_timeout_max_sec: float = Field(default=900.0, ge=120.0, le=1800.0)
    logic_audit_section_cooldown_sec: float = Field(default=0.4, ge=0.0, le=5.0)
    logic_audit_persist_debounce_sec: float = Field(default=1.0, ge=0.0, le=10.0)

    # LaTeX compile (Cloud Run request timeout is typically 300s)
    compile_rate_limit_per_min: int = Field(default=30, ge=1, le=200)
    compile_pass_timeout_sec: int = Field(default=120, ge=30, le=600)
    compile_latexmk_timeout_sec: int = Field(default=180, ge=60, le=600)
    compile_total_budget_sec: int = Field(default=280, ge=60, le=900)
    compile_max_parallel: int = Field(default=4, ge=1, le=32)
    # LuaTeX's Lua can read and write any file the server can. Turn it on only where everyone who can reach
    # /compile is trusted, or where TeX runs as another user.
    compile_allow_lualatex: bool = False

    # Database — Prisma CLI uses DATABASE_URL (prisma+postgres:// Accelerate).
    # FastAPI/SQLAlchemy requires DIRECT_DATABASE_URL (postgresql:// TCP).
    database_url: str = ""
    direct_database_url: str = ""

    def sqlalchemy_database_url(self) -> str:
        direct = self.direct_database_url.strip()
        if direct:
            return _with_psycopg2_driver(direct)
        url = self.database_url.strip()
        if url.startswith(("postgres://", "postgresql://")):
            return _with_psycopg2_driver(url)
        return ""

    # Guardrails
    integrity_strictness: Literal["relaxed", "standard", "strict"] = "standard"
    semantic_similarity_threshold: float = Field(default=0.0, ge=0.0, le=1.0)
    max_style_retries: int = Field(default=2, ge=0, le=5)

    # External APIs (citation verification)
    semantic_scholar_api_key: str = ""
    # OpenAlex polite pool (optional contact email, sent as `mailto`; no API key needed)
    openalex_mailto: str = ""
    # Optional OpenAlex API key. Without one, the research assistant shares OpenAlex's small free
    # daily budget per server IP (roughly a hundred searches); with one it gets the key's own budget.
    openalex_api_key: str = ""

    # Auth (JWT)
    auth_secret_key: str = DEFAULT_AUTH_SECRET_KEY
    # Key for secrets stored in the database (admin LLM provider keys). Separate from the JWT key so
    # leaking or rotating one does not expose or orphan the other. Unset: derived from
    # AUTH_SECRET_KEY, as before; once set, keys saved earlier still decrypt.
    secrets_encryption_key: str = ""
    auth_token_expire_hours: int = Field(default=72, ge=1, le=168)  # 3 days
    auth_token_remember_days: int = Field(default=30, ge=1, le=90)
    auth_reset_expire_minutes: int = Field(default=30, ge=5, le=120)
    auth_signup_code_expire_minutes: int = Field(default=15, ge=5, le=60)
    auth_signup_max_attempts: int = Field(default=5, ge=3, le=10)
    auth_signup_resend_cooldown_seconds: int = Field(default=60, ge=15, le=300)
    smtp_host: str = ""
    smtp_port: int = Field(default=587, ge=1, le=65535)
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = ""
    smtp_use_tls: bool = True
    smtp_use_ssl: bool = False
    frontend_base_url: str = "http://localhost:8080"
    backend_base_url: str = "http://127.0.0.1:8001"

    # Google OAuth (SSO)
    google_client_id: str = ""
    google_client_secret: str = ""
    google_oauth_redirect_uri: str = ""

    # God admin — sole superuser; provisioned on startup from env credentials
    admin_god_email: str = ""
    admin_god_password: str = ""
    admin_god_name: str = "Platform God Admin"

    # Billing — the QR checkout upgrades to Pro WITHOUT a payment step (demo flow).
    # None (unset) = enabled outside production only; set true/false to force it.
    billing_demo_checkout: bool | None = None

    @field_validator("billing_demo_checkout", mode="before")
    @classmethod
    def _parse_billing_demo_checkout(cls, value: object) -> object:
        if isinstance(value, str) and not value.strip():
            return None
        return value

    def billing_demo_checkout_enabled(self) -> bool:
        if self.billing_demo_checkout is not None:
            return self.billing_demo_checkout
        # Unset: only on a machine that says it is for development or tests. A deployment with any
        # other (or a misspelt) APP_ENV must not hand out free upgrades.
        return self.app_env in ("development", "test")

    # Observability — GCP project for Cloud Logging trace links (falls back to GOOGLE_CLOUD_PROJECT)
    gcp_project_id: str = ""

    # Hosting platform's hard request timeout (Cloud Run default 300s). Long streams (logic audit) end
    # themselves before it so their partial-result path runs instead of the platform cutting the request.
    platform_request_timeout_sec: int = Field(default=300, ge=60, le=3600)


def validate_production_settings(settings: Settings) -> None:
    """Refuse to start in production with a guessable JWT signing secret."""
    if settings.app_env != "production":
        return
    secret = settings.auth_secret_key or ""
    if secret == DEFAULT_AUTH_SECRET_KEY:
        raise RuntimeError("AUTH_SECRET_KEY is still the development default; set a strong secret in production.")
    if len(secret) < MIN_PRODUCTION_SECRET_LENGTH:
        raise RuntimeError(
            f"AUTH_SECRET_KEY must be at least {MIN_PRODUCTION_SECRET_LENGTH} characters in production "
            "(generate one with: openssl rand -hex 32)."
        )


@lru_cache
def get_settings() -> Settings:
    return Settings()
