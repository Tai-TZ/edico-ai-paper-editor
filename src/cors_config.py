"""CORS policy for FastAPI — shared by main and tests."""

from __future__ import annotations

from src.config import Settings


def _dedupe_origins(origins: list[str]) -> list[str]:
    seen: set[str] = set()
    out: list[str] = []
    for origin in origins:
        if origin and origin not in seen:
            seen.add(origin)
            out.append(origin)
    return out


def resolve_cors_origins(settings: Settings) -> list[str]:
    """Merge explicit CORS_ORIGINS with FRONTEND/BACKEND base URLs."""
    origins = [o.strip() for o in settings.cors_origins.split(",") if o.strip()]
    for url in (settings.frontend_base_url, settings.backend_base_url):
        candidate = url.strip().rstrip("/")
        if candidate:
            origins.append(candidate)
    return _dedupe_origins(origins)


def build_cors_middleware_kwargs(settings: Settings) -> dict:
    kwargs: dict = {
        "allow_credentials": True,
        "allow_methods": ["*"],
        "allow_headers": ["*"],
        # Read by the browser on file downloads (name, and what an export could not carry over).
        "expose_headers": ["Content-Disposition", "X-Export-Warnings"],
        "allow_origins": resolve_cors_origins(settings),
    }
    if settings.app_env == "development":
        kwargs["allow_origin_regex"] = r"https?://(localhost|127\.0\.0\.1)(:\d+)?"
    elif settings.app_env == "production" and settings.cors_origin_regex.strip():
        kwargs["allow_origin_regex"] = settings.cors_origin_regex.strip()
    return kwargs
