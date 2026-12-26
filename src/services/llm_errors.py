from __future__ import annotations

import re
from typing import Literal

from src.services.quota_policy import QuotaExceededError
from src.services.stream_i18n import UiLocale, resolve_locale

# What the reader sees when an AI call fails. The client shows at most 160 characters of an error.
AiErrorKind = Literal["interrupted", "rate_limited", "overloaded", "no_key", "key_used_up", "no_model", "key_blocked"]

AI_ERROR_TEXT: dict[AiErrorKind, dict[UiLocale, str]] = {
    "interrupted": {
        "vi": "Úi, kết nối tới AI đang bị gián đoạn một chút. Bạn thử đổi Model/Provider giúp mình nhé!",
        "en": "AI connection hit a snag. Try switching Model/Provider.",
    },
    "rate_limited": {
        "vi": "Provider AI đang giới hạn tốc độ. Đợi vài giây hoặc đổi model/provider khác.",
        "en": "The AI provider is limiting how fast it answers. Wait a few seconds, or choose another model or provider.",
    },
    "overloaded": {
        "vi": "Server AI đang quá tải. Thử lại sau vài giây hoặc đổi provider.",
        "en": "The AI provider is overloaded. Try again in a few seconds, or choose another provider.",
    },
    "no_key": {
        "vi": "Chưa cấu hình API key cho provider này. God-admin có thể thêm key trong Admin → LLM Keys.",
        "en": "No API key is set up for this provider. A god-admin can add one in Admin → LLM Keys.",
    },
    "key_used_up": {
        "vi": "API key provider đã hết quota hoặc không hợp lệ. God-admin: cập nhật key mới trong Admin → LLM Keys.",
        "en": "The API key of this provider is used up or not valid. A god-admin can replace it in Admin → LLM Keys.",
    },
    "no_model": {
        "vi": "Model không khả dụng với provider đã chọn. Hãy chọn model khác trong menu chat.",
        "en": "The chosen provider does not have this model. Choose another model in the chat menu.",
    },
    "key_blocked": {
        "vi": (
            "Google đã chặn project của API key này (403). "
            "Tạo project và key mới tại AI Studio rồi lưu trong Admin → API Keys, hoặc đổi sang OpenRouter."
        ),
        "en": (
            "Google has blocked the project of this API key (403). "
            "Save a key from a new AI Studio project in Admin → API Keys, or switch to OpenRouter."
        ),
    },
}


def looks_like_provider_error(msg: str) -> bool:
    """True when text is a raw LLM/provider failure, not user-facing prose."""
    text = (msg or "").strip()
    if not text:
        return False
    lower = text.lower()

    if lower.startswith("error code:"):
        return True
    if "insufficient balance" in lower or "please recharge" in lower:
        return True
    if "no resource package" in lower:
        return True
    if re.search(r"error\s*code\s*:\s*\d{3}", lower):
        return True
    if "'error'" in text and ("'code'" in text or "'message'" in text):
        return True
    if re.search(r"\b[45]\d{2}\b", text) and "error" in lower:
        return True
    if "rate_limit" in lower or "rate limit exceeded" in lower:
        return True
    if "overloaded" in lower and "error" in lower:
        return True
    if text.startswith("{") and "error" in lower:
        return True
    return False


def _kind_of(msg: str) -> AiErrorKind:
    lower = msg.lower()
    if "rate limit" in lower or "rate_limit" in lower or "too many requests" in lower or re.search(r"\b429\b", msg):
        return "rate_limited"
    if "overloaded" in lower or re.search(r"\b503\b", msg):
        return "overloaded"
    if "no api key" in lower or "api_key" in lower or "api key" in lower or "authentication" in lower:
        return "no_key"
    if "model" in lower and (
        "not found" in lower or "does not exist" in lower or "not available" in lower or "unknown model" in lower
    ):
        return "no_model"
    if "insufficient balance" in lower or "please recharge" in lower or "quota" in lower or re.search(r"\b402\b", msg):
        return "key_used_up"
    if "denied access" in lower and ("403" in lower or "permission_denied" in lower):
        return "key_blocked"
    return "interrupted"


def friendly_llm_error(exc: BaseException | None, locale: str | None = None) -> str:
    """What to tell the reader about a failed AI call, in their language. Always one of our own
    sentences: what a provider answers can hold keys, addresses and code."""
    if isinstance(exc, QuotaExceededError):
        return exc.text(locale)
    return AI_ERROR_TEXT[_kind_of(str(exc or ""))][resolve_locale(locale)]
