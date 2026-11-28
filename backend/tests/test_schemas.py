"""
Phase 3 schema tests.

Covers:
- Instantiation and serialisation of every schema
- camelCase alias output (frontend contract compatibility)
- Paise as int (never float), ge=0 enforcement
- Enum validation and rejection of unknown values
- Optional / nullable fields
- Pagination builder
- Error response structure
- Analytics duplicate_charge_count == 0 invariant
- Settings auto-approval requires_auth flag
- RetryPolicyUpdate hours ordering validation
- AuditRecord read-only (no Create/Update defined)
"""
from __future__ import annotations

import json
from datetime import date, datetime, timezone

import pytest
from pydantic import ValidationError

from app.schemas.common import (
    CamelModel, DataSource, ErrorDetail, ErrorResponse,
    FailureCategory, Paginated, PaymentMethod,
)
from app.schemas.dashboard import (
    ActivityEvent, ActivityType, DashboardKpis, DashboardResponse,
    DateRange, FailureDistributionSlice, DashboardFailureReason,
    RecoveryOpportunity, RecoveryOutcome, RecoveryOutcomeSlice,
    RecoveryTrendPoint,
)
from app.schemas.transaction import (
    TransactionListItemOut, TransactionOut, TransactionQuery,
    TransactionStatus, TransactionEventOut, TransactionEventType,
)
from app.schemas.recovery import (
    ActionOutcome, ActionRequest, ActionResponse,
    AiDiagnosisOut, CasePriority, CaseTimelineEventOut,
    PolicyEligibilityOut, RecoveryCaseListItemOut, RecoveryCaseOut,
    RecoveryCaseQuery, RecoveryCaseStatus, RecoveryActionType, RiskCategory,
    RecommendedAction, TimelineEventKind, ActorKind,
)
from app.schemas.subscription import (
    BillingHistoryOut, BillingInterval, SubscriptionKpis,
    SubscriptionListItemOut, SubscriptionOut, SubscriptionQuery,
    SubscriptionRecoveryStatus, SubscriptionStatus,
    SubActionRequest, SubActionResponse, SubActionKind, SubActionOutcome,
)
from app.schemas.invoice import (
    AgingBucket, InvoiceListItemOut, InvoiceOut, InvoiceQuery,
    InvoiceStatus, LineItem, PaymentRecordOut, ReceivablesKpis,
    ReceivablesActionResponse, ReceivablesActionOutcome,
    RecordPromiseRequest, SendReminderRequest, ReminderChannel,
)
from app.schemas.agent import (
    ActivityInputSummaryOut, ActivityOutcome, ActivityOutputSummaryOut,
    AgentActivityOut, AgentActivityQuery, AgentDefinitionOut,
    AgentId, AgentStateOut, AgentStatus, DecisionKind, ValidationStatus,
)
from app.schemas.analytics import (
    ArmMetrics, AnalyticsResponse, CategoryBreakdown, CohortId,
    ComparisonResult, ExperimentConfigRequest, IncrementalMetrics,
    MethodBreakdown, RecoveryRatePoint, SimulationStatus,
)
from app.schemas.audit import (
    AuditActorKind, AuditActorOut, AuditEventType, AuditQuery,
    AuditRecordOut, AuditResult,
)
from app.schemas.settings import (
    AppSettingsOut, ConsentSettingsOut, ConsentSettingsUpdate,
    ConnectionStatus, IntegrationMode, IntegrationStatusOut,
    MerchantProfileOut, MerchantProfileUpdate, NotificationChannel,
    NotificationPrefsOut, RecoveryPolicyOut, RecoveryPolicyUpdate,
    RetryPolicyOut, RetryPolicyUpdate, SettingsSaveResponse,
)


# ── Helpers ───────────────────────────────────────────────────────────────────

def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def dump(model) -> dict:
    """Serialise using camelCase aliases (what the API sends to the frontend)."""
    return json.loads(model.model_dump_json(by_alias=True))


# ── 1. Common ─────────────────────────────────────────────────────────────────

def test_error_response_structure():
    err = ErrorResponse(error=ErrorDetail(code="NOT_FOUND", message="Case not found"))
    d = dump(err)
    assert d["error"]["code"] == "NOT_FOUND"
    assert d["error"]["message"] == "Case not found"


def test_paginated_build():
    items = [{"id": str(i)} for i in range(5)]
    page = Paginated[dict].build(items=items, total=50, page=2, page_size=5)
    d = dump(page)
    assert d["total"] == 50
    assert d["page"] == 2
    assert d["pageSize"] == 5
    assert d["totalPages"] == 10
    assert len(d["items"]) == 5


