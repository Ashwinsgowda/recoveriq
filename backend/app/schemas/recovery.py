"""
Recovery Center schemas.
Maps to frontend: types/recovery.ts → /api/recovery-cases
"""
from __future__ import annotations

from datetime import datetime
from enum import Enum
from typing import Optional

from pydantic import Field

from app.schemas.common import CamelModel, FailureCategory, Paginated, Paise


# ── Enums ─────────────────────────────────────────────────────────────────────

class RecoveryCaseStatus(str, Enum):
    open       = "open"
    approved   = "approved"
    executing  = "executing"
    recovered  = "recovered"
    failed     = "failed"
    stopped    = "stopped"
    ineligible = "ineligible"


class RiskCategory(str, Enum):
    high   = "high"
    medium = "medium"
    low    = "low"


class CasePriority(str, Enum):
    critical = "critical"
    high     = "high"
    medium   = "medium"
    low      = "low"


class TimelineEventKind(str, Enum):
    case_opened        = "case_opened"
    ai_analysis        = "ai_analysis"
    ai_recommendation  = "ai_recommendation"
    policy_check       = "policy_check"
    policy_approved    = "policy_approved"
    policy_rejected    = "policy_rejected"
    execution_started  = "execution_started"
    execution_attempt  = "execution_attempt"
    gateway_response   = "gateway_response"
    verified_capture   = "verified_capture"
    case_stopped       = "case_stopped"
    case_failed        = "case_failed"


class ActorKind(str, Enum):
    ai      = "ai"
    policy  = "policy"
    gateway = "gateway"
    human   = "human"


class RecommendedAction(str, Enum):
    retry_charge    = "retry_charge"
    send_link       = "send_link"
    manual_review   = "manual_review"
    write_off       = "write_off"


class RecoveryActionType(str, Enum):
    analyse           = "analyse"
    approve           = "approve"
    execute           = "execute"
    stop              = "stop"
    hinglish_outreach = "hinglish_outreach"
    mandate_retry     = "mandate_retry"
    checkout_nudge    = "checkout_nudge"


class ActionOutcome(str, Enum):
    success = "success"
    dry_run = "dry_run"
    error   = "error"
    rejected = "rejected"


# ── Sub-schemas ───────────────────────────────────────────────────────────────

class AiDiagnosisOut(CamelModel):
    """
    Matches frontend AiDiagnosis.
    Raw chain-of-thought is never included.
    """
    root_cause: str
    confidence: int = Field(ge=0, le=100)
    evidence_points: list[str]
    recommendation: str
    recommended_action: RecommendedAction
    recommended_action_label: str
    estimated_window_close: datetime
    is_demo_response: bool


class PolicyEligibilityOut(CamelModel):
    """Matches frontend PolicyEligibility."""
    eligible: bool
    rule_name: str
    reason: str
    max_retries: int = Field(ge=0)
    retries_used: int = Field(ge=0)
    cooldown_remaining_ms: int = Field(ge=0)
    requires_manual_approval: bool


class CaseTimelineEventOut(CamelModel):
    """Matches frontend TimelineEvent."""
    id: str
    kind: TimelineEventKind
    label: str
    detail: Optional[str] = None
    actor: str
    actor_kind: ActorKind
    timestamp: datetime
    amount_paise: Optional[Paise] = None


# ── Response schemas ──────────────────────────────────────────────────────────

class RecoveryCaseOut(CamelModel):
    """
    Full recovery case detail.
    Matches frontend RecoveryCase exactly.
    """
    id: str
    transaction_id: str
    customer_id: str
    customer_name: str
    customer_email: str
    amount_paise: Paise
    failure_category: str
    failure_category_label: str
    ml_probability: int = Field(ge=0, le=100)
    expected_recovery_paise: Paise
    priority: CasePriority
    risk_category: RiskCategory
    status: RecoveryCaseStatus
    created_at: datetime
    updated_at: datetime
    # Nullable until AI analysis completes; never includes chain-of-thought.
    diagnosis: Optional[AiDiagnosisOut] = None
    policy_eligibility: Optional[PolicyEligibilityOut] = None
    timeline: list[CaseTimelineEventOut] = []
    # Action gating — set by backend only; the UI reads these.
    can_approve: bool
    can_execute: bool
    can_stop: bool


class RecoveryCaseListItemOut(CamelModel):
    """Lightweight case row for the table (no timeline/diagnosis)."""
    id: str
    transaction_id: str
    customer_id: str
    customer_name: str
    amount_paise: Paise
    failure_category: str
    failure_category_label: str
    ml_probability: int = Field(ge=0, le=100)
    expected_recovery_paise: Paise
    priority: CasePriority
    risk_category: RiskCategory
    status: RecoveryCaseStatus
    created_at: datetime
    can_approve: bool
    can_execute: bool
    can_stop: bool


RecoveryCasePageOut = Paginated[RecoveryCaseListItemOut]


# ── Action request / response ─────────────────────────────────────────────────

class ActionRequest(CamelModel):
    """
    POST /api/recovery-cases/{id}/action request body.
    The frontend sends this; the backend validates and executes.
    """
    action: RecoveryActionType


class ActionResponse(CamelModel):
    """
    Matches frontend ActionResult.
    updatedCase is returned when status changes so the UI refreshes inline.
    """
    outcome: ActionOutcome
    message: str
    updated_case: Optional[RecoveryCaseOut] = None
    error_code: Optional[str] = None


class BatchRecoveryRequest(CamelModel):
    """POST /api/recovery-cases/batch request body."""
    max_cases: int = Field(default=10, ge=1, le=50)
    min_probability: int = Field(default=60, ge=0, le=100)
    auto_approve: bool = Field(default=True)
    respect_stopping_rules: bool = Field(default=True)
    channel: str = Field(default="auto")


class BatchCaseResultOut(CamelModel):
    case_id: str
    customer_name: str
    amount_paise: Paise
    ml_probability: int
    intervention: str
    outcome: str   # recovered | stopped | failed | skipped
    reason: str
    recovered_paise: Paise = 0


class BatchRecoveryResponse(CamelModel):
    """Measured batch recovery report with stopping rules & audit trail."""
    evaluated_count: int = Field(ge=0)
    recovered_count: int = Field(ge=0)
    stopped_count: int = Field(ge=0)
    failed_count: int = Field(ge=0)
    total_recovered_paise: Paise
    batch_audit_id: str
    stopping_rules_applied: list[str]
    results: list[BatchCaseResultOut]


# ── Query params ─────────────────────────────────────────────────────────────

class RecoveryCaseQuery(CamelModel):
    """GET /api/recovery-cases query parameters."""
    search: str = ""
    status: Optional[RecoveryCaseStatus] = None
    risk: Optional[RiskCategory] = None
    min_probability: int = Field(default=0, ge=0, le=100, alias="minProbability")
    min_amount_paise: int = Field(default=0, ge=0, alias="minAmountPaise")
    page: int = Field(default=1, ge=1)
    page_size: int = Field(default=15, ge=1, le=100, alias="pageSize")
    sort_by: str = Field(default="createdAt", alias="sortBy")
    sort_dir: str = Field(default="desc", alias="sortDir", pattern=r"^(asc|desc)$")
