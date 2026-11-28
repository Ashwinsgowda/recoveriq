"""
POST /api/ml/predict — standalone ML prediction endpoint.

Accepts raw case features and returns a recovery probability score.
No DB write — read-only prediction.

GET  /api/ml/status  — reports whether the model is loaded and ready.
"""
from __future__ import annotations

from fastapi import APIRouter
from pydantic import BaseModel, Field

from ml import model as ml_model
from ml.features import extract_features_dict

router = APIRouter(prefix="/api/ml", tags=["ml"])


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


class ModelStatusResponse(BaseModel):
    model_available: bool
    model_path: str
    note: str


@router.post("/predict", response_model=PredictResponse, summary="Predict recovery probability")
def predict(req: PredictRequest) -> PredictResponse:
    features = extract_features_dict(
        payment_method=req.payment_method,
        failure_reason=req.failure_reason,
        amount_paise=req.amount_paise,
        priority=req.priority,
        risk_category=req.risk_category,
        retry_count=req.retry_count,
    )
    probability = ml_model.predict_probability(features)
    available = probability is not None
    if probability is None:
        # Model not trained — return a neutral score
        probability = 50

    return PredictResponse(
        ml_probability=probability,
        confidence=ml_model.confidence_label(probability),
        model_available=available,
    )


@router.get("/status", response_model=ModelStatusResponse, summary="Model availability status")
def model_status() -> ModelStatusResponse:
    from ml.model import MODEL_PATH
    available = ml_model.is_available()
    return ModelStatusResponse(
        model_available=available,
        model_path=str(MODEL_PATH),
        note="Model ready" if available else "Run: python -m ml.train  (from backend/)",
    )
