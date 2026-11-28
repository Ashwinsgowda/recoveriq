"""
Invoice, InvoicePaymentRecord, InvoiceReminder, InvoicePromise.

Key invariant: paid_amount_paise is NEVER updated by the frontend or arbitrarily
by API callers. It is recomputed from the sum of verified InvoicePaymentRecords
by backend logic only. The reference column on InvoicePaymentRecord is UNIQUE
to prevent double-recording a payment.
"""
from __future__ import annotations

from datetime import date, datetime

from sqlalchemy import (
    BigInteger, Boolean, Date, DateTime, ForeignKey,
    Index, JSON, String, Text, UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, _utcnow, new_uuid


class Invoice(Base, TimestampMixin):
    __tablename__ = "invoices"
    __table_args__ = (
        UniqueConstraint("merchant_id", "invoice_number", name="uq_invoices_merchant_number"),
        Index("ix_invoices_merchant_status_due", "merchant_id", "status", "due_date"),
        Index("ix_invoices_customer", "customer_id"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    merchant_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("merchants.id", ondelete="CASCADE"), nullable=False
    )
    customer_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("customers.id", ondelete="RESTRICT"), nullable=False
    )
    # Human-readable invoice number, unique per merchant.
    invoice_number: Mapped[str] = mapped_column(String(64), nullable=False)

    # Money — BIGINT paise.
    total_amount_paise: Mapped[int] = mapped_column(BigInteger, nullable=False)
    # Sum of verified InvoicePaymentRecords — updated by backend only.
    paid_amount_paise: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)

    due_date: Mapped[date] = mapped_column(Date, nullable=False)
    issued_date: Mapped[date] = mapped_column(Date, nullable=False)

    # days_overdue is computed by backend at query time — not stored.
    # draft | sent | partial | overdue | paid | disputed | void
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="draft")
    # current | 1_30 | 31_60 | 61_90 | 90_plus — recomputed by backend.
    aging_bucket: Mapped[str] = mapped_column(String(16), nullable=False, default="current")

    # Line items stored as JSON (simple list of {description, amount_paise}).
    line_items: Mapped[list] = mapped_column(JSON, default=list, nullable=False)

    # Data source
    data_source: Mapped[str] = mapped_column(String(32), default="demo", nullable=False)

    # Backend gating flags.
    can_send_reminder: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    can_record_promise: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    can_mark_resolved: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    # Relationships
    merchant: Mapped = relationship("Merchant", back_populates="invoices")
    customer: Mapped = relationship("Customer", back_populates="invoices")
    payment_records: Mapped[list[InvoicePaymentRecord]] = relationship(
        "InvoicePaymentRecord", back_populates="invoice",
        cascade="all, delete-orphan", order_by="InvoicePaymentRecord.received_at"
    )
    reminders: Mapped[list[InvoiceReminder]] = relationship(
        "InvoiceReminder", back_populates="invoice",
        cascade="all, delete-orphan", order_by="InvoiceReminder.sent_at"
    )
    promises: Mapped[list[InvoicePromise]] = relationship(
        "InvoicePromise", back_populates="invoice",
        cascade="all, delete-orphan", order_by="InvoicePromise.promised_date"
    )


class InvoicePaymentRecord(Base):
    """
    One verified payment applied to an invoice.
    reference is UNIQUE — prevents double-recording the same bank transaction.
    paid_amount_paise on Invoice is recomputed from the sum of these records.
    """
    __tablename__ = "invoice_payment_records"
    __table_args__ = (
        # Prevents double-recording a payment with the same UTR/reference.
        UniqueConstraint("reference", name="uq_invoice_payment_reference"),
        Index("ix_inv_payment_invoice_id", "invoice_id"),
        Index("ix_inv_payment_received_at", "received_at"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    invoice_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("invoices.id", ondelete="CASCADE"), nullable=False
    )
    # Money — BIGINT paise.
    amount_paise: Mapped[int] = mapped_column(BigInteger, nullable=False)
    # bank_transfer | upi | cheque | neft | rtgs | manual
    method: Mapped[str] = mapped_column(String(64), nullable=False)
    # UTR, cheque number, etc. — UNIQUE to prevent duplicate recording.
    reference: Mapped[str] = mapped_column(String(128), nullable=False)
    received_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    # When the backend / bank confirmed this payment.
    verified_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    recorded_by: Mapped[str] = mapped_column(String(128), nullable=False)
    # demo | razorpay_test | razorpay_live | manual
    data_source: Mapped[str] = mapped_column(String(32), default="manual", nullable=False)

    invoice: Mapped[Invoice] = relationship("Invoice", back_populates="payment_records")


class InvoiceReminder(Base):
    __tablename__ = "invoice_reminders"
    __table_args__ = (
        Index("ix_inv_reminders_invoice_id", "invoice_id"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    invoice_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("invoices.id", ondelete="CASCADE"), nullable=False
    )
    channel: Mapped[str] = mapped_column(String(32), nullable=False)
    subject: Mapped[str] = mapped_column(String(255), nullable=False)
    body: Mapped[str | None] = mapped_column(Text, nullable=True)
    sent_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    # sent | delivered | opened | clicked | failed
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="sent")
    sent_by: Mapped[str] = mapped_column(String(128), nullable=False)
    template_id: Mapped[str | None] = mapped_column(String(128), nullable=True)

    invoice: Mapped[Invoice] = relationship("Invoice", back_populates="reminders")


class InvoicePromise(Base):
    __tablename__ = "invoice_promises"
    __table_args__ = (
        Index("ix_inv_promises_invoice_id", "invoice_id"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    invoice_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("invoices.id", ondelete="CASCADE"), nullable=False
    )
    promised_date: Mapped[date] = mapped_column(Date, nullable=False)
    # Money — BIGINT paise.
    amount_paise: Mapped[int] = mapped_column(BigInteger, nullable=False)
    # promised | kept | broken | partial
    promise_status: Mapped[str] = mapped_column(String(32), nullable=False, default="promised")
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)
    recorded_by: Mapped[str] = mapped_column(String(128), nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    invoice: Mapped[Invoice] = relationship("Invoice", back_populates="promises")
