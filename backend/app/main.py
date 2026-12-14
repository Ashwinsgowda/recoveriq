"""
RecoverIQ FastAPI application — entry point.

Phase 1: app factory, CORS middleware, /health endpoint.
Subsequent phases will register additional routers here.
"""

from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.routers import (
    agents, analytics, audit, auth, dashboard, health,
    ml as ml_router,
    payments_qr,
    receivables, recovery,
    settings as settings_router,
    subscriptions, transactions,
)

settings = get_settings()


def create_app() -> FastAPI:
    app = FastAPI(
        title="RecoverIQ API",
        description=(
            "AI-powered Revenue Recovery and Orchestration Platform for merchants. "
            "All amounts are integer paise (1 INR = 100 paise)."
        ),
        version=settings.app_version,
        # Disable docs in production so internal schemas are not exposed.
        docs_url="/docs" if settings.app_env != "production" else None,
        redoc_url="/redoc" if settings.app_env != "production" else None,
        openapi_url="/openapi.json" if settings.app_env != "production" else None,
    )

    # ── CORS ─────────────────────────────────────────────────────────────────
    # Allow the Next.js dev server (and any other configured origins) to call
    # the API. Credentials are not needed in Phase 1.
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "Authorization", "X-Request-ID", "X-Merchant-Code"],
    )

    # ── Routers ──────────────────────────────────────────────────────────────
    app.include_router(health.router)
    app.include_router(auth.router)
    app.include_router(dashboard.router)
    app.include_router(transactions.router)
    app.include_router(recovery.router)
    app.include_router(subscriptions.router)
    app.include_router(receivables.router)
    app.include_router(agents.router)
    app.include_router(analytics.router)
    app.include_router(audit.router)
    app.include_router(settings_router.router)
    app.include_router(ml_router.router)
    app.include_router(payments_qr.router)

    return app


# uvicorn imports this module-level `app` object.
app = create_app()
