"""
GET /health — liveness and readiness check.

Returns a structured response including real database connectivity status.
"""

from __future__ import annotations

import time
from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field
from sqlalchemy import text

from app.config import get_settings
from app.database import SessionLocal

router = APIRouter(tags=["health"])

_START_TIME = time.time()


class DatabaseStatus(BaseModel):
    connected: bool
    note: str


class HealthResponse(BaseModel):
    status: Literal["ok", "degraded", "down"] = "ok"
    version: str
    env: str
    demo_mode: bool
    uptime_seconds: float = Field(description="Seconds since process start")
    database: DatabaseStatus


@router.get(
    "/health",
    response_model=HealthResponse,
    summary="Liveness and readiness check",
)
def health_check() -> HealthResponse:
    settings = get_settings()
    uptime = round(time.time() - _START_TIME, 2)

    # Real DB connectivity check.
    db = None
    try:
        db = SessionLocal()
        db.execute(text("SELECT 1"))
        db_status = DatabaseStatus(connected=True, note="OK")
        overall = "ok"
    except Exception as exc:  # noqa: BLE001
        db_status = DatabaseStatus(connected=False, note=str(exc)[:200])
        overall = "degraded"
    finally:
        if db is not None:
            db.close()

    return HealthResponse(
        status=overall,
        version=settings.app_version,
        env=settings.app_env,
        demo_mode=settings.demo_mode,
        uptime_seconds=uptime,
        database=db_status,
    )
