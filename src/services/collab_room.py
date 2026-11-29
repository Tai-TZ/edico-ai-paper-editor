"""Live editing rooms for shared papers (collaboration Phase B).

One room per paper, holding a Yjs document (``pycrdt.Doc``) with a ``files`` map of ``Y.Text`` per
project file. Clients speak the standard y-websocket protocol (sync step 1/2, updates, awareness),
so the browser uses ``y-websocket``'s provider unchanged. The server is not a relay:

- it keeps the document and answers sync requests itself, so a late joiner gets the real state
  (the old share relay dropped its history past 8 MB and let joiners seed from their own copy);
- only editors and owners may change it: updates from a commenter or viewer are dropped here,
  whatever their client does;
- it saves the state (``PaperYDoc``) and writes the text back into ``papers.metadata.files`` and
  ``raw_latex``, so compile, Preflight, Research and Export keep reading the paper as before.

Design: ``docs/superpowers/specs/2026-11-29-realtime-collaboration-design.md`` §6.
"""

from __future__ import annotations

import asyncio
import contextlib
import logging
import uuid
from dataclasses import dataclass, field
from typing import Any

import anyio
from fastapi import WebSocket
from pycrdt import (
    Decoder,
    Doc,
    Encoder,
    Map,
    Text,
    YMessageType,
    YSyncMessageType,
    create_awareness_message,
    create_sync_message,
    create_update_message,
    handle_sync_message,
    read_message,
)
from starlette.websockets import WebSocketDisconnect, WebSocketState

from src.db.engine import get_db
from src.db.models import Paper, PaperYDoc
from src.services.paper_access import RANK, Role

logger = logging.getLogger(__name__)

COLLAB_SUBPROTOCOL = "edico-collab"
FILES_KEY = "files"
QUERY_AWARENESS = 3  # y-websocket's "messageQueryAwareness"

MAX_MESSAGE_BYTES = 1024 * 1024
MAX_DOC_BYTES = 10 * 1024 * 1024
MAX_CLIENTS_PER_ROOM = 25
SAVE_DELAY_SEC = 2.0
CLEANUP_TIMEOUT_SEC = 10.0  # leaving the room is shielded from cancellation, but never hangs forever

CLOSE_UNAUTHENTICATED = 4401
CLOSE_FORBIDDEN = 4403
CLOSE_NOT_FOUND = 4404
CLOSE_DOC_TOO_LARGE = 4413
CLOSE_ROOM_FULL = 4429
CLOSE_BAD_MESSAGE = 1003


@dataclass
class _Client:
    websocket: WebSocket
    user_id: uuid.UUID
    role: Role
    # Awareness client ids this socket announced, with their last clock (to clear them on leave).
    awareness: dict[int, int] = field(default_factory=dict)
    awareness_message: bytes | None = None

    @property
    def can_write(self) -> bool:
        return RANK[self.role] >= RANK["editor"]


# --- database ---------------------------------------------------------------------------------


def _text_files(metadata: dict[str, Any] | None) -> list[tuple[str, str]]:
    files = (metadata or {}).get("files")
    out: list[tuple[str, str]] = []
    if isinstance(files, list):
        for item in files:
            if isinstance(item, dict) and isinstance(item.get("path"), str) and isinstance(item.get("content"), str):
                out.append((item["path"], item["content"]))
    return out


def _load(paper_id: uuid.UUID) -> tuple[bytes | None, list[tuple[str, str]], str]:
    """Saved state when it is still current, else ``None``; the paper's text files; its main file."""
    with get_db() as db:
        paper = db.get(Paper, paper_id)
        if paper is None:
            raise LookupError("paper not found")
        files = _text_files(paper.metadata_)
        if not files:
            files = [(str((paper.metadata_ or {}).get("mainFile") or "main.tex"), paper.raw_latex or "")]
        main = str((paper.metadata_ or {}).get("mainFile") or files[0][0])
        row = db.get(PaperYDoc, paper_id)
        # The paper changed outside live editing since the state was saved: start from the paper.
        state = row.state if row is not None and row.version == (paper.version or 0) else None
        return state, files, main


