"""
Overview / Dashboard schemas.
Maps to frontend: types/dashboard.ts → GET /api/dashboard
"""
from __future__ import annotations

from datetime import datetime
from enum import Enum
from typing import Optional

from pydantic import Field

from app.schemas.common import CamelModel, Paise


# ── Enums (match frontend literals exactly) ──────────────────────────────────

class DashboardFailureReason(str, Enum):
    insufficient_funds = "insufficient_funds"
    expired_card       = "expired_card"
    network_error      = "network_error"
    fraud_block        = "fraud_block"
    card_declined      = "card_declined"
    incorrect_cvv      = "incorrect_cvv"


class RecoveryOutcome(str, Enum):
    recovered    = "recovered"
    in_progress  = "in_progress"
    failed_final = "failed_final"
    written_off  = "written_off"


class ActivityType(str, Enum):
    payment_failure   = "payment_failure"
    ai_diagnosis      = "ai_diagnosis"
    approval          = "approval"
    recovery_attempt  = "recovery_attempt"
    verified_capture  = "verified_capture"


# ── KPIs ─────────────────────────────────────────────────────────────────────

class DashboardKpis(CamelModel):
    """Matches frontend DashboardKpis."""
    total_transaction_value_paise: Paise
    total_transactions_count: int = Field(ge=0)
    revenue_at_risk_paise: Paise
    # Verified successful payment captures ONLY — retries and messages excluded.
    verified_recovered_revenue_paise: Paise
    recovery_rate: float = Field(ge=0.0, le=100.0, description="Verified recovered / revenue at risk, 0–100")
    active_recovery_cases: int = Field(ge=0)
    failed_payments_count: int = Field(ge=0)


# ── Charts ───────────────────────────────────────────────────────────────────

class RecoveryTrendPoint(CamelModel):
    """One data point on the recovery trend line chart."""
    period: str                     # e.g. "Nov 1"
    at_risk_paise: Paise
    # Verified captures only.
    recovered_paise: Paise
    # Retries + messages — NEVER counted as recovered.
    attempted_paise: Paise


class FailureDistributionSlice(CamelModel):
    reason: DashboardFailureReason
    label: str
    count: int = Field(ge=0)
    value_paise: Paise


class RecoveryOutcomeSlice(CamelModel):
    outcome: RecoveryOutcome
    label: str
    count: int = Field(ge=0)
    value_paise: Paise


# ── Recovery opportunities table ─────────────────────────────────────────────

class OpportunityStatus(str, Enum):
    open        = "open"
    in_progress = "in_progress"
    blocked     = "blocked"


class RecoveryOpportunity(CamelModel):
    id: str
    merchant: str
    amount_paise: Paise
    reason: DashboardFailureReason
    reason_label: str
    days_overdue: int = Field(ge=0)
    ai_score: int = Field(ge=0, le=100)
    expected_recovery_paise: Paise
    suggested_action: str
    status: OpportunityStatus


# ── Recent activity feed ─────────────────────────────────────────────────────

class ActivityEvent(CamelModel):
    id: str
    type: ActivityType
    title: str
    description: str
    merchant: str
    amount_paise: Optional[Paise] = None
    timestamp: datetime
    actor: str


# ── Top-level dashboard response ─────────────────────────────────────────────

class DateRange(CamelModel):
    from_: str = Field(alias="from")
    to: str

    model_config = CamelModel.model_config  # inherit camel config


class DashboardResponse(CamelModel):
    """
    GET /api/dashboard response.
    Matches frontend DashboardData.
    """
    generated_at: datetime
    range: DateRange
    kpis: DashboardKpis
    trend: list[RecoveryTrendPoint]
    failure_distribution: list[FailureDistributionSlice]
    recovery_outcome: list[RecoveryOutcomeSlice]
    opportunities: list[RecoveryOpportunity]
    activity: list[ActivityEvent]


# ── Query params ─────────────────────────────────────────────────────────────

class DashboardQuery(CamelModel):
    """GET /api/dashboard query parameters."""
    from_date: str = Field(default="", alias="from")
    to_date: str = Field(default="", alias="to")
