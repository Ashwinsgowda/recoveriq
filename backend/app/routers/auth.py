"""
Authentication endpoints:
- POST /api/auth/login — exchange credentials for a signed HS256 JWT + role profile
- GET  /api/auth/me    — inspect authenticated user & role
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from app.schemas.common import ErrorResponse
from app.services.auth_service import (
    AuthContext,
    authenticate_user,
    get_current_auth,
    issue_access_token,
)

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


class LoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=160)
    password: str = Field(min_length=1, max_length=160)


class AuthUserOut(BaseModel):
    email: str
    name: str
    role: str
    merchant_code: str


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int = 43200
    user: AuthUserOut


@router.post(
    "/login",
    response_model=LoginResponse,
    summary="Sign in and receive a role-scoped JWT token",
    responses={401: {"model": ErrorResponse}},
)
def login(req: LoginRequest) -> LoginResponse:
    user = authenticate_user(req.email, req.password)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"error": {"code": "INVALID_CREDENTIALS", "message": "Invalid email or password."}},
        )
    token = issue_access_token(user)
    return LoginResponse(
        access_token=token,
        user=AuthUserOut(
            email=user.email,
            name=user.name,
            role=user.role,
            merchant_code=user.merchant_code,
        ),
    )


@router.get(
    "/me",
    response_model=AuthUserOut,
    summary="Return currently authenticated user and role",
    responses={401: {"model": ErrorResponse}},
)
def me(auth: AuthContext = Depends(get_current_auth)) -> AuthUserOut:
    return AuthUserOut(
        email=auth.email,
        name=auth.name,
        role=auth.role,
        merchant_code=auth.merchant_code,
    )
