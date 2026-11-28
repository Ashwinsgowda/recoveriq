"""
Transaction schemas.
Maps to frontend: types/transactions.ts → GET /api/transactions, GET /api/transactions/{id}
"""
from __future__ import annotations

from datetime import datetime
from enum import Enum
from typing import Optional

from pydantic import Field

from app.schemas.common import CamelModel, FailureCategory, Paginated, Paise, PaymentMethod


# ── Enums ─────────────────────────────────────────────────────────────────────

class TransactionStatus(str, Enum):
    captured  = "captured"
    failed    = "failed"
    pending   = "pending"
    refunded  = "refunded"
    cancelled = "cancelled"


class TransactionEventType(str, Enum):
    created   = "created"
    authorized = "authorized"
    captured  = "captured"
    failed    = "failed"
    refunded  = "refunded"
    cancelled = "cancelled"
    retry     = "retry"
    message   = "message"
    diagnosis = "diagnosis"
    recovered = "recovered"


class RetryOutcome(str, Enum):
    success = "success"
    failed  = "failed"
    pending = "pending"


# ── Sub-schemas ───────────────────────────────────────────────────────────────

class TransactionEventOut(CamelModel):
    """Matches frontend TransactionEvent."""
    id: str
    type: TransactionEventType
    label: str
    description: Optional[str] = None
    timestamp: datetime
    actor: str


class RetryAttemptOut(CamelModel):
    """Matches frontend RetryAttempt."""
    id: str
    timestamp: datetime
    method: str   # "retry" | "message"
    outcome: RetryOutcome
    actor: str


# ── Response schemas ──────────────────────────────────────────────────────────

class TransactionOut(CamelModel):
    """
    Full transaction detail.
    Matches frontend Transaction.
    """
    id: str
    customer_id: str
    customer_name: str
    customer_email: str
    amount_paise: Paise
    payment_method: PaymentMethod
    status: TransactionStatus
    failure_reason: Optional[FailureCategory] = None
    created_at: datetime
    events: list[TransactionEventOut] = []
    retry_history: list[RetryAttemptOut] = []
    recovery_eligible: bool = False
    recovery_ineligible_reason: Optional[str] = None
    recovery_case_id: Optional[str] = None


class TransactionListItemOut(CamelModel):
    """
    Lightweight transaction row for the table.
    Excludes events and retry history to keep list responses small.
    """
    id: str
    customer_id: str
    customer_name: str
    customer_email: str
    amount_paise: Paise
    payment_method: PaymentMethod
    status: TransactionStatus
    failure_reason: Optional[FailureCategory] = None
    created_at: datetime
    recovery_eligible: bool = False
    recovery_case_id: Optional[str] = None


# Paginated list alias
TransactionPageOut = Paginated[TransactionListItemOut]


# ── Query params ─────────────────────────────────────────────────────────────

class TransactionQuery(CamelModel):
    """
    GET /api/transactions query parameters.
    Matches frontend TransactionFilters.
    """
    search: str = ""
    status: Optional[TransactionStatus] = None
    method: Optional[PaymentMethod] = None
    failure: Optional[FailureCategory] = None
    from_date: str = Field(default="", alias="from")
    to_date: str = Field(default="", alias="to")
    page: int = Field(default=1, ge=1)
    page_size: int = Field(default=20, ge=1, le=100, alias="pageSize")
    sort_by: str = Field(default="createdAt", alias="sortBy")
    sort_dir: str = Field(default="desc", alias="sortDir", pattern=r"^(asc|desc)$")
