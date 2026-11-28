"""
Transaction and TransactionEvent.

Money = BIGINT paise. Never float.
idempotency_key prevents duplicate payment submissions.
external_id (Razorpay payment ID) is unique per merchant.
"""
from __future__ import annotations

from datetime import datetime

from sqlalchemy import (
    BigInteger, Boolean, DateTime, ForeignKey,
    Index, String, Text, UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, _utcnow, new_uuid


class Transaction(Base, TimestampMixin):
    __tablename__ = "transactions"
    __table_args__ = (
        UniqueConstraint("merchant_id", "external_id", name="uq_transactions_merchant_external"),
        UniqueConstraint("idempotency_key", name="uq_transactions_idempotency"),
        # Dashboard date-range + status queries
        Index("ix_transactions_merchant_status_created", "merchant_id", "status", "created_at"),
        Index("ix_transactions_merchant_created", "merchant_id", "created_at"),
        Index("ix_transactions_customer", "customer_id"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    merchant_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("merchants.id", ondelete="CASCADE"), nullable=False
    )
    customer_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("customers.id", ondelete="RESTRICT"), nullable=False
    )
    # Razorpay payment ID (pay_XXXXXXXXXXXXXXX) or internal reference.
    external_id: Mapped[str | None] = mapped_column(String(128), nullable=True)
    # Prevents duplicate submissions to the payment gateway.
    idempotency_key: Mapped[str | None] = mapped_column(String(128), nullable=True)

    # Money — BIGINT paise, never float.
    amount_paise: Mapped[int] = mapped_column(BigInteger, nullable=False)

    payment_method: Mapped[str] = mapped_column(
        String(32), nullable=False
    )  # card | upi | netbanking | wallet | emandate

    status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="pending"
    )  # captured | failed | pending | refunded | cancelled

    failure_reason: Mapped[str | None] = mapped_column(
        String(64), nullable=True
    )  # insufficient_funds | expired_card | network_error | ...

    recovery_eligible: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    recovery_ineligible_reason: Mapped[str | None] = mapped_column(String(255), nullable=True)

    # Relationships
    merchant: Mapped = relationship("Merchant", back_populates="transactions")
    customer: Mapped = relationship("Customer", back_populates="transactions")
    events: Mapped[list[TransactionEvent]] = relationship(
        "TransactionEvent", back_populates="transaction",
        cascade="all, delete-orphan", order_by="TransactionEvent.occurred_at"
    )
    recovery_case: Mapped = relationship(
        "RecoveryCase", back_populates="transaction", uselist=False
    )


class TransactionEvent(Base):
    """
    Immutable append-only timeline for a transaction.
    No UPDATE or DELETE operations should be issued against this table.
    """
    __tablename__ = "transaction_events"
    __table_args__ = (
        Index("ix_tx_events_transaction_id", "transaction_id"),
        Index("ix_tx_events_occurred_at", "occurred_at"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    transaction_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("transactions.id", ondelete="CASCADE"), nullable=False
    )
    event_type: Mapped[str] = mapped_column(
        String(32), nullable=False
    )  # created | authorized | captured | failed | refunded | cancelled | retry | message | diagnosis | recovered
    label: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    actor: Mapped[str] = mapped_column(String(128), nullable=False)
    occurred_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, nullable=False
    )

    transaction: Mapped[Transaction] = relationship("Transaction", back_populates="events")
