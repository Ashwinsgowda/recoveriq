"""
Authentication & Role-Based Access Control (RBAC) service.

Issues and verifies HMAC-SHA256 signed JWT tokens (HS256) using Python stdlib
and binds each request to an authenticated user, role (`viewer` < `operator` < `admin`),
and merchant scope.
"""
from __future__ import annotations

import base64
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import json
from typing import Literal

from fastapi import Depends, Header, HTTPException, status

from app.config import get_settings

Role = Literal["viewer", "operator", "admin"]

ROLE_RANK: dict[str, int] = {
    "viewer": 1,
    "operator": 2,
    "admin": 3,
}


@dataclass(frozen=True)
class UserAccount:
    email: str
    password: str
    name: str
    role: Role
    merchant_code: str


@dataclass(frozen=True)
class AuthContext:
    email: str
    name: str
    role: Role
    merchant_code: str


# Demo/local RBAC accounts with distinct role permissions.
DEFAULT_USERS: dict[str, UserAccount] = {
    "admin@recoveriq.com": UserAccount(
        email="admin@recoveriq.com",
        password="recoveriq-admin",
        name="Alex Morgan",
        role="admin",
        merchant_code="MID-DEMO-001",
    ),
    "operator@recoveriq.com": UserAccount(
        email="operator@recoveriq.com",
        password="recoveriq-ops",
        name="Priya Nair",
        role="operator",
        merchant_code="MID-DEMO-001",
    ),
    "viewer@recoveriq.com": UserAccount(
        email="viewer@recoveriq.com",
        password="recoveriq-view",
        name="Rohan Verma",
        role="viewer",
        merchant_code="MID-DEMO-001",
    ),
}


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(segment: str) -> bytes:
    pad = "=" * ((4 - len(segment) % 4) % 4)
    return base64.urlsafe_b64decode(segment + pad)


def authenticate_user(email: str, password: str) -> UserAccount | None:
    acc = DEFAULT_USERS.get(email.strip().lower())
    if acc is None:
        return None
    if not hmac.compare_digest(acc.password, password):
        return None
    return acc


def issue_access_token(user: UserAccount, ttl_seconds: int = 43200) -> str:
    settings = get_settings()
    now = int(datetime.now(timezone.utc).timestamp())
    header = {"alg": "HS256", "typ": "JWT"}
    payload = {
        "sub": user.email,
        "name": user.name,
        "role": user.role,
        "merchant_code": user.merchant_code,
        "iat": now,
        "exp": now + ttl_seconds,
    }
    h_b64 = _b64url_encode(json.dumps(header, separators=(",", ":")).encode("utf-8"))
    p_b64 = _b64url_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    signing_input = f"{h_b64}.{p_b64}".encode("ascii")
    sig = hmac.new(settings.secret_key.encode("utf-8"), signing_input, hashlib.sha256).digest()
    return f"{h_b64}.{p_b64}.{_b64url_encode(sig)}"


def verify_access_token(token: str) -> AuthContext:
    settings = get_settings()
    parts = token.strip().split(".")
    if len(parts) != 3:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"error": {"code": "UNAUTHORIZED", "message": "Invalid authentication token."}},
            headers={"WWW-Authenticate": "Bearer"},
        )
    h_b64, p_b64, s_b64 = parts
    signing_input = f"{h_b64}.{p_b64}".encode("ascii")
    expected_sig = hmac.new(
        settings.secret_key.encode("utf-8"), signing_input, hashlib.sha256
    ).digest()
    try:
        actual_sig = _b64url_decode(s_b64)
    except Exception:
        actual_sig = b""

    if not hmac.compare_digest(expected_sig, actual_sig):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"error": {"code": "UNAUTHORIZED", "message": "Invalid token signature."}},
            headers={"WWW-Authenticate": "Bearer"},
        )

    try:
        payload = json.loads(_b64url_decode(p_b64).decode("utf-8"))
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"error": {"code": "UNAUTHORIZED", "message": "Malformed token payload."}},
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    now = int(datetime.now(timezone.utc).timestamp())
    if int(payload.get("exp", 0)) < now:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"error": {"code": "TOKEN_EXPIRED", "message": "Session expired. Please sign in again."}},
            headers={"WWW-Authenticate": "Bearer"},
        )

    role = payload.get("role", "viewer")
    if role not in ROLE_RANK:
        role = "viewer"

    return AuthContext(
        email=str(payload.get("sub", "")),
        name=str(payload.get("name", "User")),
        role=role,  # type: ignore[arg-type]
        merchant_code=str(payload.get("merchant_code", "MID-DEMO-001")),
    )


def get_current_auth(
    authorization: str | None = Header(default=None, alias="Authorization"),
) -> AuthContext:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"error": {"code": "UNAUTHORIZED", "message": "Authentication required. Sign in to obtain a Bearer token."}},
            headers={"WWW-Authenticate": "Bearer"},
        )
    token = authorization.split(" ", 1)[1].strip()
    return verify_access_token(token)


def require_role(min_role: Role):
    """FastAPI dependency enforcing minimum RBAC role (`viewer` < `operator` < `admin`)."""
    def _dep(auth: AuthContext = Depends(get_current_auth)) -> AuthContext:
        if ROLE_RANK.get(auth.role, 0) < ROLE_RANK[min_role]:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={
                    "error": {
                        "code": "FORBIDDEN",
                        "message": f"Role '{auth.role}' lacks permission (requires '{min_role}').",
                    }
                },
            )
        return auth

    return _dep
