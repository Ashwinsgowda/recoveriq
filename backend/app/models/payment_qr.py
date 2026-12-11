"""
Razorpay UPI QR payment tracking and webhook idempotency models.

Reuses existing Merchant, Transaction, RecoveryCase, and AuditLog tables
for ledger/recovery/audit state. Never stores API secrets or raw sensitive PII.
"""
from __future__ import annotations

from datetime import datetime

from sqlalchemy import (
    BigInteger, DateTime, ForeignKey, Index, JSON, String, Text, UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, _utcnow, new_uuid


class PaymentQrCode(Base, TimestampMixin):
    """Tracks a generated Razorpay single-use UPI QR code for a transaction."""

    __tablename__ = "payment_qr_codes"
    __table_args__ = (
        UniqueConstraint("razorpay_qr_id", name="uq_payment_qr_razorpay_qr_id"),
        UniqueConstraint("razorpay_payment_id", name="uq_payment_qr_razorpay_payment_id"),
        Index("ix_payment_qr_merchant_tx", "merchant_id", "transaction_id"),
        Index("ix_payment_qr_merchant_status", "merchant_id", "status"),
        Index("ix_payment_qr_transaction_id", "transaction_id"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    merchant_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("merchants.id", ondelete="CASCADE"), nullable=False
    )
    transaction_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("transactions.id", ondelete="RESTRICT"), nullable=False
    )
    recovery_case_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("recovery_cases.id", ondelete="SET NULL"), nullable=True
    )

    razorpay_qr_id: Mapped[str] = mapped_column(String(64), nullable=False)
    razorpay_payment_id: Mapped[str | None] = mapped_column(String(64), nullable=True)

    # Money — BIGINT paise.
    amount_paise: Mapped[int] = mapped_column(BigInteger, nullable=False)
    currency: Mapped[str] = mapped_column(String(3), default="INR", nullable=False)

    # QR_GENERATED | PENDING | PAID | FAILED | EXPIRED
    status: Mapped[str] = mapped_column(String(32), default="QR_GENERATED", nullable=False)

    qr_image_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    image_content: Mapped[str | None] = mapped_column(Text, nullable=True)
    short_url: Mapped[str | None] = mapped_column(String(512), nullable=True)
    description: Mapped[str] = mapped_column(
        String(255), default="RecoverIQ payment recovery", nullable=False
    )

    close_by: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    # pending | processed | duplicate | failed
    webhook_status: Mapped[str] = mapped_column(String(32), default="pending", nullable=False)
    last_webhook_event: Mapped[str | None] = mapped_column(String(64), nullable=True)
    failure_reason: Mapped[str | None] = mapped_column(String(255), nullable=True)

    # Sanitized non-secret metadata snapshot.
    gateway_metadata: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)

    merchant: Mapped = relationship("Merchant")
    transaction: Mapped = relationship("Transaction")
    recovery_case: Mapped = relationship("RecoveryCase")


class RazorpayWebhookEvent(Base):
    """Idempotency ledger for processed Razorpay webhook deliveries."""

    __tablename__ = "razorpay_webhook_events"
    __table_args__ = (
        UniqueConstraint("dedup_key", name="uq_razorpay_webhook_dedup"),
        Index("ix_rzp_webhook_qr_id", "razorpay_qr_id"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    merchant_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("merchants.id", ondelete="SET NULL"), nullable=True
    )
    dedup_key: Mapped[str] = mapped_column(String(191), nullable=False)
    event_type: Mapped[str] = mapped_column(String(64), nullable=False)
    razorpay_qr_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    razorpay_payment_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    # processed | duplicate | rejected | ignored | failed
    processing_status: Mapped[str] = mapped_column(String(32), nullable=False)
    received_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, nullable=False
    )
