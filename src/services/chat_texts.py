"""The files a chat message is about: sent with it, or known from an earlier message.

While a file stays the same the editor sends only its hash. Texts are kept in memory: one that is not
here (after a restart, on another instance, or pushed out by newer ones) is asked for again, so a chat
message never has to write to the paper.
"""

from __future__ import annotations

import re
import threading
import uuid
from collections import OrderedDict
from typing import NamedTuple

from src.db.engine import db_is_ready, get_db
from src.models.schemas import ChatRequest
from src.services.paper_service import saved_files
from src.services.preflight.source import build_source
from src.services.sessions import session_store

CONTENT_RESYNC_CODE = "content_resync_required"
_MAX_KEPT_CHARS = 8_000_000
# What the editor's `contentFingerprint` gives for an empty file, which it sends as no text and this hash.
_EMPTY_TEXT_HASH = "1505"
_ADDS_A_FILE_RE = re.compile(r"\\(input|include|subfile|import|subimport|InputIfFileExists)\*?\{")

_Key = tuple[str, str, str]  # user, paper, path


class ChatTexts(NamedTuple):
    main_file: str
    main_text: str
    open_file: str
    open_text: str


class ContentResyncRequiredError(Exception):
    """The message has only the hash of a file whose text the server does not know (any more)."""

    def __init__(self, path: str) -> None:
        self.message = f"The server no longer has the text of {path}. Send it again."
        super().__init__(self.message)


class _KeptTexts:
    """The most recently used texts, up to a total size. Chat requests read and add them from threads."""

    def __init__(self, max_chars: int) -> None:
        self._max_chars = max_chars
        self._chars = 0
        self._lock = threading.Lock()
        self._texts: OrderedDict[_Key, tuple[str, str]] = OrderedDict()

    def keep(self, key: _Key, content_hash: str, text: str) -> None:
        with self._lock:
            self._drop(key)
            self._texts[key] = (content_hash, text)
            self._chars += len(text)
            while self._chars > self._max_chars:
                self._drop(next(iter(self._texts)))

    def find(self, key: _Key, content_hash: str) -> str | None:
        with self._lock:
            kept_hash, text = self._texts.get(key, (None, None))
            if kept_hash != content_hash:
                return None
            self._texts.move_to_end(key)
            return text

    def clear(self) -> None:
        with self._lock:
            self._texts.clear()
            self._chars = 0

    def _drop(self, key: _Key) -> None:
        _, text = self._texts.pop(key, ("", ""))
        self._chars -= len(text)


kept_texts = _KeptTexts(_MAX_KEPT_CHARS)


def _file_text(key: _Key, text: str, content_hash: str | None) -> str:
    """``text``, or the text that was sent earlier with this hash."""
    if text:
        if content_hash and key[1]:
            kept_texts.keep(key, content_hash, text)
        return text
    if not content_hash or content_hash == _EMPTY_TEXT_HASH:
        return ""
    known = kept_texts.find(key, content_hash)
    if known is None:
        raise ContentResyncRequiredError(key[2])
    return known


def read_chat_texts(request: ChatRequest, user_id: uuid.UUID | None) -> ChatTexts:
    """The main file and the open one (the same text twice when the main file is open)."""
    main_file = (request.main_file or "").strip() or "main.tex"
    open_file = (request.active_file or "").strip() or main_file
    # The user is part of the key: nobody's hash can point at a text that someone else sent.
    user, paper = str(user_id or ""), request.session_id or ""

    main_text = _file_text((user, paper, main_file), request.latex_content, request.latex_content_hash)
    if paper and not main_text and not request.latex_content_hash:
        # An API client that only names the paper means the text as it was last saved.
        saved = session_store.get(paper)
        main_text = saved.latex_content if saved else ""
    if paper and not db_is_ready():
        # Without a database the session is the only copy that the citation routes can read.
        session_store.get_or_create(paper)
        if main_text:
            session_store.update(paper, latex_content=main_text)

    open_text = main_text
    if open_file != main_file:
        open_text = _file_text((user, paper, open_file), request.active_file_content, request.active_file_content_hash)
    return ChatTexts(main_file, main_text, open_file, open_text)


def read_paper_files(texts: ChatTexts, paper: str | None) -> dict[str, str]:
    """Every .tex file of the paper in reading order: the two of the message, the others as last saved.

    The editor saves a file when it leaves it, so only the open one can be newer than the saved paper.
    """
    files = {texts.open_file: texts.open_text, texts.main_file: texts.main_text}
    order = [texts.main_file]
    if commands := set(_ADDS_A_FILE_RE.findall(texts.main_text)):
        if paper and db_is_ready():
            with get_db() as db:
                files = {**saved_files(db, uuid.UUID(paper)), **files}
        source = build_source(texts.main_file, files)
        order = [file.path for file in source.files]
        if commands - {"input", "include"}:  # the only two that build_source follows
            order += source.unexamined_files
    return {path: files[path] for path in dict.fromkeys([*order, texts.open_file]) if path.endswith((".tex", ".latex"))}
