"""Which texts a chat message is about, when the editor sends them and when it sends only a hash."""

from __future__ import annotations

import uuid

import pytest

from src.models.schemas import ChatRequest
from src.services import chat_texts
from src.services.chat_texts import ContentResyncRequiredError, _KeptTexts, read_chat_texts
from src.services.sessions import session_store

USER = uuid.uuid4()
EMPTY = "1505"  # contentFingerprint("") in the editor


@pytest.fixture(autouse=True)
def _nothing_kept():
    chat_texts.kept_texts.clear()
    yield
    chat_texts.kept_texts.clear()


def _message(**fields) -> ChatRequest:
    return ChatRequest(message="hello", session_id="paper", **fields)


def test_an_unchanged_file_is_known_by_its_hash():
    read_chat_texts(
        _message(
            latex_content="main text",
            latex_content_hash="m1",
            active_file="intro.tex",
            active_file_content="intro text",
            active_file_content_hash="i1",
        ),
        USER,
    )

    texts = read_chat_texts(
        _message(latex_content_hash="m1", active_file="intro.tex", active_file_content_hash="i1"), USER
    )

    assert texts == ("main.tex", "main text", "intro.tex", "intro text")


def test_the_open_file_is_the_main_text_when_the_main_file_is_open():
    texts = read_chat_texts(_message(latex_content="main text", main_file="paper.tex", active_file="paper.tex"), USER)

    assert texts == ("paper.tex", "main text", "paper.tex", "main text")


@pytest.mark.parametrize(
    ("message", "missing"),
    [
        ({"latex_content_hash": "newer"}, "main.tex"),
        ({"latex_content_hash": "m1", "active_file": "intro.tex", "active_file_content_hash": "i1"}, "intro.tex"),
    ],
)
def test_an_unknown_hash_asks_for_the_text(message, missing):
    read_chat_texts(_message(latex_content="main text", latex_content_hash="m1"), USER)

    with pytest.raises(ContentResyncRequiredError, match=missing):
        read_chat_texts(_message(**message), USER)


def test_a_hash_never_finds_the_text_of_someone_else():
    read_chat_texts(_message(latex_content="mine", latex_content_hash="m1"), USER)

    with pytest.raises(ContentResyncRequiredError):
        read_chat_texts(_message(latex_content_hash="m1"), uuid.uuid4())


def test_an_empty_file_is_a_text_too():
    """The editor sends no text and the hash of nothing; that used to end in an error, twice."""
    texts = read_chat_texts(
        _message(
            latex_content="main text",
            latex_content_hash="m1",
            active_file="new.tex",
            active_file_content="",
            active_file_content_hash=EMPTY,
        ),
        USER,
    )
    assert (texts.main_text, texts.open_text) == ("main text", "")

    assert read_chat_texts(_message(latex_content="", latex_content_hash=EMPTY), USER).main_text == ""


def test_naming_only_the_paper_means_its_saved_text():
    session_store.create("saved-paper", latex_content="saved text")

    texts = read_chat_texts(ChatRequest(message="hello", session_id="saved-paper"), USER)

    assert texts.main_text == "saved text"


def test_the_oldest_texts_go_first():
    texts = _KeptTexts(max_chars=10)
    texts.keep(("u", "p", "a"), "1", "aaaa")
    texts.keep(("u", "p", "b"), "1", "bbbb")
    assert texts.find(("u", "p", "a"), "1") == "aaaa"

    texts.keep(("u", "p", "c"), "1", "cccc")

    assert texts.find(("u", "p", "b"), "1") is None
    assert texts.find(("u", "p", "a"), "1") == "aaaa"
    assert texts.find(("u", "p", "c"), "1") == "cccc"


def test_a_text_that_changes_is_counted_once():
    texts = _KeptTexts(max_chars=10)
    for version in range(50):
        texts.keep(("u", "p", "a"), str(version), "x" * 9)

    assert texts.find(("u", "p", "a"), "49") == "x" * 9
    texts.keep(("u", "p", "b"), "1", "y")
    assert texts.find(("u", "p", "a"), "49") is not None
