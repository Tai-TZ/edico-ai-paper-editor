import os

import pytest

from src.db.engine import init_db, reset_db_state
from src.services import sessions as sessions_mod


@pytest.fixture(autouse=True)
def sqlite_test_db(monkeypatch):
    """Isolated in-memory DB for unit tests only — runtime uses PostgreSQL."""
    db_path = os.path.join(os.path.dirname(__file__), "_test_app.db")
    if os.path.exists(db_path):
        os.remove(db_path)
    url = f"sqlite:///{db_path}"
    monkeypatch.setenv("DATABASE_URL", url)
    # sqlalchemy_database_url() prefers DIRECT_DATABASE_URL; without this a developer's .env would
    # point these tests at the real database.
    monkeypatch.setenv("DIRECT_DATABASE_URL", url)
    from src.config import get_settings

    get_settings.cache_clear()
    reset_db_state()
    init_db()
    sessions_mod.refresh_session_store()
    yield
    reset_db_state()
    get_settings.cache_clear()
    sessions_mod._store = None
    if os.path.exists(db_path):
        os.remove(db_path)