def _write_back(paper_id: uuid.UUID, state: bytes, contents: dict[str, str]) -> None:
    """Save the Yjs state and the plain text of every file on the paper (one transaction)."""
    with get_db() as db:
        paper = db.get(Paper, paper_id)
        if paper is None:
            return
        metadata = dict(paper.metadata_ or {})
        previous = {path: content for path, content in _text_files(metadata)}
        changed = previous != contents
        if changed:
            existing = {
                item.get("path"): item
                for item in (metadata.get("files") or [])
                if isinstance(item, dict) and isinstance(item.get("path"), str)
            }
            metadata["files"] = [
                {**existing.get(path, {}), "path": path, "content": text} for path, text in contents.items()
            ]
            main = str(metadata.get("mainFile") or "main.tex")
            if main in contents:
                paper.raw_latex = contents[main]
            paper.metadata_ = metadata
            paper.version = (paper.version or 0) + 1
        row = db.get(PaperYDoc, paper_id)
        if row is None:
            row = PaperYDoc(paper_id=paper_id, state=state, version=paper.version or 0)
            db.add(row)
        else:
            row.state = state
            row.version = paper.version or 0


# --- awareness ------------------------------------------------------------------------------------


def _awareness_entries(payload: bytes) -> list[tuple[int, int]]:
    """``(client_id, clock)`` of every state in an awareness update (states are not inspected)."""
    decoder = Decoder(payload)
    count = decoder.read_var_uint()
    entries = []
    for _ in range(min(count, 100)):
        client_id = decoder.read_var_uint()
        clock = decoder.read_var_uint()
        decoder.read_var_string()
        entries.append((client_id, clock))
    return entries


def _awareness_removal(entries: dict[int, int]) -> bytes:
    """An awareness update that marks these client ids gone (state ``null``, clock + 1)."""
    encoder = Encoder()
    encoder.write_var_uint(len(entries))
    for client_id, clock in entries.items():
        encoder.write_var_uint(client_id)
        encoder.write_var_uint(clock + 1)
        encoder.write_var_string("null")
    return create_awareness_message(encoder.to_bytes())


# --- rooms ------------------------------------------------------------------------------------------


