"""
ML Prediction, SHAP Explainability & Cost-Sensitive Experiment Router.

Endpoints:
- POST /api/ml/predict           — standalone recovery probability + SHAP attribution + Net EV
- GET  /api/ml/status            — model availability & artifact metadata
- GET  /api/ml/explain/{case_id} — causal zero-leakage SHAP explanation for an existing case
- GET  /api/ml/experiments       — multi-model benchmark, cost curve, failure analysis & honesty log
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.recovery import RecoveryCase
from app.models.transaction import Transaction
from app.services.auth_service import AuthContext, require_role
from ml import model as ml_model
from ml.features import extract_causal_features_from_history

router = APIRouter(prefix="/api/ml", tags=["ml"])


class ShapContributionOut(BaseModel):
    feature: str
    label: str
    feature_value: float
    shap_pct: float
    direction: str


class PredictRequest(BaseModel):
    payment_method: str = Field(examples=["upi", "card", "netbanking"])
    failure_reason: str = Field(examples=["insufficient_funds", "network_error"])
    amount_paise: int = Field(ge=0, description="Transaction amount in integer paise")
    priority: str = Field(default="medium", examples=["critical", "high", "medium", "low"])
    risk_category: str = Field(default="medium", examples=["high", "medium", "low"])
    retry_count: int = Field(default=0, ge=0)


class PredictResponse(BaseModel):
    ml_probability: int = Field(ge=0, le=100, description="Recovery probability 0-100")
    confidence: str = Field(description="high | medium | low")
    model_available: bool
    model_id: str
    optimal_threshold: float
    expected_net_recovery_paise: int
    intervention_cost_paise: int
    recommended_action: str
    shap_contributions: list[ShapContributionOut]


class CaseExplainResponse(BaseModel):
    case_id: str
    transaction_id: str
    amount_paise: int
    failure_category: str
    payment_method: str
    model_id: str
    model_available: bool
    probability: int
    base_probability: float
    optimal_threshold: float
    expected_net_recovery_paise: int
    intervention_cost_paise: int
    decision: str
    policy_separation_note: str
    leakage_checked: bool
    prior_tx_used_count: int
    shap_contributions: list[ShapContributionOut]
    shap_sum_check: float


class ModelStatusResponse(BaseModel):
    model_available: bool
    model_path: str
    note: str


@router.post("/predict", response_model=PredictResponse, summary="Predict recovery probability & Net EV")
def predict(
    req: PredictRequest,
    _auth: AuthContext = Depends(require_role("viewer")),
) -> PredictResponse:
    causal = extract_causal_features_from_history(
        payment_method=req.payment_method,
        failure_reason=req.failure_reason,
        amount_paise=req.amount_paise,
        priority=req.priority,
        risk_category=req.risk_category,
        retry_count=req.retry_count,
        created_at=datetime.now(timezone.utc),
    )
    exp = ml_model.explain_prediction(
        causal_features=causal,
        payment_method=req.payment_method,
        failure_reason=req.failure_reason,
        amount_paise=req.amount_paise,
        retry_count=req.retry_count,
    )
    prob = exp["probability"]
    return PredictResponse(
        ml_probability=prob,
        confidence=ml_model.confidence_label(prob),
        model_available=exp["model_available"],
        model_id=exp["model_id"],
        optimal_threshold=exp["optimal_threshold"],
        expected_net_recovery_paise=exp["expected_net_recovery_paise"],
        intervention_cost_paise=exp["intervention_cost_paise"],
        recommended_action=exp["decision"],
        shap_contributions=[ShapContributionOut(**c) for c in exp["shap_contributions"]],
    )


@router.get("/explain/{case_id}", response_model=CaseExplainResponse, summary="SHAP explanation for a recovery case")
def explain_case(
    case_id: str,
    _auth: AuthContext = Depends(require_role("viewer")),
    db: Session = Depends(get_db),
) -> CaseExplainResponse:
    rc = db.query(RecoveryCase).filter(RecoveryCase.id == case_id).first()
    if rc is None:
        raise HTTPException(status_code=404, detail=f"Recovery case '{case_id}' not found.")
    tx = db.query(Transaction).filter(Transaction.id == rc.transaction_id).first()
    if tx is None:
        raise HTTPException(status_code=404, detail=f"Transaction for '{case_id}' not found.")

    # Strict point-in-time query: only transactions strictly earlier than `tx.created_at`
    prior_txs = (
        db.query(Transaction)
        .filter(
            Transaction.merchant_id == rc.merchant_id,
            Transaction.created_at < tx.created_at,
        )
        .order_by(Transaction.created_at.asc())
        .all()
    )
    retry_count = len(rc.actions) if rc.actions else 0
    causal = extract_causal_features_from_history(
        payment_method=tx.payment_method or "other",
        failure_reason=tx.failure_reason or rc.failure_category or "other",
        amount_paise=tx.amount_paise,
        priority=rc.priority,
        risk_category=rc.risk_category,
        retry_count=retry_count,
        created_at=tx.created_at,
        customer_id=tx.customer_id,
        historical_transactions=prior_txs,
    )
    exp = ml_model.explain_prediction(
        causal_features=causal,
        payment_method=tx.payment_method or "other",
        failure_reason=tx.failure_reason or rc.failure_category or "other",
        amount_paise=tx.amount_paise,
        retry_count=retry_count,
    )
    return CaseExplainResponse(
        case_id=rc.id,
        transaction_id=tx.id,
        amount_paise=tx.amount_paise,
        failure_category=rc.failure_category,
        payment_method=tx.payment_method or "other",
        model_id=exp["model_id"],
        model_available=exp["model_available"],
        probability=exp["probability"],
        base_probability=exp["base_probability"],
        optimal_threshold=exp["optimal_threshold"],
        expected_net_recovery_paise=exp["expected_net_recovery_paise"],
        intervention_cost_paise=exp["intervention_cost_paise"],
        decision=exp["decision"],
        policy_separation_note=(
            "ML outputs probability & Net Expected Recovery (₹); the deterministic Policy Engine "
            "independently enforces hard-decline blocks, retry caps, and manual approval limits."
        ),
        leakage_checked=True,
        prior_tx_used_count=len(prior_txs),
        shap_contributions=[ShapContributionOut(**c) for c in exp["shap_contributions"]],
        shap_sum_check=exp["shap_sum_check"],
    )


@router.get("/experiments", summary="Multi-model benchmark, cost curve & failure analysis report")
def list_experiments(_auth: AuthContext = Depends(require_role("viewer"))) -> dict[str, Any]:
    report = ml_model.get_experiment_report()
    if report is None:
        raise HTTPException(
            status_code=404,
            detail="Experiment report not generated yet. Run `python -m ml.train` from backend/.",
        )
    return report


@router.get("/status", response_model=ModelStatusResponse, summary="Model availability status")
def model_status(_auth: AuthContext = Depends(require_role("viewer"))) -> ModelStatusResponse:
    available = ml_model.is_available()
    return ModelStatusResponse(
        model_available=available,
        model_path=str(ml_model.MODEL_PATH),
        note="Model ready" if available else "Run: python -m ml.train  (from backend/)",
    )
