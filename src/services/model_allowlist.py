"""Which LLM a request may ask for.

Requests carry a free-text ``llm_model`` (the editor's model picker). Passed through verbatim it
would let anyone run the most expensive model a provider offers on the server's key, while quota
cost is a flat per-token rate. A request may pick a model the providers list offers, or one the
server is configured with; anything else falls back to the provider's default.
"""

from __future__ import annotations

from functools import lru_cache
from typing import Annotated

from pydantic import AfterValidator


@lru_cache(maxsize=1)
def _catalog_models() -> frozenset[str]:
    from src.services import llm

    catalogs = (
        llm.OPENROUTER_MODEL_CATALOG,
        llm.OPENAI_MODEL_CATALOG,
        llm.ANTHROPIC_MODEL_CATALOG,
        llm.ZAI_MODEL_CATALOG,
        llm.GOOGLE_CHAT_MODEL_CATALOG,
    )
    return frozenset(model_id for catalog in catalogs for model_id, _label in catalog)


def _configured_models() -> set[str]:
    from src.config import get_settings

    settings = get_settings()
    return {
        value
        for name, value in settings.model_dump().items()
        if (name.endswith("_model") or name == "model_name") and isinstance(value, str) and value
    }


def allowed_client_model(value: str | None) -> str | None:
    """``value`` when a request may use it, else None (the provider default is used)."""
    if value is None:
        return None
    model = value.strip()
    if not model:
        return None
    if model in _catalog_models() or model in _configured_models():
        return model
    return None


# The type of a request's ``llm_model`` field.
ClientModel = Annotated[str | None, AfterValidator(allowed_client_model)]
