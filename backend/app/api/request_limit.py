"""Slows down one visitor who sends far more requests than a person can (estimates and camera pulse).

The counts are kept in this process's memory, so nothing has to be installed. That makes the limit approximate: every
server instance counts for itself and forgets its counts when it restarts. It stops a runaway page or a simple flood,
not a determined attack. The optional features with stored data keep their shared Redis limits (services/shared.py).
"""
import time

from starlette.requests import Request
from starlette.responses import JSONResponse

from backend.app.services.shared import anonymous_id, digest

WINDOW = 60.0
LIMITS = {"/api/v1/predict": 120, "/api/v1/pulse": 60}  # a minute; a class may share one address
MOST_VISITORS = 10_000

_counts: dict[str, tuple[float, int]] = {}


def reset() -> None:
    _counts.clear()


def seconds_to_wait(key: str, maximum: int, now: float) -> int:
    """0 when this request may pass, otherwise the seconds until the visitor's minute is over."""
    started, count = _counts.get(key, (now, 0))
    if now - started >= WINDOW:
        started, count = now, 0
    if count >= maximum:
        return max(1, int(started + WINDOW - now) + 1)
    if key not in _counts and len(_counts) >= MOST_VISITORS:
        for old in [k for k, (begun, _) in _counts.items() if now - begun >= WINDOW] or list(_counts):
            del _counts[old]
    _counts[key] = (started, count + 1)
    return 0


class RequestLimit:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        route = next((r for r in LIMITS if scope.get("path", "").startswith(r)), None)
        if scope["type"] != "http" or scope["method"] != "POST" or route is None:
            return await self.app(scope, receive, send)
        # Only a hash of the address is kept, and only until its minute is over or the memory is needed.
        wait = seconds_to_wait(f"{route}:{digest(anonymous_id(Request(scope)))}", LIMITS[route], time.monotonic())
        if wait:
            return await JSONResponse({"detail": "Too many requests. Please wait a minute and try again."}, status_code=429,
                                      headers={"Retry-After": str(wait), "Cache-Control": "no-store"})(scope, receive, send)
        await self.app(scope, receive, send)
