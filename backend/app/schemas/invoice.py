"""
Receivables / Invoice schemas.
Maps to frontend: types/receivables.ts → /api/invoices
"""
from __future__ import annotations

from datetime import date, datetime
from enum import Enum
from typing import Optional

from pydantic import Field

from app.schemas.common import CamelModel, DataSource, Paginated, Paise


# ── Enums ─────────────────────────────────────────────────────────────────────

class InvoiceStatus(str, Enum):
    draft    = "draft"
    sent     = "sent"
    partial  = "partial"
    overdue  = "overdue"
    paid     = "paid"      # ONLY after verified payment record
    disputed = "disputed"
    void     = "void"


class AgingBucket(str, Enum):
    current  = "current"
    days_1_30  = "1_30"
    days_31_60 = "31_60"
    days_61_90 = "61_90"
    days_90_plus = "90_plus"


class ReminderChannel(str, Enum):
    email    = "email"
    sms      = "sms"
    whatsapp = "whatsapp"


class ReminderStatus(str, Enum):
    sent      = "sent"
    delivered = "delivered"
    opened    = "opened"
    clicked   = "clicked"
    failed    = "failed"


class PromiseStatus(str, Enum):
    promised = "promised"
    kept     = "kept"
    broken   = "broken"
    partial  = "partial"


# ── Sub-schemas ───────────────────────────────────────────────────────────────

class LineItem(CamelModel):
    description: str
    amount_paise: Paise


class PaymentRecordOut(CamelModel):
    """
    Matches frontend PaymentRecord.
    paid_amount_paise on Invoice is the sum of these records — never set directly.
    """
    id: str
    date: datetime       # received_at
    amount_paise: Paise
    method: str
    reference: str       # UTR, cheque number — unique across all records
    verified_at: datetime
    recorded_by: str
    data_source: DataSource


class InvoiceReminderOut(CamelModel):
    """Matches frontend ReminderRecord."""
    id: str
    channel: ReminderChannel
    sent_at: datetime
    status: ReminderStatus
    subject: str
    body: Optional[str] = None
    sent_by: str
    template_id: Optional[str] = None


class InvoicePromiseOut(CamelModel):
    """Matches frontend PromiseToPay."""
    id: str
    promised_date: date
    amount_paise: Paise
    status: PromiseStatus
    recorded_at: datetime
    recorded_by: str
    notes: Optional[str] = None


# ── KPIs ─────────────────────────────────────────────────────────────────────

class ReceivablesKpis(CamelModel):
    """Matches frontend ReceivablesKpis."""
    total_outstanding_paise: Paise
    overdue_amount_paise: Paise
    due_this_week_paise: Paise
    # Sum of verified payment records this month only.
    collected_paise: Paise
    overdue_count: int = Field(ge=0)
    invoice_count: int = Field(ge=0)


# ── Response schemas ──────────────────────────────────────────────────────────

class InvoiceOut(CamelModel):
    """
    Full invoice detail.
    Matches frontend Invoice exactly.
    paid_amount_paise is the backend-computed sum of verified PaymentRecords.
    """
    id: str
    invoice_number: str
    customer_id: str
    customer_name: str
    customer_email: str
    customer_phone: Optional[str] = None
    total_amount_paise: Paise
    # Computed by backend from verified PaymentRecords — never set by frontend.
    paid_amount_paise: Paise
    balance_paise: Paise
    due_date: date
    issued_date: date
    days_overdue: int = Field(ge=0)
    aging_bucket: AgingBucket
    status: InvoiceStatus
    line_items: list[LineItem] = []
    payment_records: list[PaymentRecordOut] = []
    reminders: list[InvoiceReminderOut] = []
    promises_to_pay: list[InvoicePromiseOut] = []
    data_source: DataSource
    # Backend gating flags.
    can_send_reminder: bool
    can_record_promise: bool
    can_mark_resolved: bool


class InvoiceListItemOut(CamelModel):
    """Lightweight row for the invoices table."""
    id: str
    invoice_number: str
    customer_id: str
    customer_name: str
    total_amount_paise: Paise
    paid_amount_paise: Paise
    balance_paise: Paise
    due_date: date
    days_overdue: int = Field(ge=0)
    aging_bucket: AgingBucket
    status: InvoiceStatus
    can_send_reminder: bool
    can_record_promise: bool
    can_mark_resolved: bool


InvoicePageOut = Paginated[InvoiceListItemOut]


class InvoicePageWithKpisOut(CamelModel):
    """Full receivables page response (table + KPIs)."""
    kpis: ReceivablesKpis
    page: InvoicePageOut


# ── Action request schemas ────────────────────────────────────────────────────

class SendReminderRequest(CamelModel):
    """
    POST /api/invoices/{id}/remind request body.
    Matches frontend SendReminderPayload.
    """
    channel: ReminderChannel
    subject: str = Field(min_length=1, max_length=255)
    body: str = Field(min_length=1)


class RecordPromiseRequest(CamelModel):
    """
    POST /api/invoices/{id}/promise request body.
    Matches frontend RecordPromisePayload.
    """
    promised_date: date
    amount_paise: Paise
    notes: Optional[str] = None


class ReceivablesActionOutcome(str, Enum):
    success  = "success"
    dry_run  = "dry_run"
    error    = "error"
    rejected = "rejected"


class ReceivablesActionResponse(CamelModel):
    """Matches frontend ReceivablesActionResult."""
    outcome: ReceivablesActionOutcome
    message: str
    error_code: Optional[str] = None


# ── Query params ─────────────────────────────────────────────────────────────

class InvoiceQuery(CamelModel):
    """GET /api/invoices query parameters."""
    search: str = ""
    status: Optional[InvoiceStatus] = None
    aging: Optional[AgingBucket] = None
    page: int = Field(default=1, ge=1)
    page_size: int = Field(default=20, ge=1, le=100, alias="pageSize")
    sort_by: str = Field(default="dueDate", alias="sortBy")
    sort_dir: str = Field(default="asc", alias="sortDir", pattern=r"^(asc|desc)$")
