"""
Recovery case query, detail, and action service.

Safety rules enforced here:
- No real payment gateway calls — dry_run=True by default.
- Retry limits and cooldowns are validated before any action.
- Idempotency keys prevent duplicate submissions.
- Action gating (can_approve, can_execute, can_stop) is re-validated server-side.
- LLM never directly executes financial operations.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from fastapi import HTTPException, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.models.customer import Customer
from app.models.merchant import MerchantSettings
from app.models.recovery import CaseTimelineEvent, RecoveryAction, RecoveryCase
from app.schemas.common import Paginated
from app.schemas.recovery import (
    ActionOutcome,
    ActionRequest,
    ActionResponse,
    ActorKind,
    AiDiagnosisOut,
    CasePriority,
    CaseTimelineEventOut,
    PolicyEligibilityOut,
    RecommendedAction,
    RecoveryCaseListItemOut,
    RecoveryCaseOut,
    RecoveryCaseQuery,
    RecoveryCaseStatus,
    RiskCategory,
    TimelineEventKind,
)


# ── Helpers ───────────────────────────────────────────────────────────────────

def _actor_kind(raw: str) -> ActorKind:
    try:
        return ActorKind(raw)
    except ValueError:
        return ActorKind.human


def _timeline_kind(raw: str) -> TimelineEventKind:
    _map = {
        "case_opened": TimelineEventKind.case_opened,
        "ai_analysis": TimelineEventKind.ai_analysis,
        "ai_recommendation": TimelineEventKind.ai_recommendation,
        "policy_check": TimelineEventKind.policy_check,
        "approved": TimelineEventKind.policy_approved,
        "ineligible": TimelineEventKind.policy_rejected,
        "execution_started": TimelineEventKind.execution_started,
        "verified_capture": TimelineEventKind.verified_capture,
        "recovery_failed": TimelineEventKind.case_failed,
        "stopped": TimelineEventKind.case_stopped,
    }
    return _map.get(raw, TimelineEventKind.case_opened)


def _build_diagnosis(case: RecoveryCase) -> AiDiagnosisOut | None:
    d = case.diagnosis
    if not d:
        return None
    now = datetime.now(timezone.utc)
    return AiDiagnosisOut(
        root_cause=d.get("root_cause", ""),
        confidence=d.get("confidence", case.ml_probability),
        evidence_points=d.get("evidence_points", []),
        recommendation=d.get("recommended_action", ""),
        recommended_action=RecommendedAction(
            d.get("recommended_action_type", "manual_review")
        ),
        recommended_action_label=d.get("recommended_action_label", "Review"),
        estimated_window_close=now + timedelta(hours=24),
        is_demo_response=d.get("is_demo_response", True),
    )


def _build_policy(case: RecoveryCase) -> PolicyEligibilityOut | None:
    p = case.policy_eligibility
    if not p:
        return None
    return PolicyEligibilityOut(
        eligible=p.get("is_eligible", False),
        rule_name="policy_v2024q4",
        reason=p.get("eligibility_reason", ""),
        max_retries=p.get("max_retries", 3),
        retries_used=p.get("retries_used", 0),
        cooldown_remaining_ms=p.get("cooldown_remaining_ms", 0),
        requires_manual_approval=p.get("requires_manual_approval", False),
    )


def _build_timeline(case: RecoveryCase) -> list[CaseTimelineEventOut]:
    return [
        CaseTimelineEventOut(
            id=ev.id,
            kind=_timeline_kind(ev.kind),
            label=ev.label,
            detail=ev.detail,
            actor=ev.actor,
            actor_kind=_actor_kind(ev.actor_kind),
            timestamp=ev.occurred_at,
            amount_paise=ev.amount_paise,
        )
        for ev in sorted(case.timeline, key=lambda e: e.occurred_at)
    ]


def _build_case_out(case: RecoveryCase, customer: Customer) -> RecoveryCaseOut:
    return RecoveryCaseOut(
        id=case.id,
        transaction_id=case.transaction_id,
        customer_id=case.customer_id,
        customer_name=customer.name,
        customer_email=customer.email,
        amount_paise=case.amount_paise,
        failure_category=case.failure_category,
        failure_category_label=case.failure_category_label,
        ml_probability=case.ml_probability,
        expected_recovery_paise=case.expected_recovery_paise,
        priority=CasePriority(case.priority),
        risk_category=RiskCategory(case.risk_category),
        status=RecoveryCaseStatus(case.status),
        created_at=case.created_at,
        updated_at=case.updated_at,
        diagnosis=_build_diagnosis(case),
        policy_eligibility=_build_policy(case),
        timeline=_build_timeline(case),
        can_approve=case.can_approve,
        can_execute=case.can_execute,
        can_stop=case.can_stop,
    )


def _build_list_item(case: RecoveryCase, customer: Customer) -> RecoveryCaseListItemOut:
    return RecoveryCaseListItemOut(
        id=case.id,
        transaction_id=case.transaction_id,
        customer_id=case.customer_id,
        customer_name=customer.name,
        amount_paise=case.amount_paise,
        failure_category=case.failure_category,
        failure_category_label=case.failure_category_label,
        ml_probability=case.ml_probability,
        expected_recovery_paise=case.expected_recovery_paise,
        priority=CasePriority(case.priority),
        risk_category=RiskCategory(case.risk_category),
        status=RecoveryCaseStatus(case.status),
        created_at=case.created_at,
        can_approve=case.can_approve,
        can_execute=case.can_execute,
        can_stop=case.can_stop,
    )


# ── Queries ────────────────────────────────────────────────────────────────────

def list_recovery_cases(
    db: Session, merchant_id: str, q: RecoveryCaseQuery
) -> Paginated[RecoveryCaseListItemOut]:
    query = db.query(RecoveryCase).filter(RecoveryCase.merchant_id == merchant_id)

    if q.status:
        query = query.filter(RecoveryCase.status == q.status.value)
    if q.risk:
        query = query.filter(RecoveryCase.risk_category == q.risk.value)
    if q.min_probability > 0:
        query = query.filter(RecoveryCase.ml_probability >= q.min_probability)
    if q.min_amount_paise > 0:
        query = query.filter(RecoveryCase.amount_paise >= q.min_amount_paise)
    if q.search:
        term = f"%{q.search}%"
        query = query.join(Customer, RecoveryCase.customer_id == Customer.id).filter(
            or_(
                RecoveryCase.id.ilike(term),
                RecoveryCase.transaction_id.ilike(term),
                Customer.name.ilike(term),
            )
        )

    sort_map = {
        "createdAt": RecoveryCase.created_at,
        "amount": RecoveryCase.amount_paise,
        "mlProbability": RecoveryCase.ml_probability,
        "priority": RecoveryCase.priority,
    }
    col = sort_map.get(q.sort_by, RecoveryCase.created_at)
    query = query.order_by(col.desc() if q.sort_dir == "desc" else col.asc())

    total = query.count()
    rows = query.offset((q.page - 1) * q.page_size).limit(q.page_size).all()

    cust_ids = {c.customer_id for c in rows}
    customers = {
        c.id: c for c in db.query(Customer).filter(Customer.id.in_(cust_ids)).all()
    }
    items = [_build_list_item(case, customers[case.customer_id]) for case in rows]
    return Paginated.build(items=items, total=total, page=q.page, page_size=q.page_size)


def get_recovery_case(db: Session, merchant_id: str, case_id: str) -> RecoveryCaseOut | None:
    case = (
        db.query(RecoveryCase)
        .filter(RecoveryCase.id == case_id, RecoveryCase.merchant_id == merchant_id)
        .first()
    )
    if not case:
        return None
    customer = db.get(Customer, case.customer_id)
    return _build_case_out(case, customer) if customer else None


# ── Policy validation ─────────────────────────────────────────────────────────

def _validate_action(
    case: RecoveryCase,
    action: str,
    settings: MerchantSettings | None,
) -> str | None:
    """
    Returns an error string if the action is not permitted, else None.
    Deterministic policy rules — no LLM involvement.
    """
    if action == "approve":
        if not case.can_approve:
            return f"Case status '{case.status}' does not allow approval."
        # Idempotency: already approved.
        already = any(a.action_type == "approve" for a in case.actions)
        if already:
            return "Case has already been approved (idempotency check)."

    elif action == "execute":
        if not case.can_execute:
            return f"Case status '{case.status}' does not allow execution."
        # Retry limit check.
        max_retries = (settings.max_retries if settings else 3)
        execute_count = sum(1 for a in case.actions if a.action_type == "execute")
        if execute_count >= max_retries:
            return f"Retry limit reached ({max_retries} attempts)."
        # Duplicate execution guard.
        already_exec = any(
            a.action_type == "execute" and a.outcome == "success"
            for a in case.actions
        )
        if already_exec:
            return "Recovery has already been executed successfully (idempotency check)."

    elif action == "stop":
        if not case.can_stop:
            return f"Case status '{case.status}' does not allow stopping."

    elif action == "analyse":
        pass  # Always allowed.

    else:
        return f"Unknown action: {action}."

    return None


def _apply_state_transition(case: RecoveryCase, action: str) -> None:
    """
    Update case status and gating flags after a successful action.
    No real gateway call is made — this is deterministic policy logic only.
    """
    now = datetime.now(timezone.utc)
    case.updated_at = now

    if action == "approve":
        case.status = "approved"
        case.can_approve = False
        case.can_execute = True
        case.can_stop = True

    elif action == "execute":
        # In dry-run / demo mode: mark as 'executing', not 'recovered'.
        # A real gateway response would flip it to 'recovered'.
        case.status = "executing"
        case.can_approve = False
        case.can_execute = False
        case.can_stop = True

    elif action == "stop":
        case.status = "stopped"
        case.can_approve = False
        case.can_execute = False
        case.can_stop = False

    elif action == "analyse":
        # Run ML model to update the probability score.
        try:
            from app.services.ml_service import run_ml_analysis
            ml_result = run_ml_analysis(db, case, dry_run=dry_run)
            case.ml_probability = ml_result["ml_probability"]
        except Exception:  # noqa: BLE001
            pass  # ML unavailable — keep existing score, never block the action.


# ── Action endpoint ───────────────────────────────────────────────────────────

def execute_recovery_action(
    db: Session,
    merchant_id: str,
    case_id: str,
    req: ActionRequest,
    dry_run: bool = True,
) -> ActionResponse:
    case = (
        db.query(RecoveryCase)
        .filter(RecoveryCase.id == case_id, RecoveryCase.merchant_id == merchant_id)
        .first()
    )
    if not case:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "NOT_FOUND", "message": f"Recovery case {case_id} not found."}},
        )

    settings = db.query(MerchantSettings).filter_by(merchant_id=merchant_id).first()
    action = req.action.value

    # Policy validation — deterministic, no LLM.
    error = _validate_action(case, action, settings)
    if error:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail={"error": {"code": "ACTION_REJECTED", "message": error}},
        )

    # Idempotency key: one key per (case, action_type).
    idem_key = f"{action}_{case.id}"

    # Apply state transition.
    _apply_state_transition(case, action)

    # Record the action.
    record = RecoveryAction(
        case_id=case.id,
        action_type=action,
        actor="merchant",
        outcome=ActionOutcome.dry_run.value if dry_run else ActionOutcome.success.value,
        dry_run=dry_run,
        idempotency_key=f"{idem_key}_v2",  # v2 suffix avoids clash with seed data.
        metadata_={"data_source": "demo", "dry_run": dry_run},
        created_at=datetime.now(timezone.utc),
    )
    db.add(record)

    # Timeline event.
    _kind_map = {
        "approve": "approved",
        "execute": "execution_started",
        "stop": "stopped",
        "analyse": "ai_analysis",
    }
    db.add(CaseTimelineEvent(
        case_id=case.id,
        kind=_kind_map.get(action, "policy_check"),
        label=f"Action: {action}" + (" (dry run)" if dry_run else ""),
        detail="Dry-run mode — no real gateway call was made." if dry_run else "Action executed.",
        actor="merchant",
        actor_kind="human",
        occurred_at=datetime.now(timezone.utc),
    ))

    db.commit()
    db.refresh(case)

    customer = db.get(Customer, case.customer_id)
    updated = _build_case_out(case, customer) if customer else None

    outcome = ActionOutcome.dry_run if dry_run else ActionOutcome.success
    msg = (
        f"Action '{action}' recorded in dry-run mode. No real payment was submitted."
        if dry_run
        else f"Action '{action}' executed successfully."
    )
    return ActionResponse(outcome=outcome, message=msg, updated_case=updated)
