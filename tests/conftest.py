import os
from unittest.mock import AsyncMock

import bcrypt
import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient

from src.config import Settings

# Tests must behave the same locally as in CI: never read the developer's .env (it can point at a
# real database and carry real API keys). Done before importing the app, which reads settings.
Settings.model_config["env_file"] = None
for _var in ("DIRECT_DATABASE_URL", "DATABASE_URL"):
    os.environ.pop(_var, None)

from src.main import app  # noqa: E402


@pytest.fixture(autouse=True, scope="session")
def _cheap_password_hashes():
    """A hash at the real cost takes about 0.2 s, and the API tests register hundreds of users."""
    gensalt = bcrypt.gensalt
    with pytest.MonkeyPatch.context() as patch:
        patch.setattr(bcrypt, "gensalt", lambda: gensalt(rounds=4))
        yield


@pytest.fixture(autouse=True)
def _fresh_rate_windows():
    """Per-user limits are process-wide: start every test with empty windows."""
    from src.api import cover_letter_routes, routes, share_routes
    from src.services.auth_limits import reset_auth_limits

    for window in (
        cover_letter_routes._CALLS_PER_USER,
        routes._CITATION_VERIFY_LIMIT,
        routes._CITATION_LOOKUP_LIMIT,
        share_routes._SHARE_READS_PER_IP,
    ):
        window.reset()
    reset_auth_limits()
    from src.services.mention_service import reset_mention_limits

    reset_mention_limits()
    from src.api.export_routes import reset_export_limits

    reset_export_limits()
    from src.api.snapshot_routes import reset_changes_limits

    reset_changes_limits()
    from src.services.research.ask import reset_ask_limits

    reset_ask_limits()
    from src.services.research.deep import reset_research_limits

    reset_research_limits()
    from src.services.research.draft import reset_draft_limits

    reset_draft_limits()
    yield


@pytest.fixture(autouse=True)
def _session_store_follows_the_db():
    """A test that starts the app with a database leaves its store behind; the next one has no database."""
    yield
    from src.services.sessions import refresh_session_store

    refresh_session_store()


@pytest_asyncio.fixture
async def client():
    """Async HTTP client for testing API endpoints."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        yield ac


@pytest.fixture
def mock_llm():
    """Mock LLM to avoid calling OpenAI during tests.

    Usage in test:
        def test_something(mock_llm):
            # LLM calls will return mock response instead of hitting OpenAI
            ...
    """
    mock = AsyncMock()
    mock.ainvoke.return_value = AsyncMock(content="Mocked LLM response")
    return mock
