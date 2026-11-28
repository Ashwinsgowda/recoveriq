"""
Generate recovery cases, actions and timeline events for eligible failed transactions.
Recovered revenue is counted ONLY from verified_capture timeline events.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.models.recovery import CaseTimelineEvent, RecoveryAction, RecoveryCase
from app.models.transaction import Transaction
from seed.prng import PRNG
from seed.reference import (
    EVIDENCE,
    FAILURE_LABELS,
    RC_STATUSES,
    RC_STATUS_WEIGHTS,
    RECOMMENDED_ACTION_LABELS,
    RECOMMENDED_ACTIONS,
    RECOMMENDATIONS,
    ROOT_CAUSES,
)


def _priority(amount_paise: int, ml_prob: int) -> str:
    score = (amount_paise // 100) * (ml_prob / 100)
    if score > 50_000:
        return "critical"
    if score > 10_000:
        return "high"
    if score > 2_000:
        return "medium"
    return "low"


def _risk(failure_category: str) -> str:
    high_risk = {"fraud_block", "card_declined"}
    low_risk = {"network_error"}
    if failure_category in high_risk:
        return "high"
    if failure_category in low_risk:
        return "low"
    return "medium"


def seed_recovery(
    db: Session, rng: PRNG, merchant_id: str, transactions: list[Transaction]
) -> list[RecoveryCase]:
    # Idempotency: skip if already seeded.
    existing_count = db.query(RecoveryCase).filter_by(merchant_id=merchant_id).count()
    if existing_count > 0:
        return db.query(RecoveryCase).filter_by(merchant_id=merchant_id).all()

    eligible = [
        tx for tx in transactions
        if tx.status == "failed" and tx.recovery_eligible
    ]

    cases: list[RecoveryCase] = []

    for tx in eligible:
        status = rng.weighted(RC_STATUSES, RC_STATUS_WEIGHTS)
        ml_prob = rng.int(40, 95)
        failure_cat = tx.failure_reason or "network_error"
        # Expected recovery value: ml_prob% of original amount.
        expected_paise = int(tx.amount_paise * ml_prob / 100)

        diagnosis = {
            "is_demo_response": True,
            "root_cause": ROOT_CAUSES.get(failure_cat, "Unknown failure."),
            "recommended_action": RECOMMENDATIONS.get(failure_cat, "Review manually."),
            "recommended_action_type": RECOMMENDED_ACTIONS.get(failure_cat, "retry_charge"),
            "recommended_action_label": RECOMMENDED_ACTION_LABELS.get(
                RECOMMENDED_ACTIONS.get(failure_cat, "retry_charge"), "Review"
            ),
            "confidence": ml_prob,
            "evidence_points": EVIDENCE.get(failure_cat, []),
        }

        can_approve = status in {"open"}
        can_execute = status in {"approved"}
        can_stop = status in {"approved", "executing"}

        case = RecoveryCase(
            merchant_id=merchant_id,
            transaction_id=tx.id,
            customer_id=tx.customer_id,
            amount_paise=tx.amount_paise,
            expected_recovery_paise=expected_paise,
            failure_category=failure_cat,
            failure_category_label=FAILURE_LABELS.get(failure_cat, failure_cat),
            ml_probability=ml_prob,
            priority=_priority(tx.amount_paise, ml_prob),
            risk_category=_risk(failure_cat),
            status=status,
            diagnosis=diagnosis,
            policy_eligibility={
                "is_eligible": status not in {"ineligible"},
                "eligibility_reason": "Policy approved" if status not in {"ineligible"} else "Policy rejected — high risk",
                "max_retries": 3,
                "retries_used": rng.int(0, 2),
                "cooldown_minutes": 60,
                "cooldown_remaining_ms": 0,
                "auto_approval_eligible": ml_prob >= 70,
                "requires_manual_approval": tx.amount_paise > 50_000_00,
            },
            can_approve=can_approve,
            can_execute=can_execute,
            can_stop=can_stop,
            created_at=tx.created_at + timedelta(minutes=rng.int(1, 30)),
            updated_at=tx.created_at + timedelta(minutes=rng.int(31, 120)),
        )
        db.add(case)
        db.flush()

        # Timeline events.
        _add_timeline(db, rng, case, status, tx.created_at)

        # Recovery actions.
        _add_actions(db, rng, case, status)

        cases.append(case)

    db.flush()
    return cases


def _add_timeline(
    db: Session, rng: PRNG, case: RecoveryCase, status: str, tx_time: datetime
) -> None:
    t = case.created_at

    db.add(CaseTimelineEvent(
        case_id=case.id,
        kind="case_opened",
        label="Case opened",
        detail="Revenue Detective flagged this transaction for recovery.",
        actor="revenue_detective",
        actor_kind="ai",
        occurred_at=t,
    ))

    t += timedelta(minutes=rng.int(1, 5))
    db.add(CaseTimelineEvent(
        case_id=case.id,
        kind="ai_analysis",
        label="AI diagnosis complete",
        detail=ROOT_CAUSES.get(case.failure_category, "Failure analysed."),
        actor="root_cause_analyst",
        actor_kind="ai",
        occurred_at=t,
    ))

    t += timedelta(minutes=rng.int(1, 3))
    db.add(CaseTimelineEvent(
        case_id=case.id,
        kind="ai_recommendation",
        label="Recovery strategy recommended",
        detail=RECOMMENDATIONS.get(case.failure_category, "Manual review required."),
        actor="recovery_strategist",
        actor_kind="ai",
        occurred_at=t,
    ))

    t += timedelta(minutes=rng.int(1, 2))
    db.add(CaseTimelineEvent(
        case_id=case.id,
        kind="policy_check",
        label="Policy evaluation",
        detail="Policy engine validated eligibility for recovery.",
        actor="policy_engine",
        actor_kind="policy",
        occurred_at=t,
    ))

    if status in {"approved", "executing", "recovered", "stopped"}:
        t += timedelta(minutes=rng.int(5, 60))
        db.add(CaseTimelineEvent(
            case_id=case.id,
            kind="approved",
            label="Recovery approved",
            detail="Recovery action approved by policy or manual review.",
            actor="recovery_executor",
            actor_kind="policy",
            occurred_at=t,
        ))

    if status in {"executing", "recovered"}:
        t += timedelta(minutes=rng.int(2, 10))
        db.add(CaseTimelineEvent(
            case_id=case.id,
            kind="execution_started",
            label="Recovery execution started",
            detail="Recovery action submitted to payment gateway.",
            actor="recovery_executor",
            actor_kind="gateway",
            occurred_at=t,
        ))

    if status == "recovered":
        t += timedelta(minutes=rng.int(5, 30))
        # Only verified_capture counts as recovered revenue.
        db.add(CaseTimelineEvent(
            case_id=case.id,
            kind="verified_capture",
            label="Payment captured — recovery verified",
            detail="Funds captured and confirmed by acquiring bank. Revenue counted.",
            actor="gateway",
            actor_kind="gateway",
            amount_paise=case.amount_paise,
            occurred_at=t,
        ))

    if status == "failed":
        t += timedelta(minutes=rng.int(30, 120))
        db.add(CaseTimelineEvent(
            case_id=case.id,
            kind="recovery_failed",
            label="Recovery failed — all attempts exhausted",
            detail="Maximum retries reached with no successful capture.",
            actor="recovery_executor",
            actor_kind="policy",
            occurred_at=t,
        ))

    if status == "stopped":
        t += timedelta(minutes=rng.int(10, 60))
        db.add(CaseTimelineEvent(
            case_id=case.id,
            kind="stopped",
            label="Recovery stopped",
            detail="Recovery manually stopped.",
            actor="merchant",
            actor_kind="human",
            occurred_at=t,
        ))

    if status == "ineligible":
        t += timedelta(minutes=rng.int(1, 5))
        db.add(CaseTimelineEvent(
            case_id=case.id,
            kind="ineligible",
            label="Ineligible — policy rejected",
            detail="Case does not meet recovery policy criteria.",
            actor="policy_engine",
            actor_kind="policy",
            occurred_at=t,
        ))


def _add_actions(
    db: Session, rng: PRNG, case: RecoveryCase, status: str
) -> None:
    if status == "open":
        db.add(RecoveryAction(
            case_id=case.id,
            action_type="analyse",
            actor="system",
            outcome="success",
            dry_run=False,
            idempotency_key=f"analyse_{case.id}",
            metadata_={"agent": "root_cause_analyst", "data_source": "demo"},
            created_at=case.created_at,
        ))

    elif status in {"approved", "executing", "recovered", "stopped", "failed"}:
        db.add(RecoveryAction(
            case_id=case.id,
            action_type="analyse",
            actor="system",
            outcome="success",
            dry_run=False,
            idempotency_key=f"analyse_{case.id}",
            metadata_={"agent": "root_cause_analyst", "data_source": "demo"},
            created_at=case.created_at,
        ))
        db.add(RecoveryAction(
            case_id=case.id,
            action_type="approve",
            actor="recovery_executor",
            outcome="success",
            dry_run=False,
            idempotency_key=f"approve_{case.id}",
            metadata_={"policy": "auto_approve", "data_source": "demo"},
            created_at=case.created_at + timedelta(minutes=rng.int(5, 60)),
        ))

    if status in {"recovered", "failed"}:
        db.add(RecoveryAction(
            case_id=case.id,
            action_type="execute",
            actor="recovery_executor",
            outcome="success" if status == "recovered" else "error",
            dry_run=False,
            idempotency_key=f"execute_{case.id}",
            metadata_={"data_source": "demo", "gateway": "razorpay"},
            created_at=case.created_at + timedelta(minutes=rng.int(60, 180)),
        ))

    if status == "stopped":
        db.add(RecoveryAction(
            case_id=case.id,
            action_type="stop",
            actor="merchant",
            outcome="success",
            dry_run=False,
            idempotency_key=f"stop_{case.id}",
            metadata_={"data_source": "demo"},
            created_at=case.updated_at,
        ))