def test_paginated_total_pages_rounds_up():
    page = Paginated[dict].build(items=[], total=21, page=1, page_size=20)
    assert page.total_pages == 2


def test_paginated_camel_case_keys():
    page = Paginated[dict].build(items=[], total=0, page=1, page_size=20)
    d = dump(page)
    assert "totalPages" in d
    assert "pageSize" in d
    # snake_case must NOT appear in the JSON output
    assert "total_pages" not in d
    assert "page_size" not in d


def test_paise_rejects_float():
    with pytest.raises(ValidationError):
        DashboardKpis(
            total_transaction_value_paise=99.5,   # float — must fail
            total_transactions_count=1,
            revenue_at_risk_paise=0,
            verified_recovered_revenue_paise=0,
            recovery_rate=0.0,
            active_recovery_cases=0,
            failed_payments_count=0,
        )


def test_paise_rejects_negative():
    with pytest.raises(ValidationError):
        DashboardKpis(
            total_transaction_value_paise=-1,
            total_transactions_count=1,
            revenue_at_risk_paise=0,
            verified_recovered_revenue_paise=0,
            recovery_rate=0.0,
            active_recovery_cases=0,
            failed_payments_count=0,
        )


# ── 2. Dashboard ─────────────────────────────────────────────────────────────

def test_dashboard_kpis_camel():
    kpis = DashboardKpis(
        total_transaction_value_paise=100_000_00,
        total_transactions_count=50,
        revenue_at_risk_paise=20_000_00,
        verified_recovered_revenue_paise=5_000_00,
        recovery_rate=25.0,
        active_recovery_cases=3,
        failed_payments_count=12,
    )
    d = dump(kpis)
    assert "totalTransactionValuePaise" in d
    assert "verifiedRecoveredRevenuePaise" in d
    assert d["recoveryRate"] == 25.0


def test_dashboard_recovery_rate_bounds():
    with pytest.raises(ValidationError):
        DashboardKpis(
            total_transaction_value_paise=0, total_transactions_count=0,
            revenue_at_risk_paise=0, verified_recovered_revenue_paise=0,
            recovery_rate=101.0,   # > 100 — must fail
            active_recovery_cases=0, failed_payments_count=0,
        )


def test_activity_event_optional_amount():
    ev = ActivityEvent(
        id="ev-1", type=ActivityType.payment_failure,
        title="Payment failed", description="Card declined",
        merchant="Acme", timestamp=utcnow(), actor="gateway",
    )
    d = dump(ev)
    assert d["amountPaise"] is None


def test_activity_event_with_amount():
    ev = ActivityEvent(
        id="ev-2", type=ActivityType.verified_capture,
        title="Captured", description="₹500",
        merchant="Acme", amount_paise=50_000,
        timestamp=utcnow(), actor="gateway",
    )
    assert ev.amount_paise == 50_000


# ── 3. Transactions ───────────────────────────────────────────────────────────

def test_transaction_list_item_camel():
    tx = TransactionListItemOut(
        id="TXN-001", customer_id="CUST-001",
        customer_name="Priya", customer_email="p@t.com",
        amount_paise=28_49_200, payment_method=PaymentMethod.upi,
        status=TransactionStatus.failed,
        failure_reason=FailureCategory.insufficient_funds,
        created_at=utcnow(),
    )
    d = dump(tx)
    assert "amountPaise" in d
    assert d["amountPaise"] == 28_49_200
    assert d["paymentMethod"] == "upi"
    assert d["status"] == "failed"
    assert d["failureReason"] == "insufficient_funds"


def test_transaction_invalid_status():
    with pytest.raises(ValidationError):
        TransactionListItemOut(
            id="x", customer_id="c", customer_name="A", customer_email="a@t.com",
            amount_paise=100, payment_method="upi",
            status="INVALID_STATUS",   # not in enum
            created_at=utcnow(),
        )


def test_transaction_query_defaults():
    q = TransactionQuery()
    assert q.page == 1
    assert q.page_size == 20
    assert q.sort_dir == "desc"


def test_transaction_event_out():
    ev = TransactionEventOut(
        id="e1", type=TransactionEventType.failed,
        label="Payment failed", timestamp=utcnow(), actor="gateway",
    )
    d = dump(ev)
    assert d["type"] == "failed"
    assert "description" in d   # optional — present as None


