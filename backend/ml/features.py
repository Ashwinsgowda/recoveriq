"""
Feature extraction for the recovery probability model.

Takes a RecoveryCase + Transaction + Customer and returns
a flat dict of numeric/encoded features ready for the classifier.

All money is kept in integer paise.  No floats for money.
"""
from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from app.models.recovery import RecoveryCase
    from app.models.transaction import Transaction

# ── Categorical encodings ─────────────────────────────────────────────────────
# Keep these in sync with the seed reference data.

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

# Amount buckets (paise) — log-scale bands used as an ordinal feature.
# 0: < ₹100,  1: ₹100–₹1k,  2: ₹1k–₹10k,  3: ₹10k–₹1L,  4: > ₹1L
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


def extract_features(
    case: "RecoveryCase",
    transaction: "Transaction",
    retry_count: int = 0,
) -> list[int | float]:
    """
    Returns a list of features in the order defined by FEATURE_NAMES.
    All values are numeric; categoricals are label-encoded.
    """
    method = (transaction.payment_method or "other").lower()
    failure = (transaction.failure_reason or "other").lower()
    amount = transaction.amount_paise

    soft_declines = {"network_error", "insufficient_funds", "card_declined"}
    hard_declines = {"fraud_block", "incorrect_cvv"}

    return [
        PAYMENT_METHOD_MAP.get(method, 7),
        FAILURE_CATEGORY_MAP.get(failure, 7),
        _amount_bucket(amount),
        PRIORITY_MAP.get(case.priority, 1),
        RISK_MAP.get(case.risk_category, 1),
        min(retry_count, 5),               # cap at 5 to limit outlier effect
        1 if method == "upi" else 0,
        1 if failure in soft_declines else 0,
        1 if failure in hard_declines else 0,
    ]


def extract_features_dict(
    payment_method: str,
    failure_reason: str,
    amount_paise: int,
    priority: str = "medium",
    risk_category: str = "medium",
    retry_count: int = 0,
) -> list[int | float]:
    """
    Dict-based version — used by the prediction API endpoint
    when the caller passes raw field values directly.
    """
    method = (payment_method or "other").lower()
    failure = (failure_reason or "other").lower()

    soft_declines = {"network_error", "insufficient_funds", "card_declined"}
    hard_declines = {"fraud_block", "incorrect_cvv"}

    return [
        PAYMENT_METHOD_MAP.get(method, 7),
        FAILURE_CATEGORY_MAP.get(failure, 7),
        _amount_bucket(amount_paise),
        PRIORITY_MAP.get(priority, 1),
        RISK_MAP.get(risk_category, 1),
        min(retry_count, 5),
        1 if method == "upi" else 0,
        1 if failure in soft_declines else 0,
        1 if failure in hard_declines else 0,
    ]
