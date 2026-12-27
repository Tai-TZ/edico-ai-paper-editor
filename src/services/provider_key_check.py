"""Try a provider's API key with one short request (Admin → LLM Keys)."""

from __future__ import annotations

import time

from langchain_core.messages import HumanMessage

from src.services.llm import GOOGLE_CHAT_MODEL_CATALOG, _build_llm_with_key
from src.services.llm_auth_errors import format_provider_test_failure, is_google_project_denied


async def test_provider_api_key(
    provider: str,
    api_key: str,
    *,
    model: str | None = None,
    temperature: float = 0.0,
) -> tuple[bool, str, int | None]:
    """Ping provider with a minimal prompt. Returns (ok, message, latency_ms)."""
    models_to_try: list[str | None] = [model]
    if provider == "google":
        catalog = [mid for mid, _ in GOOGLE_CHAT_MODEL_CATALOG]
        if model and model in catalog:
            models_to_try = [model] + [m for m in catalog if m != model]
        elif not model:
            models_to_try = catalog

    started = time.perf_counter()
    last_exc: Exception | None = None
    last_model: str | None = model

    for try_model in models_to_try:
        last_model = try_model
        try:
            llm = _build_llm_with_key(
                provider,  # type: ignore[arg-type]
                api_key,
                model=try_model,
                temperature=temperature,
                thinking=False,
            )
            response = await llm.ainvoke([HumanMessage(content="Reply with exactly: OK")])
            latency_ms = int((time.perf_counter() - started) * 1000)
            preview = str(getattr(response, "content", "") or "").strip()[:80]
            ok_msg = preview or "OK"
            if try_model and len(models_to_try) > 1 and try_model != model:
                ok_msg = f"{ok_msg} (model: {try_model})"
            return True, ok_msg, latency_ms
        except Exception as exc:
            last_exc = exc
            if provider == "google" and is_google_project_denied(str(exc)):
                break
            continue

    latency_ms = int((time.perf_counter() - started) * 1000)
    assert last_exc is not None
    return False, format_provider_test_failure(provider, last_model, last_exc), latency_ms
