from src.models.schemas import ChatRequest, DefenseRequest
from src.services.llm import OPENAI_MODEL_CATALOG
from src.services.model_allowlist import allowed_client_model


def test_catalog_and_configured_models_pass_others_fall_back():
    listed = OPENAI_MODEL_CATALOG[0][0]
    assert allowed_client_model(listed) == listed
    assert allowed_client_model("gpt-4o-mini") == "gpt-4o-mini"  # a configured default
    assert allowed_client_model("o1-pro-the-most-expensive") is None
    assert allowed_client_model("  ") is None and allowed_client_model(None) is None


def test_requests_drop_unknown_models():
    assert ChatRequest(message="hi", llm_model="made-up-model").llm_model is None
    assert ChatRequest(message="hi", llm_model="").llm_model is None
    assert ChatRequest(message="hi", llm_model="gpt-4o").llm_model == "gpt-4o"
    assert DefenseRequest(latex_content="x", llm_model="nope").llm_model is None
