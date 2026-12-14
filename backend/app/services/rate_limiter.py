"""
Sliding-window rate limiter for money-moving and customer-messaging endpoints.
"""
from __future__ import annotations

from collections import defaultdict, deque
import threading
import time
from typing import Callable

from fastapi import Depends, HTTPException, status

from app.services.auth_service import AuthContext, get_current_auth


class SlidingWindowRateLimiter:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._events: dict[str, deque[float]] = defaultdict(deque)

    def check(self, key: str, limit: int, window_seconds: int) -> None:
        now = time.monotonic()
        cutoff = now - window_seconds
        with self._lock:
            q = self._events[key]
            while q and q[0] <= cutoff:
                q.popleft()
            if len(q) >= limit:
                retry_after = max(1, int(window_seconds - (now - q[0])))
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail={
                        "error": {
                            "code": "RATE_LIMITED",
                            "message": (
                                f"Action rate limit exceeded ({limit} requests per {window_seconds}s). "
                                f"Retry in {retry_after}s."
                            ),
                        }
                    },
                    headers={"Retry-After": str(retry_after)},
                )
            q.append(now)

    def reset(self) -> None:
        with self._lock:
            self._events.clear()


rate_limiter = SlidingWindowRateLimiter()


def enforce_rate_limit(bucket: str, limit: int, window_seconds: int = 60) -> Callable[..., None]:
    """FastAPI dependency bounding how often recovery / QR / messaging actions fire."""
    def _dep(auth: AuthContext = Depends(get_current_auth)) -> None:
        key = f"{bucket}:{auth.merchant_code}:{auth.email}"
        rate_limiter.check(key, limit=limit, window_seconds=window_seconds)

    return _dep
