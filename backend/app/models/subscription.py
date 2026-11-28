"""
Subscription, SubscriptionBillingHistory, FailedRenewalEvent, SubscriptionCommunication.
Money = BIGINT paise. Financial execution is backend-only.
"""
from __future__ import annotations

from datetime import date, datetime

from sqlalchemy import (
    BigInteger, Boolean, Date, DateTime, ForeignKey,
    Index, Integer, String, Text, UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, _utcnow, new_uuid


class Subscription(Base, TimestampMixin):
    __tablename__ = "subscriptions"
    __table_args__ = (
        Index("ix_subscriptions_merchant_status_billing", "merchant_id", "status", "next_billing_date"),
        Index("ix_subscriptions_customer", "customer_id"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    merchant_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("merchants.id", ondelete="CASCADE"), nullable=False
    )
    customer_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("customers.id", ondelete="RESTRICT"), nullable=False
    )
    # Razorpay subscription ID or internal slug.
    external_id: Mapped[str | None] = mapped_column(String(128), nullable=True)

    plan_name: Mapped[str] = mapped_column(String(255), nullable=False)
    plan_description: Mapped[str | None] = mapped_column(Text, nullable=True)
    # monthly | quarterly | half_yearly | yearly
    interval: Mapped[str] = mapped_column(String(32), nullable=False)
    # Money — BIGINT paise per billing cycle.
    amount_paise: Mapped[int] = mapped_column(BigInteger, nullable=False)

    # active | past_due | paused | cancelled | trialing | unpaid
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="active")
    # not_applicable | open | analysing | retry_scheduled | reminder_sent | recovered | failed | stopped
    recovery_status: Mapped[str] = mapped_column(String(32), nullable=False, default="not_applicable")

    next_billing_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)

    retry_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    max_retries: Mapped[int] = mapped_column(Integer, default=3, nullable=False)

    failed_renewal_reason: Mapped[str | None] = mapped_column(String(64), nullable=True)
    failed_renewal_reason_label: Mapped[str | None] = mapped_column(String(128), nullable=True)

    # Backend gating flags — the UI reads these; it never decides itself.
    can_analyse: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    can_schedule_retry: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    can_send_reminder: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    can_stop_recovery: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    # Data-source clarity
    data_source: Mapped[str] = mapped_column(String(32), default="demo", nullable=False)

    # Relationships
    merchant: Mapped = relationship("Merchant", back_populates="subscriptions")
    customer: Mapped = relationship("Customer", back_populates="subscriptions")
    billing_history: Mapped[list[SubscriptionBillingHistory]] = relationship(
        "SubscriptionBillingHistory", back_populates="subscription",
        cascade="all, delete-orphan", order_by="SubscriptionBillingHistory.billed_at"
    )
    failed_renewal_events: Mapped[list[FailedRenewalEvent]] = relationship(
        "FailedRenewalEvent", back_populates="subscription",
        cascade="all, delete-orphan", order_by="FailedRenewalEvent.event_date"
    )
    communications: Mapped[list[SubscriptionCommunication]] = relationship(
        "SubscriptionCommunication", back_populates="subscription",
        cascade="all, delete-orphan", order_by="SubscriptionCommunication.sent_at"
    )


class SubscriptionBillingHistory(Base):
    __tablename__ = "subscription_billing_history"
    __table_args__ = (
        Index("ix_sub_billing_subscription_id", "subscription_id"),
        Index("ix_sub_billing_billed_at", "billed_at"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    subscription_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("subscriptions.id", ondelete="CASCADE"), nullable=False
    )
    billed_at: Mapped[date] = mapped_column(Date, nullable=False)
    # Money — BIGINT paise.
    amount_paise: Mapped[int] = mapped_column(BigInteger, nullable=False)
    # paid | failed | pending | refunded
    status: Mapped[str] = mapped_column(String(32), nullable=False)
    failure_reason: Mapped[str | None] = mapped_column(String(64), nullable=True)
    invoice_id: Mapped[str | None] = mapped_column(String(36), nullable=True)

    subscription: Mapped[Subscription] = relationship("Subscription", back_populates="billing_history")


class FailedRenewalEvent(Base):
    """Distinct from billing history — records each individual renewal failure."""
    __tablename__ = "failed_renewal_events"
    __table_args__ = (
        Index("ix_failed_renewal_subscription_id", "subscription_id"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    subscription_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("subscriptions.id", ondelete="CASCADE"), nullable=False
    )
    event_date: Mapped[date] = mapped_column(Date, nullable=False)
    # Money — BIGINT paise.
    amount_paise: Mapped[int] = mapped_column(BigInteger, nullable=False)
    reason: Mapped[str] = mapped_column(String(64), nullable=False)
    reason_label: Mapped[str] = mapped_column(String(128), nullable=False)
    # 1-based attempt number.
    retry_number: Mapped[int] = mapped_column(Integer, nullable=False)
    gateway_code: Mapped[str | None] = mapped_column(String(64), nullable=True)

    subscription: Mapped[Subscription] = relationship("Subscription", back_populates="failed_renewal_events")


class SubscriptionCommunication(Base):
    __tablename__ = "subscription_communications"
    __table_args__ = (
        Index("ix_sub_comm_subscription_id", "subscription_id"),
        Index("ix_sub_comm_sent_at", "sent_at"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    subscription_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("subscriptions.id", ondelete="CASCADE"), nullable=False
    )
    # email | sms | whatsapp | in_app
    channel: Mapped[str] = mapped_column(String(32), nullable=False)
    subject: Mapped[str] = mapped_column(String(255), nullable=False)
    sent_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    # sent | delivered | opened | clicked | failed
    comm_status: Mapped[str] = mapped_column(String(32), nullable=False, default="sent")
    template_id: Mapped[str | None] = mapped_column(String(128), nullable=True)

    subscription: Mapped[Subscription] = relationship("Subscription", back_populates="communications")