# ── 4. Recovery ───────────────────────────────────────────────────────────────

def test_recovery_case_list_item_camel():
    case = RecoveryCaseListItemOut(
        id="RC-001", transaction_id="TXN-001",
        customer_id="CUST-001", customer_name="Priya",
        amount_paise=50_000_00,
        failure_category="insufficient_funds",
        failure_category_label="Insufficient Funds",
        ml_probability=72,
        expected_recovery_paise=38_000_00,
        priority=CasePriority.high,
        risk_category=RiskCategory.high,
        status=RecoveryCaseStatus.open,
        created_at=utcnow(),
        can_approve=True, can_execute=False, can_stop=False,
    )
    d = dump(case)
    assert "mlProbability" in d
    assert d["mlProbability"] == 72
    assert "expectedRecoveryPaise" in d


def test_ml_probability_bounds():
    with pytest.raises(ValidationError):
        RecoveryCaseListItemOut(
            id="x", transaction_id="t", customer_id="c", customer_name="A",
            amount_paise=100, failure_category="x", failure_category_label="X",
            ml_probability=101,   # > 100
            expected_recovery_paise=0,
            priority="high", risk_category="high", status="open",
            created_at=utcnow(),
            can_approve=False, can_execute=False, can_stop=False,
        )


def test_action_request_serialises():
    req = ActionRequest(action=RecoveryActionType.approve)
    d = dump(req)
    assert d["action"] == "approve"


def test_action_response_dry_run():
    resp = ActionResponse(outcome=ActionOutcome.dry_run, message="No real call made")
    d = dump(resp)
    assert d["outcome"] == "dry_run"
    assert d["updatedCase"] is None


def test_ai_diagnosis_out():
    diag = AiDiagnosisOut(
        root_cause="Card limit exceeded",
        confidence=78,
        evidence_points=["3 prior failures same day"],
        recommendation="Retry after salary credit",
        recommended_action=RecommendedAction.retry_charge,
        recommended_action_label="Retry charge",
        estimated_window_close=utcnow(),
        is_demo_response=True,
    )
    d = dump(diag)
    assert "rootCause" in d
    assert d["isDemoResponse"] is True


def test_timeline_event_optional_paise():
    ev = CaseTimelineEventOut(
        id="te1", kind=TimelineEventKind.case_opened,
        label="Case opened", actor="system",
        actor_kind=ActorKind.gateway, timestamp=utcnow(),
    )
    assert ev.amount_paise is None


# ── 5. Subscriptions ─────────────────────────────────────────────────────────

def test_subscription_kpis_no_floats():
    kpis = SubscriptionKpis(
        active_count=10, failed_renewals_count=3,
        revenue_at_risk_paise=50_000_00,
        recovered_renewals_count=2, recovered_revenue_paise=20_000_00,
    )
    d = dump(kpis)
    assert isinstance(d["revenueAtRiskPaise"], int)
    assert "recoveredRevenuePaise" in d


def test_subscription_list_item_camel():
    sub = SubscriptionListItemOut(
        id="SUB-001", customer_id="C1", customer_name="Arjun",
        plan_name="Pro", interval=BillingInterval.monthly,
        amount_paise=99900,
        status=SubscriptionStatus.past_due,
        recovery_status=SubscriptionRecoveryStatus.open,
        retry_count=1, max_retries=3,
        can_analyse=True, can_schedule_retry=False,
        can_send_reminder=True, can_stop_recovery=False,
    )
    d = dump(sub)
    assert "amountPaise" in d
    assert d["recoveryStatus"] == "open"


def test_sub_action_request():
    req = SubActionRequest(action=SubActionKind.schedule_retry)
    d = dump(req)
    assert d["action"] == "schedule_retry"


# ── 6. Invoices ───────────────────────────────────────────────────────────────

def test_invoice_list_item_camel():
    inv = InvoiceListItemOut(
        id="INV-001", invoice_number="RIQ-2026-001",
        customer_id="C1", customer_name="Priya",
        total_amount_paise=500_000, paid_amount_paise=0,
        balance_paise=500_000,
        due_date=date(2026, 12, 31),
        days_overdue=0, aging_bucket=AgingBucket.current,
        status=InvoiceStatus.sent,
        can_send_reminder=True, can_record_promise=True, can_mark_resolved=False,
    )
    d = dump(inv)
    assert "totalAmountPaise" in d
    assert "paidAmountPaise" in d
    assert d["agingBucket"] == "current"


