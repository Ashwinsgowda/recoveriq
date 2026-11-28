"""Customer — belongs to a Merchant. external_id is unique per merchant."""
from __future__ import annotations

from sqlalchemy import Boolean, ForeignKey, Index, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, new_uuid


class Customer(Base, TimestampMixin):
    __tablename__ = "customers"
    __table_args__ = (
        # One external_id per merchant (Razorpay customer ID or internal ID).
        UniqueConstraint("merchant_id", "external_id", name="uq_customers_merchant_external"),
        Index("ix_customers_merchant_id", "merchant_id"),
        Index("ix_customers_email", "email"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    merchant_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("merchants.id", ondelete="CASCADE"), nullable=False
    )
    # Razorpay customer ID (cust_XXXXXXXXXXXXXXX) or internal slug.
    external_id: Mapped[str] = mapped_column(String(128), nullable=False)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    email: Mapped[str] = mapped_column(String(255), nullable=False)
    phone: Mapped[str | None] = mapped_column(String(32), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    # Relationships
    merchant: Mapped = relationship("Merchant", back_populates="customers")
    transactions: Mapped[list] = relationship("Transaction", back_populates="customer")
    subscriptions: Mapped[list] = relationship("Subscription", back_populates="customer")
    invoices: Mapped[list] = relationship("Invoice", back_populates="customer")
