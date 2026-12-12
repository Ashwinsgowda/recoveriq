"""
Feature extraction & causal zero-leakage engineering for recovery probability.

Provides both:
- Legacy 9-feature extractor (`extract_features`, `extract_features_dict`) for backwards compatibility.
- Causal 16-feature historical + behavioral + temporal extractor (`extract_causal_features`)
  that enforces strict point-in-time isolation (`other_tx.created_at < tx.created_at`)
  so no future transaction outcomes can ever leak into training or inference.

All money values are integer paise (1 INR = 100 paise).
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import TYPE_CHECKING, Iterable, Mapping

if TYPE_CHECKING:
    from app.models.recovery import RecoveryCase
    from app.models.transaction import Transaction

# ── Categorical encodings ─────────────────────────────────────────────────────

PAYMENT_METHOD_MAP: dict[str, int] = {
    "upi":        0,
    "card":       1,
    "netbanking": 2,
    "wallet":     3,
    "emandate":   4,
}

FAILURE_CATEGORY_MAP: dict[str, int] = {
    "insufficient_funds":  0,
    "network_error":       1,
    "card_declined":       2,
    "expired_card":        3,
    "incorrect_cvv":       4,
    "fraud_block":         5,
    "abandoned":           6,
    "other":               7,
}

PRIORITY_MAP: dict[str, int] = {
    "critical": 3,
    "high":     2,
    "medium":   1,
    "low":      0,
}

RISK_MAP: dict[str, int] = {
    "high":   2,
    "medium": 1,
    "low":    0,
}

SOFT_DECLINES = {"network_error", "insufficient_funds", "card_declined", "abandoned"}
HARD_DECLINES = {"fraud_block", "incorrect_cvv"}

# Estimated marginal gateway + outreach cost per recovery attempt in paise.
INTERVENTION_COST_BY_METHOD_PAISE: dict[str, int] = {
    "upi":        800,    # ₹8 (QR / UPI collect + WhatsApp nudge)
    "card":       1800,   # ₹18 (card retry fee + notification)
    "emandate":   1200,   # ₹12 (NACH / eMandate retry)
    "netbanking": 2000,   # ₹20
    "wallet":     1000,   # ₹10
}


def _amount_bucket(paise: int) -> int:
    if paise < 10_000:        return 0  # < ₹100
    if paise < 1_00_000:      return 1  # ₹100 – ₹1k
    if paise < 10_00_000:     return 2  # ₹1k – ₹10k
    if paise < 1_00_00_000:   return 3  # ₹10k – ₹1L
    return 4                             # > ₹1L


FEATURE_NAMES = [
    "payment_method",
    "failure_category",
    "amount_bucket",
    "priority",
    "risk_category",
    "retry_count",         # 0 if first attempt
    "has_upi",             # binary convenience flag
    "is_soft_decline",     # network/insufficient — recoverable failures
    "is_hard_decline",     # fraud/cvv — usually not recoverable
]

CAUSAL_FEATURE_NAMES = [
    "payment_method",
    "failure_category",
    "amount_bucket",
    "amount_log_10k",
    "priority",
    "risk_category",
    "retry_count",
    "has_upi",
    "is_soft_decline",
    "is_hard_decline",
    "customer_prior_tx_count",
    "customer_prior_capture_rate",
    "rail_rolling_capture_rate",
    "hours_since_last_failure",
    "is_salary_window",
    "is_business_hours",
]

CAUSAL_FEATURE_LABELS: dict[str, str] = {
    "payment_method":              "Payment rail encoding",
    "failure_category":            "Failure reason category",
    "amount_bucket":               "Ticket size band",
    "amount_log_10k":              "Ticket size scale (₹10k units)",
    "priority":                    "Case priority tier",
    "risk_category":               "Risk severity band",
    "retry_count":                 "Retries already used",
    "has_upi":                     "UPI instant payment rail",
    "is_soft_decline":             "Recoverable soft decline / drop-off",
    "is_hard_decline":             "Hard decline (fraud / CVV)",
    "customer_prior_tx_count":     "Customer historical tx volume",
    "customer_prior_capture_rate": "Customer prior capture rate",
    "rail_rolling_capture_rate":   "Trailing rail success rate",
    "hours_since_last_failure":    "Hours since last customer failure",
    "is_salary_window":            "Salary-week liquidity window (1st-7th)",
    "is_business_hours":           "IST banking business hours",
}


def compute_intervention_cost_paise(
    payment_method: str,
    amount_paise: int,
    retry_count: int = 0,
) -> int:
    """
    Estimate marginal operational + gateway + customer-fatigue cost (paise)
    for executing a recovery intervention.
    """
    method = (payment_method or "upi").lower()
    base = INTERVENTION_COST_BY_METHOD_PAISE.get(method, 1500)
    fatigue_penalty = min(retry_count, 5) * 600
    # Slight processing overhead for higher ticket retries (capped at ₹150)
    processing_bps = min(15_000, max(0, amount_paise // 2000))
    return int(base + fatigue_penalty + processing_bps)


def expected_net_recovery_paise(
    probability: float,
    amount_paise: int,
    intervention_cost_paise: int,
) -> int:
    """
    Business objective metric:
    E[Net Recovery] = P(recover) * Amount - Intervention_Cost.
    """
    p = max(0.0, min(1.0, float(probability)))
    return int(round(p * max(0, amount_paise) - intervention_cost_paise))


def _ensure_utc(dt: datetime | None) -> datetime:
    if dt is None:
        return datetime.now(timezone.utc)
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def assert_no_future_leakage(
    cutoff_time: datetime,
    records: Iterable[Mapping[str, object] | object],
    attr: str = "created_at",
) -> None:
    """
    Runtime assertion verifying every historical record used in feature
    engineering strictly precedes `cutoff_time`.
    Raises ValueError if any record at or after `cutoff_time` is included.
    """
    cutoff = _ensure_utc(cutoff_time)
    for rec in records:
        ts = rec[attr] if isinstance(rec, Mapping) else getattr(rec, attr)
        if _ensure_utc(ts) >= cutoff:  # type: ignore[arg-type]
            raise ValueError(
                f"Data leakage detected: record timestamp {ts!r} >= cutoff {cutoff!r}"
            )


def extract_features(
    case: "RecoveryCase",
    transaction: "Transaction",
    retry_count: int = 0,
) -> list[int | float]:
    """Legacy 9-feature extractor (kept compatible for existing callers)."""
    return extract_features_dict(
        payment_method=transaction.payment_method or "other",
        failure_reason=transaction.failure_reason or "other",
        amount_paise=transaction.amount_paise,
        priority=case.priority,
        risk_category=case.risk_category,
        retry_count=retry_count,
    )


def extract_features_dict(
    payment_method: str,
    failure_reason: str,
    amount_paise: int,
    priority: str = "medium",
    risk_category: str = "medium",
    retry_count: int = 0,
) -> list[int | float]:
    """Dict-based legacy 9-feature vector."""
    method = (payment_method or "other").lower()
    failure = (failure_reason or "other").lower()
    return [
        PAYMENT_METHOD_MAP.get(method, 7),
        FAILURE_CATEGORY_MAP.get(failure, 7),
        _amount_bucket(amount_paise),
        PRIORITY_MAP.get(priority, 1),
        RISK_MAP.get(risk_category, 1),
        min(max(0, retry_count), 5),
        1 if method == "upi" else 0,
        1 if failure in SOFT_DECLINES else 0,
        1 if failure in HARD_DECLINES else 0,
    ]


def extract_causal_features_from_history(
    *,
    payment_method: str,
    failure_reason: str,
    amount_paise: int,
    priority: str,
    risk_category: str,
    retry_count: int,
    created_at: datetime,
    customer_id: str | None = None,
    historical_transactions: Iterable[object] = (),
) -> list[float]:
    """
    Extract the full 16-feature vector with strict point-in-time isolation.
    Any transaction in `historical_transactions` with `created_at >= current.created_at`
    is excluded before computing customer and rail rolling statistics.
    """
    cutoff = _ensure_utc(created_at)
    method = (payment_method or "other").lower()
    failure = (failure_reason or "other").lower()

    strictly_prior = []
    for h in historical_transactions:
        h_ts = h["created_at"] if isinstance(h, Mapping) else getattr(h, "created_at", None)
        if h_ts is None:
            continue
        if _ensure_utc(h_ts) < cutoff:
            strictly_prior.append(h)

    # Guardrail: verify zero leakage after point-in-time filtering
    assert_no_future_leakage(cutoff, strictly_prior)

    cust_prior = []
    rail_prior = []
    for h in strictly_prior:
        h_cust = h["customer_id"] if isinstance(h, Mapping) else getattr(h, "customer_id", None)
        h_method = ((h["payment_method"] if isinstance(h, Mapping) else getattr(h, "payment_method", "")) or "").lower()
        if customer_id and h_cust == customer_id:
            cust_prior.append(h)
        if h_method == method:
            rail_prior.append(h)

    cust_total = len(cust_prior)
    cust_captured = sum(
        1 for h in cust_prior
        if (h["status"] if isinstance(h, Mapping) else getattr(h, "status", "")) == "captured"
    )
    # Laplace-smoothed prior capture rate (falls back to 0.50 on cold start)
    cust_capture_rate = (cust_captured + 1.0) / (cust_total + 2.0)

    rail_total = len(rail_prior)
    rail_captured = sum(
        1 for h in rail_prior
        if (h["status"] if isinstance(h, Mapping) else getattr(h, "status", "")) == "captured"
    )
    rail_capture_rate = (rail_captured + 2.0) / (rail_total + 4.0)

    # Recency since customer's most recent prior failure (in hours, capped at 720h)
    hours_since_fail = 720.0
    prior_fail_times = [
        _ensure_utc(h["created_at"] if isinstance(h, Mapping) else getattr(h, "created_at"))
        for h in cust_prior
        if (h["status"] if isinstance(h, Mapping) else getattr(h, "status", "")) != "captured"
    ]
    if prior_fail_times:
        latest_fail = max(prior_fail_times)
        hours_since_fail = max(0.1, min(720.0, (cutoff - latest_fail).total_seconds() / 3600.0))

    # IST (UTC+5:30) temporal liquidity & banking window features
    ist_seconds = cutoff.timestamp() + 5.5 * 3600
    ist_dt = datetime.fromtimestamp(ist_seconds, tz=timezone.utc)
    is_salary_window = 1.0 if 1 <= ist_dt.day <= 7 else 0.0
    is_business_hours = 1.0 if 9 <= ist_dt.hour <= 20 else 0.0

    import math
    amount_log_10k = math.log1p(max(0, amount_paise) / 1_000_000.0)

    return [
        float(PAYMENT_METHOD_MAP.get(method, 7)),
        float(FAILURE_CATEGORY_MAP.get(failure, 7)),
        float(_amount_bucket(amount_paise)),
        float(round(amount_log_10k, 4)),
        float(PRIORITY_MAP.get(priority, 1)),
        float(RISK_MAP.get(risk_category, 1)),
        float(min(max(0, retry_count), 5)),
        1.0 if method == "upi" else 0.0,
        1.0 if failure in SOFT_DECLINES else 0.0,
        1.0 if failure in HARD_DECLINES else 0.0,
        float(min(cust_total, 25)),
        float(round(cust_capture_rate, 4)),
        float(round(rail_capture_rate, 4)),
        float(round(hours_since_fail, 2)),
        is_salary_window,
        is_business_hours,
    ]