def test_send_reminder_request_validation():
    req = SendReminderRequest(
        channel=ReminderChannel.email,
        subject="Payment reminder",
        body="Please pay your invoice",
    )
    assert req.channel == ReminderChannel.email


def test_send_reminder_empty_subject_fails():
    with pytest.raises(ValidationError):
        SendReminderRequest(channel="email", subject="", body="x")


def test_record_promise_request():
    req = RecordPromiseRequest(
        promised_date=date(2026, 12, 15),
        amount_paise=250_000,
    )
    d = dump(req)
    assert "promisedDate" in d
    assert d["amountPaise"] == 250_000


def test_receivables_kpis_camel():
    kpis = ReceivablesKpis(
        total_outstanding_paise=1_000_000,
        overdue_amount_paise=400_000,
        due_this_week_paise=200_000,
        collected_paise=100_000,
        overdue_count=5, invoice_count=20,
    )
    d = dump(kpis)
    assert "totalOutstandingPaise" in d
    assert "dueThisWeekPaise" in d


# ── 7. AI Agents ─────────────────────────────────────────────────────────────

def test_agent_state_out():
    state = AgentStateOut(
        id=AgentId.revenue_detective,
        status=AgentStatus.idle,
        last_run_at=None,
        processed_cases=42, success_count=38,
        failure_count=4, avg_duration_ms=312,
    )
    d = dump(state)
    assert d["id"] == "revenue_detective"
    assert d["lastRunAt"] is None
    assert "avgDurationMs" in d


def test_agent_activity_no_chain_of_thought():
    """The schema must not have a field for raw chain-of-thought."""
    fields = AgentActivityOut.model_fields
    assert "chain_of_thought" not in fields
    assert "raw_prompt" not in fields
    assert "raw_response" not in fields


def test_agent_activity_out():
    act = AgentActivityOut(
        id="AA-001",
        agent_id=AgentId.root_cause_analyst,
        agent_name="Root Cause Analyst",
        case_id="RC-001", transaction_id="TXN-001",
        task="Analyse root cause",
        outcome=ActivityOutcome.success,
        duration_ms=450,
        started_at=utcnow(),
        input_summary=ActivityInputSummaryOut(
            case_id="RC-001", transaction_id="TXN-001",
            context_fields=[{"label": "Amount", "value": "₹500"}],
        ),
        output_summary=ActivityOutputSummaryOut(
            decision_label="Retry recommended",
            decision_kind=DecisionKind.llm_reasoning,
            evidence_points=["Card limit reset"],
            validation_status=ValidationStatus.passed,
        ),
    )
    d = dump(act)
    assert "agentId" in d
    assert d["agentId"] == "root_cause_analyst"
    assert d["modelMetadata"] is None


def test_confidence_bounds():
    with pytest.raises(ValidationError):
        ActivityOutputSummaryOut(
            decision_label="X", decision_kind="ml_prediction",
            confidence=105,   # > 100
            evidence_points=[], validation_status="passed",
        )


# ── 8. Analytics ─────────────────────────────────────────────────────────────

def _make_arm(label: str, dups: int = 0) -> ArmMetrics:
    return ArmMetrics(
        label=label,
        eligible_count=100, eligible_value_paise=10_000_000,
        verified_recovered_paise=3_000_000,
        gross_recovery_rate=30.0, false_retry_rate=5.0,
        duplicate_charge_count=dups,
        avg_time_to_recovery_hours=4.5,
    )


def test_arm_metrics_duplicate_count_zero():
    arm = _make_arm("Baseline", dups=0)
    assert arm.duplicate_charge_count == 0


def test_arm_metrics_duplicate_count_nonzero_fails():
    with pytest.raises(ValidationError):
        _make_arm("Baseline", dups=1)


def test_analytics_response_camel():
    baseline = _make_arm("Baseline")
    recoveriq = _make_arm("RecoverIQ")
    comparison = ComparisonResult(
        baseline=baseline, recoveriq=recoveriq,
        incremental=IncrementalMetrics(
            incremental_recovered_paise=500_000,
            recovery_rate_lift=5.0,
            time_to_recovery_delta=-1.5,
        ),
        sample_size=200,
        assumptions=["Same cohort"],
        status=SimulationStatus.demo,
        computed_at=utcnow(),
    )
    resp = AnalyticsResponse(
        comparison=comparison,
        recovery_rate_timeline=[
            RecoveryRatePoint(period="Nov", baseline_rate=25.0, recoveriq_rate=30.0)
        ],
        category_breakdown=[
            CategoryBreakdown(category="card_declined", baseline_paise=100_000, recoveriq_paise=150_000)
        ],
        method_breakdown=[
            MethodBreakdown(method="upi", recoveriq_rate=35.0, sample_size=50)
        ],
    )
    d = dump(resp)
    assert "recoveryRateTimeline" in d
    assert "categoryBreakdown" in d
    assert d["comparison"]["baseline"]["duplicateChargeCount"] == 0


