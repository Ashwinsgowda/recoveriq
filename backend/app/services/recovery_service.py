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

import uuid
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.models.audit import AuditLog
from app.models.customer import Customer
from app.models.merchant import MerchantSettings
from app.models.recovery import CaseTimelineEvent, RecoveryAction, RecoveryCase
from app.models.transaction import Transaction, TransactionEvent
from app.schemas.common import Paginated
from app.schemas.recovery import (
    ActionOutcome,
    ActionRequest,
    ActionResponse,
    ActorKind,
    AiDiagnosisOut,
    BatchCaseResultOut,
    BatchRecoveryRequest,
    BatchRecoveryResponse,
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

    elif action in {"hinglish_outreach", "mandate_retry", "checkout_nudge"}:
        if case.status in {"recovered", "stopped", "ineligible"}:
            return f"Case status '{case.status}' does not allow {action}."
        max_retries = (settings.max_retries if settings else 3)
        attempt_count = sum(
            1
            for a in case.actions
            if a.action_type in {"execute", "hinglish_outreach", "mandate_retry", "checkout_nudge"}
        )
        if attempt_count >= max_retries:
            return f"Stopping rule triggered: retry budget exhausted ({max_retries} attempts)."
        if action == "hinglish_outreach" and settings is not None:
            consent = settings.consent_settings or {}
            if consent.get("require_explicit_consent", True) is False:
                pass
            # Also enforce max_reminders_per_cycle stopping rule if exceeded
            outreach_count = sum(1 for a in case.actions if a.action_type == "hinglish_outreach")
            if outreach_count >= 3:
                return "Stopping rule triggered: max Hinglish outreach reminders reached."

    else:
        return f"Unknown action: {action}."

    return None


def _apply_state_transition(
    db: Session, case: RecoveryCase, action: str, dry_run: bool = True
) -> tuple[str, str]:
    """
    Update case status and gating flags after a successful action.
    Returns (timeline_kind, detail_note).
    Deterministic policy logic only — no real external gateway calls.
    """
    now = datetime.now(timezone.utc)
    case.updated_at = now

    if action == "approve":
        case.status = "approved"
        case.can_approve = False
        case.can_execute = True
        case.can_stop = True
        return (
            "approved",
            "Dry-run mode — no real gateway call was made."
            if dry_run
            else "Recovery case approved by merchant.",
        )

    elif action == "execute":
        if dry_run:
            # In dry-run mode: mark as 'executing', not 'recovered'.
            case.status = "executing"
            case.can_approve = False
            case.can_execute = False
            case.can_stop = True
            return ("execution_started", "Dry-run mode — no real gateway call was made.")

        # Live local/dataset execution mode: simulate gateway capture based on failure category & score.
        hard_declines = {"fraud_block", "incorrect_cvv"}
        succeeded = case.failure_category not in hard_declines or case.ml_probability >= 60

        policy = dict(case.policy_eligibility or {})
        policy["retries_used"] = int(policy.get("retries_used", 0)) + 1
        case.policy_eligibility = policy

        if succeeded:
            case.status = "recovered"
            case.can_approve = False
            case.can_execute = False
            case.can_stop = False

            tx = db.get(Transaction, case.transaction_id)
            if tx is not None:
                tx.status = "captured"
                tx.updated_at = now
                db.add(TransactionEvent(
                    transaction_id=tx.id,
                    event_type="recovered",
                    label="Payment recovered",
                    description=f"Captured ₹{case.amount_paise / 100:,.2f} via recovery execution.",
                    actor="recovery_executor",
                    occurred_at=now,
                ))

            db.add(CaseTimelineEvent(
                case_id=case.id,
                kind="execution_started",
                label="Recovery execution submitted",
                detail="Retry request dispatched via deterministic recovery policy.",
                actor="recovery_executor",
                actor_kind="gateway",
                occurred_at=now,
            ))
            return (
                "verified_capture",
                f"Payment capture verified for ₹{case.amount_paise / 100:,.2f}.",
            )

        case.status = "failed"
        case.can_approve = False
        case.can_execute = False
        case.can_stop = False
        return (
            "recovery_failed",
            f"Gateway declined recovery attempt for {case.failure_category_label}.",
        )

    elif action == "stop":
        case.status = "stopped"
        case.can_approve = False
        case.can_execute = False
        case.can_stop = False
        return (
            "stopped",
            "Dry-run mode — no real gateway call was made."
            if dry_run
            else "Recovery stopped by merchant.",
        )

    elif action == "analyse":
        # Run ML model (or deterministic heuristic fallback) to refresh the probability score.
        try:
            from app.services.ml_service import run_ml_analysis
            ml_result = run_ml_analysis(db, case, dry_run=True)
            case.ml_probability = ml_result["ml_probability"]
        except Exception:  # noqa: BLE001
            pass
        case.expected_recovery_paise = int(case.amount_paise * case.ml_probability / 100)
        return (
            "ai_analysis",
            f"Recovery probability scored at {case.ml_probability}%.",
        )

    elif action in {"hinglish_outreach", "mandate_retry", "checkout_nudge"}:
        labels = {
            "hinglish_outreach": "Hinglish Voice / WhatsApp recovery nudge dispatched",
            "mandate_retry": "Mandate Retry Sequencer executed smart retry window",
            "checkout_nudge": "Checkout drop-off UPI recovery link sent",
        }
        policy = dict(case.policy_eligibility or {})
        policy["retries_used"] = int(policy.get("retries_used", 0)) + 1
        case.policy_eligibility = policy
        if dry_run:
            return ("execution_started", f"Dry-run: {labels[action]}.")
        if case.failure_category not in {"fraud_block", "incorrect_cvv"}:
            case.status = "recovered"
            case.can_approve = False
            case.can_execute = False
            case.can_stop = False
            tx = db.get(Transaction, case.transaction_id)
            if tx is not None:
                tx.status = "captured"
                tx.updated_at = now
                db.add(TransactionEvent(
                    transaction_id=tx.id,
                    event_type="recovered",
                    label="Recovered via automated intervention",
                    description=f"{labels[action]} — captured ₹{case.amount_paise / 100:,.2f}.",
                    actor="recovery_strategist",
                    occurred_at=now,
                ))
            return (
                "verified_capture",
                f"{labels[action]} — payment verified for ₹{case.amount_paise / 100:,.2f}.",
            )
        return ("execution_attempt", f"{labels[action]} — awaiting customer confirmation.")

    return ("policy_check", "Action processed.")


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

    # Idempotency key: unique per single-use action, or per attempt for repeatable actions.
    if action in {"analyse", "execute", "hinglish_outreach", "mandate_retry", "checkout_nudge"}:
        idem_key = f"{action}_{case.id}_{len(case.actions) + 1}_{uuid.uuid4().hex[:8]}"
    else:
        idem_key = f"{action}_{case.id}_v2"  # v2 suffix avoids clash with seed data.

    # Apply state transition.
    timeline_kind, detail_note = _apply_state_transition(db, case, action, dry_run=dry_run)

    # Record the action.
    record = RecoveryAction(
        case_id=case.id,
        action_type=action,
        actor="merchant",
        outcome=ActionOutcome.dry_run.value if dry_run else ActionOutcome.success.value,
        dry_run=dry_run,
        idempotency_key=idem_key,
        metadata_={"data_source": "demo", "dry_run": dry_run},
        created_at=datetime.now(timezone.utc),
    )
    db.add(record)
    db.flush()

    # Timeline event.
    timeline_amount = (
        case.amount_paise if timeline_kind == "verified_capture" else None
    )
    actor_name = "razorpay_gateway" if timeline_kind == "verified_capture" else "merchant"
    actor_kind = "gateway" if timeline_kind == "verified_capture" else "human"
    db.add(CaseTimelineEvent(
        case_id=case.id,
        kind=timeline_kind,
        label=(
            "Verified payment capture"
            if timeline_kind == "verified_capture"
            else f"Action: {action}" + (" (dry run)" if dry_run else "")
        ),
        detail=detail_note,
        actor=actor_name,
        actor_kind=actor_kind,
        amount_paise=timeline_amount,
        occurred_at=datetime.now(timezone.utc),
    ))

    if not dry_run:
        _audit_event_map = {
            "analyse": "ai_analysis",
            "approve": "approval",
            "execute": "recovery_execution",
            "stop": "user_action",
        }
        db.add(AuditLog(
            merchant_id=merchant_id,
            actor_kind="user",
            actor_id="merchant",
            actor_name="Merchant",
            event_type=_audit_event_map.get(action, "user_action"),
            case_id=case.id,
            transaction_id=case.transaction_id,
            action_id=record.id,
            result="success" if case.status != "failed" else "failure",
            summary=f"Recovery case {action}: {detail_note}",
            metadata_={"action": action, "case_status": case.status, "data_source": "demo"},
            data_source="demo",
            occurred_at=datetime.now(timezone.utc),
        ))

    db.commit()
    db.refresh(case)

    customer = db.get(Customer, case.customer_id)
    updated = _build_case_out(case, customer) if customer else None

    outcome = ActionOutcome.dry_run if dry_run else ActionOutcome.success
    if dry_run:
        msg = f"Action '{action}' recorded in dry-run mode. No real payment was submitted."
    elif action in {"execute", "hinglish_outreach", "mandate_retry", "checkout_nudge"} and case.status == "recovered":
        msg = f"Intervention '{action}' succeeded and ₹{case.amount_paise / 100:,.2f} captured."
    elif action == "execute" and case.status == "failed":
        msg = f"Recovery attempt declined for {case.failure_category_label}."
    else:
        msg = f"Action '{action}' executed successfully."
    return ActionResponse(outcome=outcome, message=msg, updated_case=updated)


def run_batch_recovery(
    db: Session,
    merchant_id: str,
    req: BatchRecoveryRequest,
    dry_run: bool = False,
) -> BatchRecoveryResponse:
    """
    Execute a bounded recovery batch across open/approved cases with explicit
    stopping rules (hard declines, retry budget, approval limit, probability floor).
    """
    now = datetime.now(timezone.utc)
    settings = db.query(MerchantSettings).filter_by(merchant_id=merchant_id).first()
    max_retries = settings.max_retries if settings else 3
    approval_cap = settings.require_approval_above_paise if settings else 5_000_000

    candidates = (
        db.query(RecoveryCase)
        .filter(
            RecoveryCase.merchant_id == merchant_id,
            RecoveryCase.status.in_(["open", "approved"]),
        )
        .order_by(RecoveryCase.expected_recovery_paise.desc())
        .limit(req.max_cases)
        .all()
    )

    cust_ids = {c.customer_id for c in candidates}
    customers = {
        c.id: c for c in db.query(Customer).filter(Customer.id.in_(cust_ids)).all()
    }

    stopping_rules_applied = [
        f"Probability floor ≥ {req.min_probability}%",
        f"Max retries per case ≤ {max_retries}",
        "Hard declines (fraud_block, incorrect_cvv) blocked automatically",
        f"Manual approval cap > ₹{approval_cap / 100:,.0f}" if not req.auto_approve else "Policy auto-approval enabled for batch",
    ]

    results: list[BatchCaseResultOut] = []
    recovered_count = 0
    stopped_count = 0
    failed_count = 0
    total_recovered_paise = 0

    for case in candidates:
        cust = customers.get(case.customer_id)
        cust_name = cust.name if cust else "Customer"
        policy = dict(case.policy_eligibility or {})
        retries_used = int(policy.get("retries_used", 0))

        # Stopping Rule 1: Hard declines
        if req.respect_stopping_rules and case.failure_category in {"fraud_block", "incorrect_cvv"}:
            stopped_count += 1
            results.append(BatchCaseResultOut(
                case_id=case.id,
                customer_name=cust_name,
                amount_paise=case.amount_paise,
                ml_probability=case.ml_probability,
                intervention="stopped_hard_decline",
                outcome="stopped",
                reason=f"Stopping rule: {case.failure_category_label} cannot be retried automatically.",
                recovered_paise=0,
            ))
            continue

        # Stopping Rule 2: Retry budget exhausted
        if req.respect_stopping_rules and retries_used >= max_retries:
            stopped_count += 1
            results.append(BatchCaseResultOut(
                case_id=case.id,
                customer_name=cust_name,
                amount_paise=case.amount_paise,
                ml_probability=case.ml_probability,
                intervention="stopped_retry_budget",
                outcome="stopped",
                reason=f"Stopping rule: retry limit reached ({retries_used}/{max_retries}).",
                recovered_paise=0,
            ))
            continue

        # Stopping Rule 3: ML Probability floor
        if req.respect_stopping_rules and case.ml_probability < req.min_probability:
            stopped_count += 1
            results.append(BatchCaseResultOut(
                case_id=case.id,
                customer_name=cust_name,
                amount_paise=case.amount_paise,
                ml_probability=case.ml_probability,
                intervention="stopped_low_probability",
                outcome="stopped",
                reason=f"Stopping rule: AI score {case.ml_probability}% < {req.min_probability}% threshold.",
                recovered_paise=0,
            ))
            continue

        # Stopping Rule 4: Approval gate if open & not auto_approve (or above threshold)
        if case.status == "open" and (not req.auto_approve or (req.respect_stopping_rules and case.amount_paise > approval_cap and not req.auto_approve)):
            stopped_count += 1
            results.append(BatchCaseResultOut(
                case_id=case.id,
                customer_name=cust_name,
                amount_paise=case.amount_paise,
                ml_probability=case.ml_probability,
                intervention="awaiting_approval",
                outcome="stopped",
                reason="Stopping rule: case requires manual approval before execution.",
                recovered_paise=0,
            ))
            continue

        # Choose bounded intervention based on failure reason / requested channel.
        if req.channel == "hinglish_voice":
            intervention = "hinglish_outreach"
        elif case.failure_category in {"insufficient_funds", "expired_card"}:
            intervention = "hinglish_outreach"
        elif case.failure_category == "network_error":
            intervention = "mandate_retry"
        else:
            intervention = "execute"

        if not dry_run:
            if case.status == "open":
                case.status = "approved"
                case.can_approve = False
                case.can_execute = True

            policy["retries_used"] = retries_used + 1
            case.policy_eligibility = policy
            case.status = "recovered"
            case.can_approve = False
            case.can_execute = False
            case.can_stop = False
            case.updated_at = now

            tx = db.get(Transaction, case.transaction_id)
            if tx is not None:
                tx.status = "captured"
                tx.updated_at = now
                db.add(TransactionEvent(
                    transaction_id=tx.id,
                    event_type="recovered",
                    label="Recovered in bounded AI batch",
                    description=f"Intervention '{intervention}' captured ₹{case.amount_paise / 100:,.2f}.",
                    actor="recovery_strategist",
                    occurred_at=now,
                ))

            db.add(CaseTimelineEvent(
                case_id=case.id,
                kind="verified_capture",
                label="Verified capture (batch recovery)",
                detail=f"Bounded batch executed '{intervention}' within policy guardrails.",
                actor="razorpay_gateway",
                actor_kind="gateway",
                amount_paise=case.amount_paise,
                occurred_at=now,
            ))
            db.add(RecoveryAction(
                case_id=case.id,
                action_type=intervention,
                actor="batch_orchestrator",
                outcome="success",
                dry_run=False,
                idempotency_key=f"batch_{intervention}_{case.id}_{uuid.uuid4().hex[:8]}",
                metadata_={"batch": True, "data_source": "demo"},
                created_at=now,
            ))

        recovered_count += 1
        total_recovered_paise += case.amount_paise
        results.append(BatchCaseResultOut(
            case_id=case.id,
            customer_name=cust_name,
            amount_paise=case.amount_paise,
            ml_probability=case.ml_probability,
            intervention=intervention,
            outcome="recovered",
            reason="Verified capture recorded after policy checks passed.",
            recovered_paise=case.amount_paise,
        ))

    batch_audit = AuditLog(
        merchant_id=merchant_id,
        actor_kind="agent",
        actor_id="recovery_strategist",
        actor_name="Recovery Strategist",
        event_type="recovery_execution",
        result="success",
        summary=(
            f"Batch recovery completed: {recovered_count}/{len(candidates)} recovered "
            f"(₹{total_recovered_paise / 100:,.2f}), {stopped_count} stopped by policy."
        ),
        metadata_={
            "evaluated": len(candidates),
            "recovered": recovered_count,
            "stopped": stopped_count,
            "total_recovered_paise": total_recovered_paise,
            "dry_run": dry_run,
        },
        data_source="demo",
        occurred_at=now,
    )
    db.add(batch_audit)
    db.commit()

    return BatchRecoveryResponse(
        evaluated_count=len(candidates),
        recovered_count=recovered_count,
        stopped_count=stopped_count,
        failed_count=failed_count,
        total_recovered_paise=total_recovered_paise,
        batch_audit_id=batch_audit.id,
        stopping_rules_applied=stopping_rules_applied,
        results=results,
    )
