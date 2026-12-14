"""
Model loader, cost-sensitive predictor, and exact local SHAP explainer.
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Optional

import numpy as np

from ml.features import (
    CAUSAL_FEATURE_LABELS,
    CAUSAL_FEATURE_NAMES,
    compute_intervention_cost_paise,
    expected_net_recovery_paise,
)

MODEL_PATH = Path(__file__).parent / "recovery_model.joblib"
REPORT_PATH = Path(__file__).parent / "experiment_report.json"

_bundle: dict[str, Any] | None = None
_model_loaded = False


def _load() -> None:
    global _bundle, _model_loaded
    if _model_loaded:
        return
    _model_loaded = True
    if not MODEL_PATH.exists():
        print(f"[ML] No model file at {MODEL_PATH} — using deterministic fallback. Run: python -m ml.train")
        return
    try:
        import joblib
        loaded = joblib.load(MODEL_PATH)
        if isinstance(loaded, dict) and "model" in loaded:
            _bundle = loaded
        else:
            _bundle = {
                "version": "1.0-legacy",
                "winner_id": "legacy_model",
                "model": loaded,
                "feature_names": [],
                "optimal_threshold": 0.50,
            }
    except Exception as exc:  # noqa: BLE001
        print(f"[ML] Failed to load model: {exc}")


def is_available() -> bool:
    _load()
    return _bundle is not None


def get_optimal_threshold() -> float:
    _load()
    if _bundle is None:
        return 0.55
    return float(_bundle.get("optimal_threshold", 0.55))


def get_model_label() -> str:
    _load()
    if _bundle is not None and _bundle.get("winner_label"):
        return str(_bundle["winner_label"])
    report = get_experiment_report()
    if report and isinstance(report.get("selected_model"), dict):
        return str(report["selected_model"].get("label") or "Gradient Boosted Trees (Cost-Optimized)")
    return "Gradient Boosted Trees (Cost-Optimized)"


def predict_probability(features: list[int | float]) -> Optional[int]:
    """
    Returns recovery probability as an integer 0-100, or None if no model is loaded.
    """
    _load()
    if _bundle is None:
        return None
    mdl = _bundle["model"]
    expected_len = len(_bundle.get("feature_names") or [])
    if expected_len and len(features) != expected_len:
        # Pad or slice safely if a legacy 9-feature caller invokes predict_probability
        vec = list(features)[:expected_len] + [0.0] * max(0, expected_len - len(features))
    else:
        vec = list(features)
    try:
        X = np.array([vec], dtype=float)
        probs = mdl.predict_proba(X)
        # Support both custom 1D predict_proba and sklearn 2D predict_proba
        prob = float(probs[0][1]) if getattr(probs, "ndim", 1) == 2 else float(probs[0])
        return max(0, min(100, int(round(prob * 100))))
    except Exception as exc:  # noqa: BLE001
        print(f"[ML] Prediction error: {exc}")
        return None


def explain_prediction(
    *,
    causal_features: list[float],
    payment_method: str,
    failure_reason: str,
    amount_paise: int,
    retry_count: int,
) -> dict[str, Any]:
    """
    Return probability, local additive SHAP feature contributions, and
    business cost-benefit decision metrics.
    """
    _load()
    cost_paise = compute_intervention_cost_paise(payment_method, amount_paise, retry_count)
    opt_thresh = get_optimal_threshold()

    if _bundle is not None and hasattr(_bundle["model"], "explain_row") and len(causal_features) == len(CAUSAL_FEATURE_NAMES):
        mdl = _bundle["model"]
        x = np.array(causal_features, dtype=float)
        base_prob, phi = mdl.explain_row(x)
        pred_prob = float(mdl.predict_proba(np.array([x]))[0])
        model_id = str(_bundle.get("winner_id", "gradient_boosted_trees"))
        model_available = True
    else:
        # Transparent calibrated heuristic fallback when joblib artifact is absent
        is_hard = failure_reason in {"fraud_block", "incorrect_cvv"}
        is_upi = payment_method == "upi"
        base_prob = 0.45
        raw_phi = {
            "is_hard_decline": -0.35 if is_hard else 0.05,
            "is_soft_decline": 0.16 if not is_hard else -0.05,
            "has_upi": 0.11 if is_upi else -0.02,
            "retry_count": -0.08 * min(retry_count, 4),
            "customer_prior_capture_rate": (causal_features[11] - 0.5) * 0.22 if len(causal_features) > 11 else 0.0,
            "is_salary_window": 0.06 if (len(causal_features) > 14 and causal_features[14] > 0) else -0.01,
        }
        phi = np.array([raw_phi.get(name, 0.0) for name in CAUSAL_FEATURE_NAMES], dtype=float)
        pred_prob = float(np.clip(base_prob + phi.sum(), 0.03, 0.96))
        model_id = "calibrated_policy_fallback"
        model_available = False

    net_ev_paise = expected_net_recovery_paise(pred_prob, amount_paise, cost_paise)
    is_hard_decline = failure_reason in {"fraud_block", "incorrect_cvv"}
    passes_threshold = (pred_prob >= opt_thresh) and (net_ev_paise > 0) and (not is_hard_decline)

    contributions = []
    for fname, val, contrib in zip(CAUSAL_FEATURE_NAMES, causal_features, phi):
        contributions.append({
            "feature": fname,
            "label": CAUSAL_FEATURE_LABELS.get(fname, fname),
            "feature_value": round(float(val), 4),
            "shap_pct": round(float(contrib) * 100.0, 2),
            "direction": "positive" if contrib >= 0 else "negative",
        })
    contributions.sort(key=lambda c: abs(c["shap_pct"]), reverse=True)

    return {
        "model_id": model_id,
        "model_available": model_available,
        "probability": max(0, min(100, int(round(pred_prob * 100)))),
        "raw_probability": round(pred_prob, 4),
        "base_probability": round(float(base_prob), 4),
        "optimal_threshold": round(opt_thresh, 2),
        "expected_net_recovery_paise": net_ev_paise,
        "intervention_cost_paise": cost_paise,
        "decision": "block_hard_decline" if is_hard_decline else ("recover" if passes_threshold else "hold_below_ev"),
        "shap_contributions": contributions[:8],
        "shap_sum_check": round(float(base_prob + np.sum(phi)), 4),
    }


def get_experiment_report() -> dict[str, Any] | None:
    if not REPORT_PATH.exists():
        return None
    try:
        return json.loads(REPORT_PATH.read_text(encoding="utf-8"))
    except Exception:  # noqa: BLE001
        return None


def confidence_label(probability: int) -> str:
    """Maps 0-100 probability to a human-readable confidence level."""
    if probability >= 75:
        return "high"
    if probability >= 45:
        return "medium"
    return "low"
