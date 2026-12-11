"""
Pydantic v2 schemas for Razorpay UPI QR Code payments and webhooks.
All monetary amounts are integer paise (1 INR = 100 paise).
"""
from __future__ import annotations

from datetime import datetime
from enum import Enum
from typing import Optional

from pydantic import BaseModel, Field, field_validator


class QrPaymentStatus(str, Enum):
    QR_GENERATED = "QR_GENERATED"
    PENDING      = "PENDING"
    PAID         = "PAID"
    FAILED       = "FAILED"
    EXPIRED      = "EXPIRED"


class GenerateQrRequest(BaseModel):
    """POST /api/v1/payments/qr/generate request body."""

    transaction_id: str = Field(min_length=1, max_length=64)
    amount: int = Field(description="Payment amount in integer paise (must be > 0)")
    recovery_case_id: Optional[str] = Field(default=None, max_length=64)

    @field_validator("amount", mode="before")
    @classmethod
    def validate_integer_paise(cls, value: object) -> int:
        if isinstance(value, bool) or isinstance(value, float):
            raise ValueError("amount must be an integer in paise, not float or bool")
        if isinstance(value, str):
            raise ValueError("amount must be an integer in paise")
        if not isinstance(value, int):
            raise ValueError("amount must be an integer in paise")
        if value <= 0:
            raise ValueError("amount must be greater than 0 paise")
        return value


class QrPaymentResponse(BaseModel):
    """Response for QR generation and status endpoints."""

    qr_code_id: str
    razorpay_qr_id: str
    razorpay_payment_id: Optional[str] = None
    transaction_id: str
    recovery_case_id: Optional[str] = None
    customer_name: str
    qr_image_url: Optional[str] = None
    image_content: Optional[str] = None
    short_url: Optional[str] = None
    amount: int = Field(ge=0)
    currency: str = "INR"
    status: QrPaymentStatus
    transaction_status: str
    recovery_case_status: Optional[str] = None
    webhook_status: str
    failure_reason: Optional[str] = None
    created_at: datetime
    expires_at: Optional[datetime] = None
    paid_at: Optional[datetime] = None


class WebhookAckResponse(BaseModel):
    """Response for POST /api/v1/webhooks/razorpay."""

    status: str
    event: str
    message: str
    qr_code_id: Optional[str] = None
    payment_id: Optional[str] = None
