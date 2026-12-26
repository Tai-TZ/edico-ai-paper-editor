import uuid
from types import SimpleNamespace

import pytest

from src.config import get_settings
from src.models.admin_schemas import LlmGlobalDefaults
from src.services import quota_policy
from src.services.llm_policy import (
    get_llm_limits_from_profile,
    resolve_llm_temperature,
    write_global_defaults,
)
from src.services.quota_policy import (
    QuotaExceededError,
    assert_llm_allowed,
    check_rate_limit,
    reset_rate_limit_state,
)


@pytest.fixture
def policy_env(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    get_settings.cache_clear()
    yield tmp_path
    reset_rate_limit_state()
    get_settings.cache_clear()


def test_global_defaults_apply_to_users_without_custom_limits(policy_env):
    write_global_defaults(
        LlmGlobalDefaults(
            daily_token_max=50_000,
            monthly_cost_cap_usd=10.0,
            rate_limit_per_min=5,
            default_temperature=0.5,
        )
    )
    limits = get_llm_limits_from_profile(None)
    assert limits.daily_token_max == 50_000
    assert limits.monthly_cost_cap_usd == 10.0
    assert limits.rate_limit_per_min == 5


def test_profile_overrides_merge_on_top_of_global_defaults(policy_env):
    write_global_defaults(LlmGlobalDefaults(daily_token_max=80_000, monthly_cost_cap_usd=30.0, rate_limit_per_min=15))
    limits = get_llm_limits_from_profile({"llm_limits": {"daily_token_max": 12_000}})
    assert limits.daily_token_max == 12_000
    assert limits.monthly_cost_cap_usd == 30.0


def test_resolve_llm_temperature_clamped(policy_env):
    write_global_defaults(LlmGlobalDefaults(min_temperature=0.1, max_temperature=1.0, default_temperature=0.3))
    assert resolve_llm_temperature(2.5) == 1.0
    assert resolve_llm_temperature(0.0) == 0.1
    assert resolve_llm_temperature(None) == 0.3


def test_rate_limit_blocks_burst():
    reset_rate_limit_state()
    uid = uuid.uuid4()
    for _ in range(3):
        check_rate_limit(uid, 3)
    with pytest.raises(QuotaExceededError):
        check_rate_limit(uid, 3)


@pytest.mark.parametrize(
    ("limits", "vi", "en"),
    [
        ({"llm_enabled": False}, "chưa được bật quyền dùng AI", "AI is not switched on"),
        ({"rate_limit_per_min": 0}, "quá nhiều yêu cầu (0 lượt/phút)", "too fast (at most 0 a minute)"),
        ({"daily_token_max": 12_000}, "hạn mức token hôm nay (12.000 token)", "today's AI limit (12,000 tokens)"),
        ({"monthly_cost_cap_usd": 0.0}, "hạn mức chi phí tháng này", "this month's AI cost limit"),
    ],
)
def test_every_limit_is_told_in_both_languages(policy_env, monkeypatch, limits, vi, en):
    allowed = {"llm_enabled": True, "rate_limit_per_min": 5, "daily_token_max": 50_000, "monthly_cost_cap_usd": 9.0}
    monkeypatch.setattr(quota_policy, "get_llm_limits_from_profile", lambda _: SimpleNamespace(**allowed | limits))
    monkeypatch.setattr(quota_policy, "_sum_tokens_for_user", lambda *_a, **_k: 12_000)
    with pytest.raises(QuotaExceededError) as told:
        assert_llm_allowed(None, SimpleNamespace(id=uuid.uuid4(), profile_settings=None))
    assert vi in told.value.text("vi") and vi in told.value.text(None)
    assert en in told.value.text("en")
    assert max(len(told.value.text("vi")), len(told.value.text("en"))) <= 160  # as much as the client shows
