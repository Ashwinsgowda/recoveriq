"""
AuditLog — immutable append-only event record.
No UPDATE or DELETE operations should ever be issued against this table.
merchant_id is nullable for system-level events not tied to a merchant.
"""
from __future__ import annotations

from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Index, JSON, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, _utcnow, new_uuid


class AuditLog(Base):
    __tablename__ = "audit_logs"
    __table_args__ = (
        Index("ix_audit_logs_merchant_occurred", "merchant_id", "occurred_at"),
        Index("ix_audit_logs_event_type", "event_type"),
        Index("ix_audit_logs_result", "result"),
        Index("ix_audit_logs_actor_id", "actor_id"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    # Nullable — system-level events may not belong to a merchant.
    merchant_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("merchants.id", ondelete="SET NULL"), nullable=True
    )

    # Actor
    # user | agent | system | webhook
    actor_kind: Mapped[str] = mapped_column(String(32), nullable=False)
    actor_id: Mapped[str] = mapped_column(String(128), nullable=False)
    actor_name: Mapped[str] = mapped_column(String(255), nullable=False)

    # Event classification
    # payment_state_change | ai_analysis | policy_decision | approval |
    # recovery_execution | webhook_processing | reconciliation | setting_change | user_action
    event_type: Mapped[str] = mapped_column(String(64), nullable=False)

    # Optional reference IDs — stored as strings.
    case_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    transaction_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    action_id: Mapped[str | None] = mapped_column(String(36), nullable=True)

    # success | failure | pending | skipped | error
    result: Mapped[str] = mapped_column(String(32), nullable=False)
    summary: Mapped[str] = mapped_column(Text, nullable=False)

    # Flexible metadata (gateway codes, diff snapshots, etc.)
    metadata_: Mapped[dict] = mapped_column("metadata", JSON, default=dict, nullable=False)

    duration_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)

    # demo | razorpay_test | razorpay_live
    data_source: Mapped[str] = mapped_column(String(32), default="demo", nullable=False)

    occurred_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, nullable=False
    )

    merchant: Mapped = relationship("Merchant", back_populates="audit_logs")
