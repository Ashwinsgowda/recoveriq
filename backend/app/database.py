"""
Database engine, session factory, and FastAPI dependency.

Uses SQLAlchemy 2.x synchronous engine for Phase 2.
Phase 3+ can migrate to async (asyncpg) when routers are ready.

PostgreSQL is the primary target. SQLite is supported for tests only —
pass a sqlite:// URL and it works without a running server.
"""
from __future__ import annotations

from collections.abc import Generator

from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker

from app.config import get_settings

_settings = get_settings()

# SQLite: enforce foreign keys (disabled by default in SQLite).
def _set_sqlite_pragma(dbapi_conn, _connection_record):  # noqa: ANN001
    cursor = dbapi_conn.cursor()
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.close()


def build_engine(database_url: str | None = None):
    url = database_url or _settings.database_url
    # asyncpg and psycopg2 URLs cannot be used with the sync psycopg3 engine; normalise.
    if url.startswith("postgresql+asyncpg://"):
        url = url.replace("postgresql+asyncpg://", "postgresql+psycopg://", 1)
    if url.startswith("postgresql+psycopg2://"):
        url = url.replace("postgresql+psycopg2://", "postgresql+psycopg://", 1)
    # Bare postgresql:// also maps to psycopg3.
    if url.startswith("postgresql://"):
        url = url.replace("postgresql://", "postgresql+psycopg://", 1)
    kwargs: dict = {}
    if url.startswith("sqlite"):
        kwargs["connect_args"] = {"check_same_thread": False}
    engine = create_engine(url, echo=_settings.app_debug, **kwargs)
    if url.startswith("sqlite"):
        event.listen(engine, "connect", _set_sqlite_pragma)
    return engine


# Module-level engine — used by the app at runtime.
# Tests override this by calling build_engine() with a SQLite URL.
engine = build_engine()

SessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)

_DATABASE_READY = True


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency that yields a DB session and closes it after the request."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
