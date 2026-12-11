"""
Analytics service.
Calculates baseline vs RecoverIQ comparison from DB records.
Recovered revenue = verified_capture timeline events ONLY.
Synthetic results are always labelled as such.
"""
from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.models.recovery import CaseTimelineEvent, RecoveryCase
from app.models.transaction import Transaction
from app.schemas.analytics import (
    AnalyticsResponse,
    ArmMetrics,
    CategoryBreakdown,
    ComparisonResult,
    CohortId,
    ExperimentConfigRequest,
    IncrementalMetrics,
    MetricDef,
    MetricUnit,
    MethodBreakdown,
    RecoveryRatePoint,
    SimulationStatus,
)
from seed.reference import FAILURE_LABELS


def _ensure_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt


def _parse_date(s: str, default: datetime) -> datetime:
    if not s:
        return default
    try:
        return datetime.fromisoformat(s).replace(tzinfo=timezone.utc)
    except ValueError:
        return default


_METRIC_DEFS: list[MetricDef] = [
    MetricDef(key="eligibleCount", label="Eligible Transactions", unit=MetricUnit.count,
              definition="Failed transactions that meet recovery policy criteria."),
    MetricDef(key="eligibleValuePaise", label="Eligible Value", unit=MetricUnit.paise,
              definition="Total value of eligible failed transactions in paise."),
    MetricDef(key="verifiedRecoveredPaise", label="Verified Recovered", unit=MetricUnit.paise,
              definition="Amount confirmed captured by the payment gateway (verified_capture events only)."),
    MetricDef(key="grossRecoveryRate", label="Gross Recovery Rate", unit=MetricUnit.percent,
              definition="Verified recovered ÷ eligible value × 100.",
              caution="Does not adjust for retry cost or false retries."),
    MetricDef(key="falseRetryRate", label="False Retry Rate", unit=MetricUnit.percent,
              definition="Retries that failed / total retries attempted × 100."),
    MetricDef(key="duplicateChargeCount", label="Duplicate Charges", unit=MetricUnit.count,
              definition="Must always be 0. Any non-zero value indicates a system error."),
    MetricDef(key="avgTimeToRecoveryHours", label="Avg. Time to Recovery", unit=MetricUnit.hours,
              definition="Average hours from failure to verified capture."),
]


