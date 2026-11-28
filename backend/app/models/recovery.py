"""
RecoveryCase, RecoveryAction, CaseTimelineEvent.

Rules enforced here:
- One case per transaction (UNIQUE on transaction_id).
- Recovery actions have a UNIQUE idempotency_key to prevent duplicate gateway submissions.
- Action gating flags (can_approve, can_execute, can_stop) are set by the backend only.
- Money = BIGINT paise.
"""
from __future__ import annotations

from datetime import datetime

from sqlalchemy import (
    BigInteger, Boolean, DateTime, ForeignKey,
    Index, Integer, JSON, String, Text, UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, _utcnow, new_uuid


class RecoveryCase(Base, TimestampMixin):
    __tablename__ = "recovery_cases"
    __table_args__ = (
        # One case per transaction — enforced at DB level.
        UniqueConstraint("transaction_id", name="uq_recovery_cases_transaction"),
        Index("ix_recovery_cases_merchant_status_priority", "merchant_id", "status", "priority"),
        Index("ix_recovery_cases_merchant_created", "merchant_id", "created_at"),
        Index("ix_recovery_cases_customer", "customer_id"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    merchant_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("merchants.id", ondelete="CASCADE"), nullable=False
    )
    transaction_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("transactions.id", ondelete="RESTRICT"), nullable=False
    )
    customer_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("customers.id", ondelete="RESTRICT"), nullable=False
    )

    # Money — BIGINT paise.
    amount_paise: Mapped[int] = mapped_column(BigInteger, nullable=False)
    expected_recovery_paise: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)

    failure_category: Mapped[str] = mapped_column(String(64), nullable=False)
    failure_category_label: Mapped[str] = mapped_column(String(128), nullable=False)

    # ML probability 0-100 (integer — no floats).
    ml_probability: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    priority: Mapped[str] = mapped_column(
        String(16), nullable=False, default="medium"
    )  # critical | high | medium | low
    risk_category: Mapped[str] = mapped_column(
        String(16), nullable=False, default="medium"
    )  # high | medium | low
    status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="open"
    )  # open | approved | executing | recovered | failed | stopped | ineligible

    # AI diagnosis — stored as JSON; never includes raw chain-of-thought.
    diagnosis: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    # Policy eligibility snapshot at time of last policy check.
    policy_eligibility: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    # Action gating — set by backend logic only; the UI reads these.
    can_approve: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    can_execute: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    can_stop: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    # Relationships
    merchant: Mapped = relationship("Merchant", back_populates="recovery_cases")
    transaction: Mapped = relationship("Transaction", back_populates="recovery_case")
    customer: Mapped = relationship("Customer")
    actions: Mapped[list[RecoveryAction]] = relationship(
        "RecoveryAction", back_populates="case",
        cascade="all, delete-orphan", order_by="RecoveryAction.created_at"
    )
    timeline: Mapped[list[CaseTimelineEvent]] = relationship(
        "CaseTimelineEvent", back_populates="case",
        cascade="all, delete-orphan", order_by="CaseTimelineEvent.occurred_at"
    )


class RecoveryAction(Base):
    """
    One recorded action against a recovery case.
    idempotency_key is UNIQUE — prevents duplicate gateway submissions.
    """
    __tablename__ = "recovery_actions"
    __table_args__ = (
        UniqueConstraint("idempotency_key", name="uq_recovery_actions_idempotency"),
        Index("ix_recovery_actions_case_id", "case_id"),
        Index("ix_recovery_actions_created_at", "created_at"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    case_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("recovery_cases.id", ondelete="CASCADE"), nullable=False
    )
    # analyse | approve | execute | stop
    action_type: Mapped[str] = mapped_column(String(32), nullable=False)
    actor: Mapped[str] = mapped_column(String(128), nullable=False)
    # success | dry_run | error | rejected
    outcome: Mapped[str] = mapped_column(String(32), nullable=False)
    dry_run: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    # Prevents duplicate gateway submissions.
    idempotency_key: Mapped[str | None] = mapped_column(String(128), unique=True, nullable=True)
    # Flexible metadata (gateway response, error details, etc.)
    metadata_: Mapped[dict] = mapped_column("metadata", JSON, default=dict, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, nullable=False
    )

    case: Mapped[RecoveryCase] = relationship("RecoveryCase", back_populates="actions")


class CaseTimelineEvent(Base):
    """
    Immutable append-only timeline for a recovery case.
    No UPDATE or DELETE operations should be issued against this table.
    """
    __tablename__ = "case_timeline_events"
    __table_args__ = (
        Index("ix_case_timeline_case_id", "case_id"),
        Index("ix_case_timeline_occurred_at", "occurred_at"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    case_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("recovery_cases.id", ondelete="CASCADE"), nullable=False
    )
    # case_opened | ai_analysis | ai_recommendation | policy_check | ...
    kind: Mapped[str] = mapped_column(String(64), nullable=False)
    label: Mapped[str] = mapped_column(String(255), nullable=False)
    detail: Mapped[str | None] = mapped_column(Text, nullable=True)
    actor: Mapped[str] = mapped_column(String(128), nullable=False)
    # ai | policy | gateway | human
    actor_kind: Mapped[str] = mapped_column(String(16), nullable=False)
    # Money in paise for verified_capture events — BIGINT.
    amount_paise: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    occurred_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, nullable=False
    )

    case: Mapped[RecoveryCase] = relationship("RecoveryCase", back_populates="timeline")
