"""
Dashboard KPI and chart calculations.
All metrics are computed from database records — nothing is hardcoded.
Recovered revenue = verified_capture timeline events ONLY.
"""
from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timedelta, timezone

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.recovery import CaseTimelineEvent, RecoveryCase
from app.models.transaction import Transaction, TransactionEvent
from app.schemas.dashboard import (
    ActivityEvent,
    ActivityType,
    DashboardFailureReason,
    DashboardKpis,
    DashboardResponse,
    DateRange,
    FailureDistributionSlice,
    OpportunityStatus,
    RecoveryOpportunity,
    RecoveryOutcome,
    RecoveryOutcomeSlice,
    RecoveryTrendPoint,
)
from seed.reference import FAILURE_LABELS, RECOMMENDED_ACTIONS


def _parse_date(s: str, default: datetime) -> datetime:
    if not s:
        return default
    try:
        return datetime.fromisoformat(s).replace(tzinfo=timezone.utc)
    except ValueError:
        return default


def _ensure_utc(dt: datetime) -> datetime:
    """Make a naive datetime UTC-aware (SQLite stores without tz info)."""
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def get_dashboard(db: Session, merchant_id: str, from_str: str, to_str: str) -> DashboardResponse:
    now = datetime.now(timezone.utc)
    from_dt = _parse_date(from_str, now - timedelta(days=30))
    to_dt = _parse_date(to_str, now)

    # SQLite stores naive datetimes; strip tz for DB comparisons.
    from_dt_naive = from_dt.replace(tzinfo=None)
    to_dt_naive = to_dt.replace(tzinfo=None)

    # ── KPIs ────────────────────────────────────────────────────────────────
    txs = (
        db.query(Transaction)
        .filter(
            Transaction.merchant_id == merchant_id,
            Transaction.created_at >= from_dt_naive,
            Transaction.created_at <= to_dt_naive,
        )
        .all()
    )
    total_value = sum(t.amount_paise for t in txs)
    total_count = len(txs)
    failed_txs = [t for t in txs if t.status == "failed"]
    revenue_at_risk = sum(t.amount_paise for t in failed_txs if t.recovery_eligible)

    # Verified recovered = sum of verified_capture timeline amounts.
    capture_events = (
        db.query(CaseTimelineEvent)
        .join(RecoveryCase, CaseTimelineEvent.case_id == RecoveryCase.id)
        .filter(
            RecoveryCase.merchant_id == merchant_id,
            CaseTimelineEvent.kind == "verified_capture",
            CaseTimelineEvent.occurred_at >= from_dt_naive,
            CaseTimelineEvent.occurred_at <= to_dt_naive,
        )
        .all()
    )
    verified_recovered = sum(
        (ev.amount_paise or 0) for ev in capture_events
    )

    recovery_rate = (
        round(verified_recovered / revenue_at_risk * 100, 1)
        if revenue_at_risk > 0 else 0.0
    )
    active_cases = (
        db.query(func.count(RecoveryCase.id))
        .filter(
            RecoveryCase.merchant_id == merchant_id,
            RecoveryCase.status.in_(["open", "approved", "executing"]),
        )
        .scalar() or 0
    )

    kpis = DashboardKpis(
        total_transaction_value_paise=total_value,
        total_transactions_count=total_count,
        revenue_at_risk_paise=revenue_at_risk,
        verified_recovered_revenue_paise=verified_recovered,
        recovery_rate=min(recovery_rate, 100.0),
        active_recovery_cases=active_cases,
        failed_payments_count=len(failed_txs),
    )

    # ── Trend (last 7 days, one point per day) ───────────────────────────────
    trend: list[RecoveryTrendPoint] = []
    for day_offset in range(6, -1, -1):
        day_start = (now - timedelta(days=day_offset)).replace(
            hour=0, minute=0, second=0, microsecond=0
        )
        day_end = day_start + timedelta(days=1)
        label = day_start.strftime("%b %d").replace(" 0", " ")

        day_txs = [
            t for t in txs
            if day_start <= _ensure_utc(t.created_at) < day_end
        ]
        at_risk = sum(t.amount_paise for t in day_txs if t.status == "failed" and t.recovery_eligible)
        day_captures = [
            ev for ev in capture_events
            if day_start <= _ensure_utc(ev.occurred_at) < day_end
        ]
        recovered_day = sum((ev.amount_paise or 0) for ev in day_captures)

        trend.append(RecoveryTrendPoint(
            period=label,
            at_risk_paise=at_risk,
            recovered_paise=recovered_day,
            attempted_paise=0,  # Retry tracking not in Phase 5 scope.
        ))

    # ── Failure distribution ──────────────────────────────────────────────────
    failure_counts: dict[str, int] = defaultdict(int)
    failure_values: dict[str, int] = defaultdict(int)
    for t in failed_txs:
        if t.failure_reason:
            failure_counts[t.failure_reason] += 1
            failure_values[t.failure_reason] += t.amount_paise

    failure_distribution: list[FailureDistributionSlice] = []
    for reason_str, count in sorted(failure_counts.items(), key=lambda x: -x[1]):
        try:
            reason_enum = DashboardFailureReason(reason_str)
        except ValueError:
            continue
        failure_distribution.append(FailureDistributionSlice(
            reason=reason_enum,
            label=FAILURE_LABELS.get(reason_str, reason_str),
            count=count,
            value_paise=failure_values[reason_str],
        ))

    # ── Recovery outcome distribution ────────────────────────────────────────
    all_cases = (
        db.query(RecoveryCase)
        .filter(
            RecoveryCase.merchant_id == merchant_id,
            RecoveryCase.created_at >= from_dt_naive,
            RecoveryCase.created_at <= to_dt_naive,
        )
        .all()
    )
    outcome_counts: dict[str, int] = defaultdict(int)
    outcome_values: dict[str, int] = defaultdict(int)
    for case in all_cases:
        if case.status == "recovered":
            bucket = "recovered"
        elif case.status in {"open", "approved", "executing"}:
            bucket = "in_progress"
        elif case.status == "failed":
            bucket = "failed_final"
        else:
            bucket = "written_off"
        outcome_counts[bucket] += 1
        outcome_values[bucket] += case.amount_paise

    _outcome_labels = {
        "recovered": "Recovered",
        "in_progress": "In Progress",
        "failed_final": "Failed",
        "written_off": "Written Off",
    }
    recovery_outcome: list[RecoveryOutcomeSlice] = [
        RecoveryOutcomeSlice(
            outcome=RecoveryOutcome(k),
            label=_outcome_labels[k],
            count=outcome_counts[k],
            value_paise=outcome_values[k],
        )
        for k in ["recovered", "in_progress", "failed_final", "written_off"]
        if k in outcome_counts
    ]

    # ── Recovery opportunities (open cases only, top 10 by value) ────────────
    open_cases = (
        db.query(RecoveryCase)
        .filter(
            RecoveryCase.merchant_id == merchant_id,
            RecoveryCase.status == "open",
        )
        .order_by(RecoveryCase.amount_paise.desc())
        .limit(10)
        .all()
    )
    from app.models.merchant import Merchant as _Merchant
    merchant_obj = db.get(_Merchant, merchant_id)
    biz_name = merchant_obj.business_name if merchant_obj else "Demo Merchant"
    now_date = now.date()

    opportunities: list[RecoveryOpportunity] = []
    for case in open_cases:
        tx_date = case.created_at.date()
        days_overdue = (now_date - tx_date).days
        fc = case.failure_category
        try:
            reason_enum = DashboardFailureReason(fc)
        except ValueError:
            continue
        opportunities.append(RecoveryOpportunity(
            id=case.id,
            merchant=biz_name,
            amount_paise=case.amount_paise,
            reason=reason_enum,
            reason_label=FAILURE_LABELS.get(fc, fc),
            days_overdue=days_overdue,
            ai_score=case.ml_probability,
            expected_recovery_paise=case.expected_recovery_paise,
            suggested_action=RECOMMENDED_ACTIONS.get(fc, "manual_review"),
            status=OpportunityStatus.open,
        ))

    # ── Recent activity (last 20 events across tx and case timelines) ─────────
    recent_tx_events = (
        db.query(TransactionEvent)
        .join(Transaction, TransactionEvent.transaction_id == Transaction.id)
        .filter(Transaction.merchant_id == merchant_id)
        .order_by(TransactionEvent.occurred_at.desc())
        .limit(10)
        .all()
    )
    recent_case_events = (
        db.query(CaseTimelineEvent)
        .join(RecoveryCase, CaseTimelineEvent.case_id == RecoveryCase.id)
        .filter(RecoveryCase.merchant_id == merchant_id)
        .order_by(CaseTimelineEvent.occurred_at.desc())
        .limit(10)
        .all()
    )

    activity: list[ActivityEvent] = []
    for ev in recent_tx_events[:5]:
        tx = db.get(Transaction, ev.transaction_id)
        if not tx:
            continue
        atype = ActivityType.payment_failure if ev.event_type == "failed" else ActivityType.payment_failure
        activity.append(ActivityEvent(
            id=ev.id,
            type=atype,
            title=ev.label,
            description=ev.description or ev.label,
            merchant=biz_name,
            amount_paise=tx.amount_paise,
            timestamp=_ensure_utc(ev.occurred_at),
            actor=ev.actor,
        ))
    for ev in recent_case_events[:5]:
        if ev.kind == "verified_capture":
            atype = ActivityType.verified_capture
        elif ev.kind in {"ai_analysis", "ai_recommendation"}:
            atype = ActivityType.ai_diagnosis
        elif ev.kind in {"approved", "policy_check"}:
            atype = ActivityType.approval
        else:
            atype = ActivityType.recovery_attempt
        activity.append(ActivityEvent(
            id=ev.id,
            type=atype,
            title=ev.label,
            description=ev.detail or ev.label,
            merchant=biz_name,
            amount_paise=ev.amount_paise,
            timestamp=_ensure_utc(ev.occurred_at),
            actor=ev.actor,
        ))

    activity.sort(key=lambda a: a.timestamp, reverse=True)
    activity = activity[:20]

    return DashboardResponse(
        generated_at=now,
        range=DateRange(**{"from": from_dt.date().isoformat(), "to": to_dt.date().isoformat()}),
        kpis=kpis,
        trend=trend,
        failure_distribution=failure_distribution,
        recovery_outcome=recovery_outcome,
        opportunities=opportunities,
        activity=activity,
    )