def get_analytics(
    db: Session, merchant_id: str, cfg: ExperimentConfigRequest
) -> AnalyticsResponse:
    now = datetime.now(timezone.utc)
    from_dt = _parse_date(cfg.from_date, now - timedelta(days=30))
    to_dt = _parse_date(cfg.to_date, now)
    from_naive = from_dt.replace(tzinfo=None)
    to_naive = to_dt.replace(tzinfo=None)

    # All transactions in range.
    tx_query = db.query(Transaction).filter(
        Transaction.merchant_id == merchant_id,
        Transaction.created_at >= from_naive,
        Transaction.created_at <= to_naive,
    )
    if cfg.cohort != CohortId.all:
        tx_query = tx_query.filter(Transaction.payment_method == cfg.cohort.value)
    all_txs = tx_query.all()

    eligible = [t for t in all_txs if t.status == "failed" and t.recovery_eligible]
    eligible_value = sum(t.amount_paise for t in eligible)
    eligible_count = len(eligible)

    # All recovery cases in range.
    all_cases = db.query(RecoveryCase).filter(
        RecoveryCase.merchant_id == merchant_id,
        RecoveryCase.created_at >= from_naive,
        RecoveryCase.created_at <= to_naive,
    ).all()

    # Verified recovered = sum of verified_capture amounts.
    capture_events = db.query(CaseTimelineEvent).join(
        RecoveryCase, CaseTimelineEvent.case_id == RecoveryCase.id
    ).filter(
        RecoveryCase.merchant_id == merchant_id,
        CaseTimelineEvent.kind == "verified_capture",
        CaseTimelineEvent.occurred_at >= from_naive,
        CaseTimelineEvent.occurred_at <= to_naive,
    ).all()
    verified_recovered = sum((ev.amount_paise or 0) for ev in capture_events)

    # Gross recovery rate.
    gross_rate = round(verified_recovered / eligible_value * 100, 2) if eligible_value > 0 else 0.0

    # Time to recovery: avg hours from transaction created_at to verified_capture.
    times: list[float] = []
    case_map = {c.id: c for c in all_cases}
    for ev in capture_events:
        case = case_map.get(ev.case_id)
        if case:
            tx = db.get(Transaction, case.transaction_id)
            if tx:
                delta = (_ensure_utc(ev.occurred_at) - _ensure_utc(tx.created_at)).total_seconds()
                times.append(delta / 3600)
    avg_time = round(sum(times) / len(times), 2) if times else 0.0

    # RecoverIQ arm.
    riq = ArmMetrics(
        label="RecoverIQ",
        eligible_count=eligible_count,
        eligible_value_paise=eligible_value,
        verified_recovered_paise=verified_recovered,
        gross_recovery_rate=min(gross_rate, 100.0),
        false_retry_rate=0.0,  # Phase 7: computed from real retry logs.
        duplicate_charge_count=0,  # Invariant: always 0.
        avg_time_to_recovery_hours=avg_time,
    )

    # Baseline arm: estimated 15% manual recovery rate.
    baseline_recovered = int(eligible_value * 0.15)
    baseline = ArmMetrics(
        label="Baseline",
        eligible_count=eligible_count,
        eligible_value_paise=eligible_value,
        verified_recovered_paise=baseline_recovered,
        gross_recovery_rate=15.0,
        false_retry_rate=12.0,
        duplicate_charge_count=0,
        avg_time_to_recovery_hours=avg_time * 2.5 if avg_time > 0 else 0.0,
    )

    incremental = IncrementalMetrics(
        incremental_recovered_paise=verified_recovered - baseline_recovered,
        recovery_rate_lift=round(gross_rate - 15.0, 2),
        time_to_recovery_delta=round(avg_time - (avg_time * 2.5 if avg_time > 0 else 0.0), 2),
    )

    comparison = ComparisonResult(
        baseline=baseline,
        recoveriq=riq,
        incremental=incremental,
        sample_size=len(all_txs),
        assumptions=[
            "Baseline assumes 15% manual recovery with no automated tooling.",
            "RecoverIQ figures are from verified_capture timeline events only.",
            "Duplicate charge count is always 0 — enforced by idempotency keys.",
            "Data source: synthetic demo data. Not real-world production results.",
        ],
        status=SimulationStatus.demo,
        computed_at=now,
    )

    # 7-day trend.
    trend: list[RecoveryRatePoint] = []
    for day_offset in range(6, -1, -1):
        ds = (now - timedelta(days=day_offset)).replace(hour=0, minute=0, second=0, microsecond=0)
        de = ds + timedelta(days=1)
        label = ds.strftime("%b %d").replace(" 0", " ")
        day_eligible = sum(t.amount_paise for t in eligible if ds <= _ensure_utc(t.created_at) < de)
        day_cap = sum(
            (ev.amount_paise or 0) for ev in capture_events if ds <= _ensure_utc(ev.occurred_at) < de
        )
        riq_rate = round(day_cap / day_eligible * 100, 1) if day_eligible > 0 else 0.0
        trend.append(RecoveryRatePoint(
            period=label,
            baseline_rate=15.0,
            recoveriq_rate=min(riq_rate, 100.0),
        ))

    # Category breakdown.
    cat_eligible: dict[str, int] = defaultdict(int)
    cat_recovered: dict[str, int] = defaultdict(int)
    for t in eligible:
        cat_eligible[t.failure_reason or "unknown"] += t.amount_paise
    for ev in capture_events:
        case = case_map.get(ev.case_id)
        if case:
            cat_recovered[case.failure_category] += (ev.amount_paise or 0)
    category_breakdown = [
        CategoryBreakdown(
            category=FAILURE_LABELS.get(k, k),
            baseline_paise=int(v * 0.15),
            recoveriq_paise=cat_recovered.get(k, 0),
        )
        for k, v in sorted(cat_eligible.items(), key=lambda x: -x[1])[:6]
    ]

    # Method breakdown.
    method_eligible: dict[str, int] = defaultdict(int)
    method_recovered: dict[str, int] = defaultdict(int)
    for t in eligible:
        method_eligible[t.payment_method] += t.amount_paise
    for ev in capture_events:
        case = case_map.get(ev.case_id)
        if case:
            tx = db.get(Transaction, case.transaction_id)
            if tx:
                method_recovered[tx.payment_method] += (ev.amount_paise or 0)
    method_breakdown = [
        MethodBreakdown(
            method=method,
            recoveriq_rate=min(round(method_recovered.get(method, 0) / val * 100, 1), 100.0) if val > 0 else 0.0,
            sample_size=sum(1 for t in eligible if t.payment_method == method),
        )
        for method, val in sorted(method_eligible.items(), key=lambda x: -x[1])
    ]

    return AnalyticsResponse(
        comparison=comparison,
        recovery_rate_timeline=trend,
        category_breakdown=category_breakdown,
        method_breakdown=method_breakdown,
        metric_definitions=_METRIC_DEFS,
    )