class CollabRoom:
    def __init__(self, paper_id: uuid.UUID) -> None:
        self.paper_id = paper_id
        self.doc = Doc()
        self.files = self.doc.get(FILES_KEY, type=Map)
        self.clients: dict[WebSocket, _Client] = {}
        self.lock = asyncio.Lock()
        self.too_large = False
        self._dirty = False
        self._save_task: asyncio.Task | None = None

    async def load(self) -> None:
        state, files, _main = await asyncio.to_thread(_load, self.paper_id)
        if state:
            self.doc.apply_update(state)
        else:
            with self.doc.transaction():
                for path, content in files:
                    self.files[path] = Text(content)

    def contents(self) -> dict[str, str]:
        return {str(path): str(value) for path, value in self.files.items() if isinstance(value, Text)}

    async def flush(self) -> None:
        if not self._dirty:
            return
        self._dirty = False
        state = self.doc.get_update()
        if len(state) > MAX_DOC_BYTES:
            self.too_large = True
            logger.warning("collab doc for %s exceeds %d bytes; not saved", self.paper_id, MAX_DOC_BYTES)
            return
        try:
            await asyncio.to_thread(_write_back, self.paper_id, state, self.contents())
        except Exception:
            self._dirty = True  # retried by the next change or on close
            logger.exception("could not save collab doc for %s", self.paper_id)

    def _schedule_save(self) -> None:
        self._dirty = True
        if self._save_task is None or self._save_task.done():
            self._save_task = asyncio.create_task(self._delayed_save())

    async def _delayed_save(self) -> None:
        await asyncio.sleep(SAVE_DELAY_SEC)
        await self.flush()

    async def _send(self, client: _Client, message: bytes) -> bool:
        if client.websocket.client_state != WebSocketState.CONNECTED:
            return False
        try:
            await client.websocket.send_bytes(message)
            return True
        except Exception:
            return False

    async def _broadcast(self, sender: _Client | None, message: bytes) -> None:
        for client in list(self.clients.values()):
            if client is not sender:
                await self._send(client, message)

    async def _on_message(self, client: _Client, data: bytes) -> None:
        kind = data[0]
        if kind == YMessageType.SYNC and len(data) > 1:
            sub = data[1]
            if sub == YSyncMessageType.SYNC_STEP1:
                reply = handle_sync_message(data[1:], self.doc)
                if reply:
                    await self._send(client, reply)
                return
            if sub in (YSyncMessageType.SYNC_STEP2, YSyncMessageType.SYNC_UPDATE):
                if not client.can_write:
                    return  # a commenter or viewer never changes the paper, whatever the client sends
                if self.too_large:
                    await client.websocket.close(code=CLOSE_DOC_TOO_LARGE)
                    return
                update = read_message(data[2:])
                if update == b"\x00\x00":
                    return
                self.doc.apply_update(update)
                # Before any await: if this handler is cancelled while relaying, the edit is still saved.
                self._schedule_save()
                await self._broadcast(client, create_update_message(update))
            return
        if kind == YMessageType.AWARENESS:
            payload = read_message(data[1:])
            for client_id, clock in _awareness_entries(payload):
                client.awareness[client_id] = clock
            client.awareness_message = data
            await self._broadcast(client, data)
            return
        if kind == QUERY_AWARENESS:
            for other in self.clients.values():
                if other is not client and other.awareness_message:
                    await self._send(client, other.awareness_message)

    async def serve(self, websocket: WebSocket, user_id: uuid.UUID, role: Role) -> None:
        client = _Client(websocket, user_id, role)
        async with self.lock:
            if len(self.clients) >= MAX_CLIENTS_PER_ROOM:
                await websocket.close(code=CLOSE_ROOM_FULL)
                return
            self.clients[websocket] = client
        try:
            await websocket.accept(subprotocol=COLLAB_SUBPROTOCOL)
            await self._send(client, create_sync_message(self.doc))  # ask for what the client has
            for other in list(self.clients.values()):  # who is already here
                if other is not client and other.awareness_message:
                    await self._send(client, other.awareness_message)
            while True:
                message = await websocket.receive()
                if message["type"] == "websocket.disconnect":
                    break
                data = message.get("bytes")
                if data is None:
                    continue  # the protocol is binary only
                if len(data) > MAX_MESSAGE_BYTES:
                    await websocket.close(code=CLOSE_BAD_MESSAGE)
                    break
                if not data:
                    continue
                try:
                    async with self.lock:
                        await self._on_message(client, data)
                except (RuntimeError, IndexError, ValueError):
                    await websocket.close(code=CLOSE_BAD_MESSAGE)
                    break
        except WebSocketDisconnect:
            pass  # the client went away; the finally block below cleans up
        finally:
            # Shielded: a cancelled handler must still leave the room, or the paper stays "live" for good.
            with anyio.move_on_after(CLEANUP_TIMEOUT_SEC, shield=True):
                async with self.lock:
                    self.clients.pop(websocket, None)
                    if client.awareness:
                        await self._broadcast(None, _awareness_removal(client.awareness))

    async def disconnect_user(self, user_id: uuid.UUID, code: int = CLOSE_FORBIDDEN) -> None:
        for client in list(self.clients.values()):
            if client.user_id == user_id:
                with contextlib.suppress(Exception):
                    await client.websocket.close(code=code)


_rooms: dict[uuid.UUID, CollabRoom] = {}
_rooms_locks: dict[int, asyncio.Lock] = {}


def _rooms_lock() -> asyncio.Lock:
    """One lock per event loop (a lock is tied to the loop it first waits on)."""
    return _rooms_locks.setdefault(id(asyncio.get_running_loop()), asyncio.Lock())


def is_live(paper_id: uuid.UUID) -> bool:
    """A room with people in it: the paper's text is owned by live editing right now."""
    room = _rooms.get(paper_id)
    return bool(room and room.clients)


async def serve_collab(websocket: WebSocket, paper_id: uuid.UUID, user_id: uuid.UUID, role: Role) -> None:
    async with _rooms_lock():
        room = _rooms.get(paper_id)
        if room is None:
            room = CollabRoom(paper_id)
            try:
                await room.load()
            except LookupError:
                await websocket.close(code=CLOSE_NOT_FOUND)
                return
            _rooms[paper_id] = room
    try:
        await room.serve(websocket, user_id, role)
    finally:
        with anyio.move_on_after(CLEANUP_TIMEOUT_SEC, shield=True):  # the last one out saves, even when cancelled
            async with _rooms_lock():
                if not room.clients and _rooms.get(paper_id) is room:
                    del _rooms[paper_id]
                    await room.flush()


async def disconnect_user(paper_id: uuid.UUID, user_id: uuid.UUID) -> None:
    """Close a collaborator's live sockets on this paper (after removal or a role change)."""
    room = _rooms.get(paper_id)
    if room is not None:
        await room.disconnect_user(user_id)


def reset_rooms() -> None:
    """Test helper."""
    _rooms.clear()
    _rooms_locks.clear()
