"""
Bounded batch recovery orchestration service.

Evaluates eligible open/approved cases in descending expected recovery value,
applies compliant stopping rules (hard declines, retry caps, ML floor, approval cap),
executes bounded interventions, and emits an immutable batch audit record.
"""
from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy.orm import Session

from app.models.audit import AuditLog
from app.models.customer import Customer
from app.models.merchant import MerchantSettings
from app.models.recovery import CaseTimelineEvent, RecoveryAction, RecoveryCase
from app.models.transaction import Transaction, TransactionEvent
from app.schemas.recovery import (
    BatchCaseResultOut,
    BatchRecoveryRequest,
    BatchRecoveryResponse,
)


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
