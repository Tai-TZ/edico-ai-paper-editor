"""Per-IP and per-address limits on the sign-in and sign-up routes.

They stop password guessing, guessing the 6-digit sign-up code, and using Edico to flood someone's
inbox. The limits are per process: with several instances each counts separately, which still
bounds an attacker by the instance count.
"""

from __future__ import annotations

from fastapi import HTTPException, Request

from src.services.rate_window import RateLimitedError, SlidingWindow

TOO_MANY = "Too many attempts. Wait a few minutes and try again."

# kind -> (per client IP, per e-mail address)
_LIMITS: dict[str, tuple[SlidingWindow, SlidingWindow | None]] = {
    "login": (SlidingWindow(30, 60.0), SlidingWindow(10, 300.0)),
    "signup_code": (SlidingWindow(10, 600.0), SlidingWindow(5, 3600.0)),
    "signup_verify": (SlidingWindow(30, 60.0), SlidingWindow(15, 900.0)),
    "forgot_password": (SlidingWindow(10, 600.0), SlidingWindow(3, 900.0)),
    "reset_password": (SlidingWindow(20, 600.0), None),
}


def client_ip(request: Request) -> str:
    """Rightmost X-Forwarded-For hop (appended by the platform proxy); the leftmost is client-set."""
    forwarded = request.headers.get("x-forwarded-for", "")
    hops = [hop.strip() for hop in forwarded.split(",") if hop.strip()]
    if hops:
        return hops[-1]
    return request.client.host if request.client and request.client.host else "unknown"


def enforce_auth_limit(kind: str, request: Request, email: str | None = None) -> None:
    per_ip, per_email = _LIMITS[kind]
    try:
        per_ip.check(client_ip(request))
        if per_email is not None and email:
            per_email.check(email.strip().lower())
    except RateLimitedError as exc:
        raise HTTPException(status_code=429, detail=TOO_MANY) from exc


def reset_auth_limits() -> None:
    for per_ip, per_email in _LIMITS.values():
        per_ip.reset()
        if per_email is not None:
            per_email.reset()
