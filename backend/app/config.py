"""
Application settings loaded from environment variables (or a .env file).
Uses pydantic-settings v2 — all values are validated at startup.
"""

from __future__ import annotations

from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        # Load from backend/.env if present; silently skip if missing.
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # ── Application ──────────────────────────────────────────────────────────
    app_env: str = Field(default="development", pattern=r"^(development|staging|production)$")
    app_debug: bool = Field(default=True)
    app_version: str = Field(default="0.1.0")
    secret_key: str = Field(default="change-me-in-production")

    # ── CORS ─────────────────────────────────────────────────────────────────
    # Stored as a raw comma-separated string from the env file.
    # pydantic-settings v2 tries to JSON-decode list fields from .env, which
    # fails for plain comma-separated values. We store it as str and expose
    # the parsed list via a property.
    cors_origins_raw: str = Field(
        default="http://localhost:3000",
        alias="cors_origins",
        validation_alias="cors_origins",
    )

    @property
    def cors_origins(self) -> list[str]:
        return [o.strip() for o in self.cors_origins_raw.split(",") if o.strip()]

    # ── Database (stubbed — Phase 2) ─────────────────────────────────────────
    database_url: str = Field(
        default="postgresql+asyncpg://recoveriq:recoveriq@localhost:5432/recoveriq"
    )

    # ── Demo mode (Phase 4) ──────────────────────────────────────────────────
    demo_mode: bool = Field(default=True)

    # ── Razorpay UPI QR Integration ──────────────────────────────────────────
    razorpay_key_id: str = Field(default="")
    razorpay_key_secret: str = Field(default="")
    razorpay_webhook_secret: str = Field(default="")
    razorpay_api_base_url: str = Field(default="https://api.razorpay.com/v1")
    razorpay_qr_ttl_seconds: int = Field(default=1800, ge=60, le=86400)


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return a cached Settings instance. Import and call this everywhere."""
    return Settings()
