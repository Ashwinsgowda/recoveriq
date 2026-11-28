"""
ML service — called by the recovery router when an 'analyse' action is requested.

Loads the trained model, runs prediction, updates the case's ml_probability,
and appends a timeline event recording the ML score.
"""
from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy.orm import Session

from app.models.base import new_uuid
from app.models.recovery import CaseTimelineEvent, RecoveryCase
from app.models.transaction import Transaction
from ml.features import extract_features
from ml import model as ml_model


def run_ml_analysis(
    db: Session,
    case: RecoveryCase,
    dry_run: bool = True,
) -> dict:
    """
    Run the ML model on a recovery case.

    Returns a dict with:
        ml_probability  — int 0-100
        confidence      — "high" | "medium" | "low"
        model_available — bool
        dry_run         — bool

    If dry_run=False, writes the new ml_probability to the DB and
    appends a timeline event.  Never makes real payment gateway calls.
    """
    tx = db.get(Transaction, case.transaction_id)
    retry_count = len(case.actions) if case.actions else 0

    if tx is None:
        return {
            "ml_probability": case.ml_probability,
            "confidence": ml_model.confidence_label(case.ml_probability),
            "model_available": False,
            "dry_run": dry_run,
            "note": "Transaction not found — using existing probability.",
        }

    features = extract_features(case, tx, retry_count)
    probability = ml_model.predict_probability(features)
    model_available = probability is not None

    if probability is None:
        # Model not trained yet — keep existing seed value
        probability = case.ml_probability

    confidence = ml_model.confidence_label(probability)

    if not dry_run:
        # Update the case's ML probability
        case.ml_probability = probability
        case.updated_at = datetime.now(timezone.utc)

        # Append timeline event
        event = CaseTimelineEvent(
            id=new_uuid(),
            case_id=case.id,
            kind="ai_analysis",
            label=f"ML model scored recovery probability at {probability}%",
            detail=(
                f"RandomForest classifier predicted {probability}% recovery probability "
                f"(confidence: {confidence}). "
                f"Features: payment_method={tx.payment_method}, "
                f"failure={tx.failure_reason}, "
                f"amount=₹{tx.amount_paise // 100}."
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
        "dry_run": dry_run,
    }
