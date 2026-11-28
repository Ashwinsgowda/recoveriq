"""
Model loader — loads the trained model once at startup and exposes predict().

The model file is optional: if it doesn't exist, predict() returns None
and callers must fall back gracefully (e.g. keep the seed-generated value).
"""
from __future__ import annotations

from pathlib import Path
from typing import Optional

MODEL_PATH = Path(__file__).parent / "recovery_model.joblib"

_model = None          # loaded lazily on first call
_model_loaded = False  # track whether we already tried to load


def _load() -> None:
    global _model, _model_loaded
    if _model_loaded:
        return
    _model_loaded = True
    if not MODEL_PATH.exists():
        print(f"[ML] No model file at {MODEL_PATH} — predictions disabled. Run: python -m ml.train")
        return
    try:
        import joblib
        _model = joblib.load(MODEL_PATH)
        print(f"[ML] Model loaded from {MODEL_PATH}")
    except Exception as exc:  # noqa: BLE001
        print(f"[ML] Failed to load model: {exc}")


def is_available() -> bool:
    _load()
    return _model is not None


def predict_probability(features: list[int | float]) -> Optional[int]:
    """
    Returns recovery probability as an integer 0-100, or None if the
    model is not available.
    """
    _load()
    if _model is None:
        return None
    try:
        import numpy as np
        X = np.array([features], dtype=float)
        prob = _model.predict_proba(X)[0][1]      # probability of class 1 (recovered)
        return max(0, min(100, int(round(prob * 100))))
    except Exception as exc:  # noqa: BLE001
        print(f"[ML] Prediction error: {exc}")
        return None


def confidence_label(probability: int) -> str:
    """Maps 0-100 probability to a human-readable confidence level."""
    if probability >= 75:
        return "high"
    if probability >= 45:
        return "medium"
    return "low"
