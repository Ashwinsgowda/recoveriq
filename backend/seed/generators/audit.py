"""
Generate audit log entries across all domains.
Audit logs are immutable — no UPDATE or DELETE operations are issued.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.models.audit import AuditLog
from app.models.recovery import RecoveryCase
from app.models.transaction import Transaction
from seed.prng import PRNG

_EVENT_TYPES = [
    "payment_state_change",
    "ai_analysis",
    "policy_decision",
    "approval",
    "recovery_execution",
    "webhook_processing",
    "reconciliation",
    "setting_change",
    "user_action",
]

_RESULTS = ["success", "success", "success", "failure", "pending", "skipped"]


def seed_audit(
    db: Session,
    rng: PRNG,
    merchant_id: str,
    transactions: list[Transaction],
    cases: list[RecoveryCase],
) -> list[AuditLog]:
    # Idempotency.
    if db.query(AuditLog).filter_by(merchant_id=merchant_id).count() > 0:
        return db.query(AuditLog).filter_by(merchant_id=merchant_id).all()

    logs: list[AuditLog] = []

    # ~2 audit log entries per recovery case.
    sample_cases = rng.sample(cases, min(len(cases), 200))
    for case in sample_cases:
        for event_type in ["ai_analysis", "recovery_execution"]:
            result = rng.pick(_RESULTS)
            actor_kind = "agent" if event_type == "ai_analysis" else "system"
            actor_id = "root_cause_analyst" if event_type == "ai_analysis" else "recovery_executor"
            actor_name = "Root Cause Analyst" if event_type == "ai_analysis" else "Recovery Executor"

            log = AuditLog(
                merchant_id=merchant_id,
                actor_kind=actor_kind,
                actor_id=actor_id,
                actor_name=actor_name,
                event_type=event_type,
                case_id=case.id,
                transaction_id=case.transaction_id,
                action_id=None,
                result=result,
                summary=_summary(event_type, result, case.failure_category),
                metadata_={"data_source": "demo", "case_status": case.status},
                duration_ms=rng.int(50, 2000),
                data_source="demo",
                occurred_at=case.created_at + timedelta(minutes=rng.int(1, 60)),
            )
            db.add(log)
            logs.append(log)

    # ~1 payment state change per 5 transactions.
    sample_txs = rng.sample(transactions, min(len(transactions), 200))
    for tx in sample_txs:
        log = AuditLog(
            merchant_id=merchant_id,
            actor_kind="system",
            actor_id="gateway",
            actor_name="Payment Gateway",
            event_type="payment_state_change",
            case_id=None,
            transaction_id=tx.id,
            action_id=None,
            result="success" if tx.status == "captured" else "failure",
            summary=f"Transaction {tx.external_id} moved to '{tx.status}'.",
            metadata_={
                "data_source": "demo",
                "payment_method": tx.payment_method,
                "amount_paise": tx.amount_paise,
                "failure_reason": tx.failure_reason,
            },
            duration_ms=rng.int(10, 500),
            data_source="demo",
            occurred_at=tx.created_at + timedelta(seconds=rng.int(5, 30)),
        )
        db.add(log)
        logs.append(log)

    # Webhook processing entries.
    for _ in range(80):
        result = rng.pick(_RESULTS)
        log = AuditLog(
            merchant_id=merchant_id,
            actor_kind="webhook",
            actor_id="razorpay_webhook",
            actor_name="Razorpay Webhook",
            event_type="webhook_processing",
            result=result,
            summary="Webhook event received and processed." if result == "success" else "Webhook processing failed — retrying.",
            metadata_={"data_source": "demo", "event": rng.pick(["payment.captured", "payment.failed", "subscription.charged"])},
            duration_ms=rng.int(5, 150),
            data_source="demo",
            occurred_at=datetime.now(timezone.utc) - timedelta(hours=rng.int(1, 720)),
        )
        db.add(log)
        logs.append(log)

    # Reconciliation entries.
    for _ in range(30):
        result = rng.pick(["success", "success", "pending"])
        log = AuditLog(
            merchant_id=merchant_id,
            actor_kind="system",
            actor_id="reconciliation_engine",
            actor_name="Reconciliation Engine",
            event_type="reconciliation",
            result=result,
            summary="Daily reconciliation run." if result == "success" else "Reconciliation pending — awaiting bank confirmation.",
            metadata_={"data_source": "demo"},
            duration_ms=rng.int(500, 5000),
            data_source="demo",
            occurred_at=datetime.now(timezone.utc) - timedelta(days=rng.int(0, 30)),
        )
        db.add(log)
        logs.append(log)

    db.flush()
    return logs


def _summary(event_type: str, result: str, failure_category: str) -> str:
    if event_type == "ai_analysis":
        return (
            f"AI analysis completed for {failure_category} failure — {result}."
            if result == "success"
            else f"AI analysis failed for {failure_category} failure."
        )
    if event_type == "recovery_execution":
        return (
            "Recovery action executed successfully — payment captured."
            if result == "success"
            else "Recovery execution failed — funds not captured."
        )
    return f"{event_type} — {result}."
