"""
Subscription schemas.
Maps to frontend: types/subscriptions.ts → /api/subscriptions
"""
from __future__ import annotations

from datetime import date, datetime
from enum import Enum
from typing import Optional

from pydantic import Field

from app.schemas.common import CamelModel, Paginated, Paise


# ── Enums ─────────────────────────────────────────────────────────────────────

class SubscriptionStatus(str, Enum):
    active    = "active"
    past_due  = "past_due"
    paused    = "paused"
    cancelled = "cancelled"
    trialing  = "trialing"
    unpaid    = "unpaid"


class SubscriptionRecoveryStatus(str, Enum):
    not_applicable  = "not_applicable"
    open            = "open"
    analysing       = "analysing"
    retry_scheduled = "retry_scheduled"
    reminder_sent   = "reminder_sent"
    recovered       = "recovered"
    failed          = "failed"
    stopped         = "stopped"


class BillingInterval(str, Enum):
    monthly     = "monthly"
    quarterly   = "quarterly"
    half_yearly = "half_yearly"
    yearly      = "yearly"


class FailedRenewalReason(str, Enum):
    insufficient_funds = "insufficient_funds"
    expired_card       = "expired_card"
    network_error      = "network_error"
    card_declined      = "card_declined"
    emandate_revoked   = "emandate_revoked"
    bank_blocked       = "bank_blocked"


class CommunicationChannel(str, Enum):
    email    = "email"
    sms      = "sms"
    whatsapp = "whatsapp"
    in_app   = "in_app"


class CommunicationStatus(str, Enum):
    sent      = "sent"
    delivered = "delivered"
    opened    = "opened"
    clicked   = "clicked"
    failed    = "failed"


class SubActionKind(str, Enum):
    analyse_renewal  = "analyse_renewal"
    schedule_retry   = "schedule_retry"
    send_reminder    = "send_reminder"
    stop_recovery    = "stop_recovery"


class SubActionOutcome(str, Enum):
    success  = "success"
    dry_run  = "dry_run"
    error    = "error"
    rejected = "rejected"


class RecoveryActionKind(str, Enum):
    ai_analysis        = "ai_analysis"
    retry_scheduled    = "retry_scheduled"
    reminder_sent      = "reminder_sent"
    recovery_stopped   = "recovery_stopped"
    recovery_succeeded = "recovery_succeeded"


class SubActorKind(str, Enum):
    ai      = "ai"
    policy  = "policy"
    human   = "human"
    gateway = "gateway"


# ── Sub-schemas ───────────────────────────────────────────────────────────────

class BillingHistoryOut(CamelModel):
    """Matches frontend BillingHistoryEntry."""
    id: str
    date: date
    amount_paise: Paise
    status: str   # paid | failed | pending | refunded
    invoice_id: Optional[str] = None
    failure_reason: Optional[FailedRenewalReason] = None


class FailedRenewalEventOut(CamelModel):
    """Matches frontend FailedRenewalEvent."""
    id: str
    date: date
    amount_paise: Paise
    reason: FailedRenewalReason
    reason_label: str
    retry_number: int = Field(ge=1)
    gateway_code: Optional[str] = None


class SubRecoveryActionOut(CamelModel):
    """Matches frontend RecoveryAction (subscription variant)."""
    id: str
    kind: RecoveryActionKind
    label: str
    detail: Optional[str] = None
    actor_kind: SubActorKind
    actor: str
    timestamp: datetime
    is_demo_action: bool


class SubscriptionCommunicationOut(CamelModel):
    """Matches frontend CustomerCommunication."""
    id: str
    channel: CommunicationChannel
    subject: str
    sent_at: datetime
    status: CommunicationStatus
    template_id: Optional[str] = None


# ── KPIs ─────────────────────────────────────────────────────────────────────

class SubscriptionKpis(CamelModel):
    """Matches frontend SubscriptionKpis."""
    active_count: int = Field(ge=0)
    failed_renewals_count: int = Field(ge=0)
    revenue_at_risk_paise: Paise
    # Verified captures only — retries and messages excluded.
    recovered_renewals_count: int = Field(ge=0)
    recovered_revenue_paise: Paise


# ── Response schemas ──────────────────────────────────────────────────────────

class SubscriptionOut(CamelModel):
    """
    Full subscription detail.
    Matches frontend Subscription exactly.
    """
    id: str
    customer_id: str
    customer_name: str
    customer_email: str
    plan_name: str
    plan_description: str
    interval: BillingInterval
    amount_paise: Paise
    status: SubscriptionStatus
    recovery_status: SubscriptionRecoveryStatus
    next_billing_date: Optional[date] = None
    started_at: datetime
    retry_count: int = Field(ge=0)
    max_retries: int = Field(ge=1)
    failed_renewal_reason: Optional[FailedRenewalReason] = None
    failed_renewal_reason_label: Optional[str] = None
    billing_history: list[BillingHistoryOut] = []
    failed_renewal_events: list[FailedRenewalEventOut] = []
    recovery_actions: list[SubRecoveryActionOut] = []
    communications: list[SubscriptionCommunicationOut] = []
    # Backend gating flags — UI reads these.
    can_analyse: bool
    can_schedule_retry: bool
    can_send_reminder: bool
    can_stop_recovery: bool
    data_source: str = "demo"


class SubscriptionListItemOut(CamelModel):
    """Lightweight row for the subscriptions table."""
    id: str
    customer_id: str
    customer_name: str
    plan_name: str
    interval: BillingInterval
    amount_paise: Paise
    next_billing_date: Optional[date] = None
    status: SubscriptionStatus
    recovery_status: SubscriptionRecoveryStatus
    retry_count: int = Field(ge=0)
    max_retries: int = Field(ge=1)
    failed_renewal_reason: Optional[FailedRenewalReason] = None
    can_analyse: bool
    can_schedule_retry: bool
    can_send_reminder: bool
    can_stop_recovery: bool


SubscriptionPageOut = Paginated[SubscriptionListItemOut]


class SubscriptionPageWithKpisOut(CamelModel):
    """Full subscriptions page response (table + KPIs)."""
    kpis: SubscriptionKpis
    page: SubscriptionPageOut


# ── Action request / response ─────────────────────────────────────────────────

class SubActionRequest(CamelModel):
    """POST /api/subscriptions/{id}/action request body."""
    action: SubActionKind


class SubActionResponse(CamelModel):
    """Matches frontend SubActionResult."""
    outcome: SubActionOutcome
    message: str
    error_code: Optional[str] = None


# ── Query params ─────────────────────────────────────────────────────────────

class SubscriptionQuery(CamelModel):
    """GET /api/subscriptions query parameters."""
    search: str = ""
    status: Optional[SubscriptionStatus] = None
    recovery_status: Optional[SubscriptionRecoveryStatus] = Field(default=None, alias="recoveryStatus")
    interval: Optional[BillingInterval] = None
    page: int = Field(default=1, ge=1)
    page_size: int = Field(default=20, ge=1, le=100, alias="pageSize")
    sort_by: str = Field(default="nextBilling", alias="sortBy")
    sort_dir: str = Field(default="asc", alias="sortDir", pattern=r"^(asc|desc)$")
