"""
ML service — called by the recovery router when an 'analyse' action is requested.

Extracts strictly causal point-in-time historical features (`created_at < tx.created_at`),
runs the active trained model (`get_model_label()` — e.g. Gradient Boosted Trees),
computes Expected Net Recovery (₹) and local SHAP attributions, updates `ml_probability`,
and records a timeline event reflecting the actual selected classifier.
"""
from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy.orm import Session

from app.models.base import new_uuid
from app.models.recovery import CaseTimelineEvent, RecoveryCase
from app.models.transaction import Transaction
from ml import model as ml_model
from ml.features import extract_causal_features_from_history


def run_ml_analysis(
    db: Session,
    case: RecoveryCase,
    dry_run: bool = True,
) -> dict:
    """
    Run causal ML diagnosis & SHAP explanation on a recovery case.

    If dry_run=False, persists updated `ml_probability` and appends a timeline event.
    """
    tx = db.get(Transaction, case.transaction_id)
    retry_count = len(case.actions) if case.actions else 0

    if tx is None:
        return {
            "ml_probability": case.ml_probability,
            "confidence": ml_model.confidence_label(case.ml_probability),
            "model_available": False,
            "model_label": ml_model.get_model_label(),
            "dry_run": dry_run,
            "note": "Transaction not found — using existing probability.",
        }

    prior_txs = (
        db.query(Transaction)
        .filter(
            Transaction.merchant_id == case.merchant_id,
            Transaction.created_at < tx.created_at,
        )
        .order_by(Transaction.created_at.asc())
        .all()
    )

    causal_features = extract_causal_features_from_history(
        payment_method=tx.payment_method or "other",
        failure_reason=tx.failure_reason or case.failure_category or "other",
        amount_paise=tx.amount_paise,
        priority=case.priority,
        risk_category=case.risk_category,
        retry_count=retry_count,
        created_at=tx.created_at,
        customer_id=tx.customer_id,
        historical_transactions=prior_txs,
    )
    explanation = ml_model.explain_prediction(
        causal_features=causal_features,
        payment_method=tx.payment_method or "other",
        failure_reason=tx.failure_reason or case.failure_category or "other",
        amount_paise=tx.amount_paise,
        retry_count=retry_count,
    )
    probability = int(explanation["probability"])
    model_available = bool(explanation["model_available"])
    model_label = ml_model.get_model_label()
    confidence = ml_model.confidence_label(probability)
    net_ev_inr = explanation["expected_net_recovery_paise"] / 100.0

    if not dry_run:
        case.ml_probability = probability
        case.expected_recovery_paise = max(0, int(tx.amount_paise * probability / 100))
        case.updated_at = datetime.now(timezone.utc)

        event = CaseTimelineEvent(
            id=new_uuid(),
            case_id=case.id,
            kind="ai_analysis",
            label=f"ML model scored recovery probability at {probability}%",
            detail=(
                f"{model_label} predicted {probability}% recovery probability "
                f"(confidence: {confidence}, Net Expected Recovery: ₹{net_ev_inr:,.2f}). "
                f"Causal history checked: {len(prior_txs)} prior txns before cutoff; "
                f"rail={tx.payment_method}, failure={tx.failure_reason}."
            ),
            actor="revenue_detective",
            actor_kind="ai",
            occurred_at=datetime.now(timezone.utc),
        )
        db.add(event)
        db.commit()
        db.refresh(case)

    return {
        "ml_probability": probability,
        "confidence": confidence,
        "model_available": model_available,
        "model_label": model_label,
        "expected_net_recovery_paise": explanation["expected_net_recovery_paise"],
        "dry_run": dry_run,
    }
