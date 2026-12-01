from src.services.rate_window import RateLimitedError, SlidingWindow


def test_sliding_window_counts_per_key(monkeypatch):
    now = [100.0]
    monkeypatch.setattr("src.services.rate_window.time.monotonic", lambda: now[0])
    window = SlidingWindow(limit=2, window_sec=60.0)
    window.check("a")
    window.check("a")
    window.check("b")  # another user is counted apart
    try:
        window.check("a")
        raise AssertionError("third call within the window should be refused")
    except RateLimitedError:
        pass
    now[0] += 61  # the window slides
    window.check("a")
