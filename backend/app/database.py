"""
Database engine, session factory, and FastAPI dependency.

Uses SQLAlchemy 2.x synchronous engine for Phase 2+.
PostgreSQL is the primary target. SQLite is supported for tests and local
development when PostgreSQL / psycopg is unavailable.
"""
from __future__ import annotations

import logging
from collections.abc import Generator

from sqlalchemy import Engine, create_engine, event
from sqlalchemy.orm import Session, sessionmaker

from app.config import get_settings

logger = logging.getLogger(__name__)

_FALLBACK_SQLITE_URL = "sqlite:///./recoveriq.db"


# SQLite: enforce foreign keys (disabled by default in SQLite).
def _set_sqlite_pragma(dbapi_conn, _connection_record):  # noqa: ANN001
    cursor = dbapi_conn.cursor()
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.close()


def normalize_database_url(url: str) -> str:
    """Normalise async/legacy driver prefixes to sync SQLAlchemy URLs."""
    if url.startswith("postgres://"):
        return url.replace("postgres://", "postgresql+psycopg://", 1)
    if url.startswith("postgresql+asyncpg://"):
        return url.replace("postgresql+asyncpg://", "postgresql+psycopg://", 1)
    if url.startswith("postgresql+psycopg2://"):
        return url.replace("postgresql+psycopg2://", "postgresql+psycopg://", 1)
    if url.startswith("postgresql://"):
        return url.replace("postgresql://", "postgresql+psycopg://", 1)
    if url.startswith("sqlite+aiosqlite://"):
        return url.replace("sqlite+aiosqlite://", "sqlite://", 1)
    return url


def _create_sync_engine(url: str, echo: bool) -> Engine:
    kwargs: dict = {}
    if url.startswith("sqlite"):
        kwargs["connect_args"] = {"check_same_thread": False}
    eng = create_engine(url, echo=echo, **kwargs)
    if url.startswith("sqlite"):
        event.listen(eng, "connect", _set_sqlite_pragma)
    return eng


def build_engine(database_url: str | None = None) -> Engine:
    settings = get_settings()
    url = normalize_database_url(database_url or settings.database_url)
    try:
        return _create_sync_engine(url, echo=settings.app_debug)
    except ImportError as exc:
        # On locked-down Windows hosts where psycopg's native DLL is blocked
        # (e.g. Application Control), fall back to SQLite only in dev demo mode
        # when no explicit database_url argument was passed.
        if (
            database_url is None
            and settings.app_env == "development"
            and settings.demo_mode
            and url.startswith("postgresql")
        ):
            logger.warning(
                "PostgreSQL driver unavailable (%s); falling back to %s for local development.",
                exc,
                _FALLBACK_SQLITE_URL,
            )
            return _create_sync_engine(_FALLBACK_SQLITE_URL, echo=settings.app_debug)
        raise


_engine: Engine | None = None
_session_factory: sessionmaker[Session] | None = None


def get_engine() -> Engine:
    """Lazily create and cache the module-level SQLAlchemy engine."""
    global _engine
    if _engine is None:
        _engine = build_engine()
    return _engine


def get_session_factory() -> sessionmaker[Session]:
    """Lazily create and cache the module-level sessionmaker."""
    global _session_factory
    if _session_factory is None:
        _session_factory = sessionmaker(
            bind=get_engine(), autocommit=False, autoflush=False
        )
    return _session_factory


def SessionLocal() -> Session:
    """Return a new DB session using the lazily initialized session factory."""
    return get_session_factory()()


def __getattr__(name: str) -> object:
    if name == "engine":
        return get_engine()
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")


_DATABASE_READY = True


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency that yields a DB session and closes it after the request."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
