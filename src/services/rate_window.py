"""A per-key sliding-window limit for routes that call outside services on the user's behalf."""

from __future__ import annotations

import threading
import time


class RateLimitedError(Exception):
    """The key made ``limit`` calls within the last ``window_sec`` seconds."""


class SlidingWindow:
    def __init__(self, limit: int, window_sec: float) -> None:
        self.limit = limit
        self.window_sec = window_sec
        self._lock = threading.Lock()
        self._calls: dict[str, list[float]] = {}

    def check(self, key: str) -> None:
        """Count one call for ``key``; raise :class:`RateLimitedError` when it is over the limit."""
        now = time.monotonic()
        with self._lock:
            recent = [t for t in self._calls.get(key, ()) if now - t < self.window_sec]
            if len(recent) >= self.limit:
                self._calls[key] = recent
                raise RateLimitedError(key)
            recent.append(now)
            self._calls[key] = recent
            if len(self._calls) > 10_000:  # drop idle keys so the map cannot grow without bound
                self._calls = {k: v for k, v in self._calls.items() if v and now - v[-1] < self.window_sec}

    def reset(self) -> None:
        with self._lock:
            self._calls.clear()
