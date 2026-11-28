"""
Shared SQLAlchemy declarative base and common column helpers.
All models inherit from Base.
"""
from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy import DateTime, String
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Base(DeclarativeBase):
    """Project-wide declarative base."""
    # Allow bare (non-Mapped[]) relationship annotations for back-references
    # that use string-based forward refs — avoids MappedAnnotationError.
    __allow_unmapped__ = True


class TimestampMixin:
    """Adds created_at / updated_at to any model."""

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=_utcnow,
        nullable=False,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=_utcnow,
        onupdate=_utcnow,
        nullable=False,
    )


def new_uuid() -> str:
    return str(uuid.uuid4())
