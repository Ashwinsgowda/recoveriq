"""
Merchant (tenant root) and MerchantSettings (1-to-1).

One Merchant owns all data. merchant_id is a FK on every other table.
MerchantSettings is never serialised with API secrets or full credentials.
"""
from __future__ import annotations

from datetime import datetime

from sqlalchemy import (
    BigInteger, Boolean, DateTime, ForeignKey, Integer,
    JSON, String, UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, _utcnow, new_uuid


class Merchant(Base, TimestampMixin):
    __tablename__ = "merchants"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    merchant_code: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    business_name: Mapped[str] = mapped_column(String(255), nullable=False)
    contact_email: Mapped[str] = mapped_column(String(255), nullable=False)
    contact_phone: Mapped[str | None] = mapped_column(String(32), nullable=True)
    timezone: Mapped[str] = mapped_column(String(64), default="Asia/Kolkata", nullable=False)
    # Always INR for RecoverIQ v1; stored for future multi-currency.
    currency: Mapped[str] = mapped_column(String(3), default="INR", nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    # Relationships
    settings: Mapped[MerchantSettings | None] = relationship(
        "MerchantSettings", back_populates="merchant", uselist=False, cascade="all, delete-orphan"
    )
    customers: Mapped[list] = relationship("Customer", back_populates="merchant")
    transactions: Mapped[list] = relationship("Transaction", back_populates="merchant")
    recovery_cases: Mapped[list] = relationship("RecoveryCase", back_populates="merchant")
    subscriptions: Mapped[list] = relationship("Subscription", back_populates="merchant")
    invoices: Mapped[list] = relationship("Invoice", back_populates="merchant")
    agent_activities: Mapped[list] = relationship("AgentActivity", back_populates="merchant")
    audit_logs: Mapped[list] = relationship("AuditLog", back_populates="merchant")


class MerchantSettings(Base):
    """
    One-to-one with Merchant. Stores recovery policy, retry limits, consent rules,
    and notification preferences. API secrets are NEVER stored here.
    """
    __tablename__ = "merchant_settings"

    merchant_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("merchants.id", ondelete="CASCADE"),
        primary_key=True,
        nullable=False,
    )

    # ── Retry policy ──
    max_retries: Mapped[int] = mapped_column(Integer, default=3, nullable=False)
    cooldown_minutes: Mapped[int] = mapped_column(Integer, default=60, nullable=False)
    respect_payment_method_limits: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    skip_weekends: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    allowed_hours_start: Mapped[int] = mapped_column(Integer, default=8, nullable=False)
    allowed_hours_end: Mapped[int] = mapped_column(Integer, default=22, nullable=False)
    # Money in paise — BIGINT
    require_approval_above_paise: Mapped[int] = mapped_column(BigInteger, default=5_000_000, nullable=False)

    # ── Recovery policy ──
    enable_auto_analysis: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    # Requires backend authorization before saving — audited.
    enable_auto_approval: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    min_probability_threshold: Mapped[int] = mapped_column(Integer, default=60, nullable=False)
    min_amount_paise: Mapped[int] = mapped_column(BigInteger, default=100_00, nullable=False)
    max_concurrent_cases: Mapped[int] = mapped_column(Integer, default=50, nullable=False)

    # ── Notification + consent (stored as JSON for flexibility) ──
    notification_channels: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    consent_settings: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)

    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False
    )

    merchant: Mapped[Merchant] = relationship("Merchant", back_populates="settings")