def test_experiment_config_request_defaults():
    req = ExperimentConfigRequest()
    assert req.cohort == CohortId.all
    assert req.include_demo is True


# ── 9. Audit ─────────────────────────────────────────────────────────────────

def test_audit_record_out_camel():
    rec = AuditRecordOut(
        id="AUD-001",
        timestamp=utcnow(),
        actor=AuditActorOut(
            kind=AuditActorKind.user, id="u-001", display_name="Priya"
        ),
        event_type=AuditEventType.approval,
        result=AuditResult.success,
        summary="Recovery approved",
        metadata={"case_id": "RC-001", "amount": 50000},
        data_source=DataSource.demo,
    )
    d = dump(rec)
    assert "eventType" in d
    assert d["eventType"] == "approval"
    assert d["actor"]["displayName"] == "Priya"
    assert d["caseId"] is None


def test_audit_has_no_create_schema():
    """Audit records are immutable — verify no Create schema is exported."""
    import app.schemas.audit as audit_module
    assert not hasattr(audit_module, "AuditRecordCreate")
    assert not hasattr(audit_module, "AuditRecordUpdate")


def test_audit_query_defaults():
    q = AuditQuery()
    assert q.sort_dir == "desc"
    assert q.page == 1


def test_audit_query_invalid_sort_dir():
    with pytest.raises(ValidationError):
        AuditQuery(sort_dir="sideways")


# ── 10. Settings ─────────────────────────────────────────────────────────────

def test_app_settings_out_no_secrets():
    """AppSettingsOut must not have a field for the real API key."""
    fields = AppSettingsOut.model_fields
    assert "api_key" not in fields
    assert "secret_key" not in fields
    assert "razorpay_key_secret" not in fields


def test_integration_status_masked_key():
    status = IntegrationStatusOut(
        mode=IntegrationMode.test,
        status=ConnectionStatus.connected,
        last_checked_at=utcnow(),
        masked_key_id="rzp_test_••••••••XY7Z",
        webhook_configured=True,
        webhook_status=ConnectionStatus.connected,
    )
    d = dump(status)
    assert "maskedKeyId" in d
    assert "••••••••" in d["maskedKeyId"]


def test_retry_policy_out_serialises():
    rp = RetryPolicyOut(
        max_retries=3, cooldown_minutes=60,
        respect_payment_method_limits=True,
        skip_weekends=False,
        allowed_hours_start=8, allowed_hours_end=22,
        require_approval_above_paise=50_000_00,
    )
    d = dump(rp)
    assert "maxRetries" in d
    assert "requireApprovalAbovePaise" in d
    assert isinstance(d["requireApprovalAbovePaise"], int)


def test_retry_policy_max_retries_bounds():
    with pytest.raises(ValidationError):
        RetryPolicyOut(
            max_retries=6,   # > 5
            cooldown_minutes=60,
            respect_payment_method_limits=True,
            skip_weekends=False,
            allowed_hours_start=8, allowed_hours_end=22,
            require_approval_above_paise=0,
        )


def test_retry_policy_update_hours_order():
    with pytest.raises(ValidationError):
        RetryPolicyUpdate(allowed_hours_start=22, allowed_hours_end=8)


def test_recovery_policy_requires_auth_flag():
    update = RecoveryPolicyUpdate(enable_auto_approval=True)
    assert update.requires_auth is True

    update_safe = RecoveryPolicyUpdate(enable_auto_analysis=True)
    assert update_safe.requires_auth is False


def test_consent_settings_update_partial():
    update = ConsentSettingsUpdate(allow_whatsapp_reminders=True)
    assert update.allow_whatsapp_reminders is True
    assert update.allow_sms_reminders is None   # unset — partial update


def test_settings_save_response():
    resp = SettingsSaveResponse(ok=True, audit_id="AUD-DRY-001")
    d = dump(resp)
    assert d["ok"] is True
    assert "auditId" in d
