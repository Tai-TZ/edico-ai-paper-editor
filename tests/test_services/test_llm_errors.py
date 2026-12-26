import pytest

from src.services.llm_errors import AI_ERROR_TEXT, friendly_llm_error, looks_like_provider_error
from src.services.quota_policy import QuotaExceededError

SHOWN_BY_THE_CLIENT = 160  # api-errors.ts replaces a longer message with a general one


@pytest.mark.parametrize(
    ("raw", "kind"),
    [
        ("Model nvidia/llama-nemotron-rerank is rerank only", "interrupted"),
        ("", "interrupted"),
        ("No API key configured for provider 'openrouter'", "no_key"),
        ("Error code: 503 - overloaded", "overloaded"),
        ("model 'foo' not found", "no_model"),
        ("Insufficient balance. Please recharge.", "key_used_up"),
        ("You exceeded your current quota, please check your plan and billing details.", "key_used_up"),
        ("403 PERMISSION_DENIED: Your project has been denied access", "key_blocked"),
        (
            "Error code: 429 - {'error': {'code': '1113', "
            "'message': 'Insufficient balance or no resource package. Please recharge.'}}",
            "rate_limited",
        ),
    ],
)
def test_a_provider_failure_is_told_in_both_languages(raw, kind):
    assert friendly_llm_error(Exception(raw)) == AI_ERROR_TEXT[kind]["vi"]
    assert friendly_llm_error(Exception(raw), "vi") == AI_ERROR_TEXT[kind]["vi"]
    assert friendly_llm_error(Exception(raw), "en") == AI_ERROR_TEXT[kind]["en"]


def test_no_exception_still_says_something():
    assert friendly_llm_error(None, "en") == AI_ERROR_TEXT["interrupted"]["en"]


def test_a_limit_is_told_in_the_language_asked_for():
    limit = QuotaExceededError("Hết lượt.", "Limit reached.")
    assert friendly_llm_error(limit, "vi") == str(limit) == "Hết lượt."
    assert friendly_llm_error(limit, "en") == "Limit reached."


def test_every_text_fits_what_the_client_shows():
    texts = [text for kind in AI_ERROR_TEXT.values() for text in kind.values()]
    assert [t for t in texts if len(t) > SHOWN_BY_THE_CLIENT] == []


def test_looks_like_provider_error():
    assert looks_like_provider_error("Error code: 429 - {'error': {'code': '1113'}}")
    assert not looks_like_provider_error("Chào bạn! Tôi là Dico.")
