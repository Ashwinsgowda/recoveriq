"""Subscription query and action service."""
from __future__ import annotations

from datetime import date, datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.models.audit import AuditLog
from app.models.customer import Customer
from app.models.subscription import (
    FailedRenewalEvent,
    Subscription,
    SubscriptionBillingHistory,
    SubscriptionCommunication,
)
from app.schemas.common import Paginated
from app.schemas.subscription import (
    BillingHistoryOut,
    BillingInterval,
    CommunicationChannel,
    CommunicationStatus,
    FailedRenewalEventOut,
    FailedRenewalReason,
    RecoveryActionKind,
    SubActorKind,
    SubActionKind,
    SubActionOutcome,
    SubActionRequest,
    SubActionResponse,
    SubRecoveryActionOut,
    SubscriptionCommunicationOut,
    SubscriptionKpis,
    SubscriptionListItemOut,
    SubscriptionOut,
    SubscriptionQuery,
    SubscriptionRecoveryStatus,
    SubscriptionStatus,
)


def _ensure_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt


def _safe_reason(raw: str | None) -> FailedRenewalReason | None:
    if not raw:
        return None
    try:
        return FailedRenewalReason(raw)
    except ValueError:
        return None


def _safe_interval(raw: str) -> BillingInterval:
    try:
        return BillingInterval(raw)
    except ValueError:
        return BillingInterval.monthly


def _build_billing(h: SubscriptionBillingHistory) -> BillingHistoryOut:
    return BillingHistoryOut(
        id=h.id,
        date=h.billed_at,
        amount_paise=h.amount_paise,
        status=h.status,
        invoice_id=h.invoice_id,
        failure_reason=_safe_reason(h.failure_reason),
    )


def _build_renewal_event(e: FailedRenewalEvent) -> FailedRenewalEventOut:
    return FailedRenewalEventOut(
        id=e.id,
        date=e.event_date,
        amount_paise=e.amount_paise,
        reason=FailedRenewalReason(e.reason),
        reason_label=e.reason_label,
        retry_number=e.retry_number,
        gateway_code=e.gateway_code,
    )


def _build_comm(c: SubscriptionCommunication) -> SubscriptionCommunicationOut:
    try:
        channel = CommunicationChannel(c.channel)
    except ValueError:
        channel = CommunicationChannel.email
    try:
        comm_status = CommunicationStatus(c.comm_status)
    except ValueError:
        comm_status = CommunicationStatus.sent
    return SubscriptionCommunicationOut(
        id=c.id,
        channel=channel,
        subject=c.subject,
        sent_at=_ensure_utc(c.sent_at),
        status=comm_status,
        template_id=c.template_id,
    )


def _build_list_item(sub: Subscription, customer: Customer) -> SubscriptionListItemOut:
    return SubscriptionListItemOut(
        id=sub.id,
        customer_id=sub.customer_id,
        customer_name=customer.name,
        plan_name=sub.plan_name,
        interval=_safe_interval(sub.interval),
        amount_paise=sub.amount_paise,
        next_billing_date=sub.next_billing_date,
        status=SubscriptionStatus(sub.status),
        recovery_status=SubscriptionRecoveryStatus(sub.recovery_status),
        retry_count=sub.retry_count,
        max_retries=sub.max_retries,
        failed_renewal_reason=_safe_reason(sub.failed_renewal_reason),
        can_analyse=sub.can_analyse,
        can_schedule_retry=sub.can_schedule_retry,
        can_send_reminder=sub.can_send_reminder,
        can_stop_recovery=sub.can_stop_recovery,
    )


def _build_detail(sub: Subscription, customer: Customer) -> SubscriptionOut:
    billing = [_build_billing(h) for h in sorted(sub.billing_history, key=lambda h: h.billed_at)]
    renewals = [_build_renewal_event(e) for e in sorted(sub.failed_renewal_events, key=lambda e: e.event_date)]
    comms = [_build_comm(c) for c in sorted(sub.communications, key=lambda c: c.sent_at)]
    # Recovery actions derived from billing + renewal data for now (Phase 5 stubs).
    recovery_actions: list[SubRecoveryActionOut] = []
    if sub.recovery_status not in {"not_applicable"}:
        recovery_actions.append(SubRecoveryActionOut(
            id=f"ract_{sub.id}",
            kind=RecoveryActionKind.ai_analysis,
            label="AI renewal analysis",
            detail="Failure root cause identified.",
            actor_kind=SubActorKind.ai,
            actor="root_cause_analyst",
            timestamp=_ensure_utc(sub.started_at),
            is_demo_action=True,
        ))
    return SubscriptionOut(
        id=sub.id,
        customer_id=sub.customer_id,
        customer_name=customer.name,
        customer_email=customer.email,
        plan_name=sub.plan_name,
        plan_description=sub.plan_description or "",
        interval=_safe_interval(sub.interval),
        amount_paise=sub.amount_paise,
        status=SubscriptionStatus(sub.status),
        recovery_status=SubscriptionRecoveryStatus(sub.recovery_status),
        next_billing_date=sub.next_billing_date,
        started_at=_ensure_utc(sub.started_at),
        retry_count=sub.retry_count,
        max_retries=sub.max_retries,
        failed_renewal_reason=_safe_reason(sub.failed_renewal_reason),
        failed_renewal_reason_label=sub.failed_renewal_reason_label,
        billing_history=billing,
        failed_renewal_events=renewals,
        recovery_actions=recovery_actions,
        communications=comms,
        can_analyse=sub.can_analyse,
        can_schedule_retry=sub.can_schedule_retry,
        can_send_reminder=sub.can_send_reminder,
        can_stop_recovery=sub.can_stop_recovery,
        data_source=sub.data_source,
    )


def get_subscription_kpis(db: Session, merchant_id: str) -> SubscriptionKpis:
    subs = db.query(Subscription).filter_by(merchant_id=merchant_id).all()
    active = sum(1 for s in subs if s.status == "active")
    failed = sum(1 for s in subs if s.status in {"past_due", "unpaid"})
    at_risk = sum(s.amount_paise for s in subs if s.status in {"past_due", "unpaid"})
    recovered = sum(1 for s in subs if s.recovery_status == "recovered")
    recovered_rev = sum(s.amount_paise for s in subs if s.recovery_status == "recovered")
    return SubscriptionKpis(
        active_count=active,
        failed_renewals_count=failed,
        revenue_at_risk_paise=at_risk,
        recovered_renewals_count=recovered,
        recovered_revenue_paise=recovered_rev,
    )


def list_subscriptions(
    db: Session, merchant_id: str, q: SubscriptionQuery
) -> Paginated[SubscriptionListItemOut]:
    query = db.query(Subscription).filter(Subscription.merchant_id == merchant_id)
    if q.status:
        query = query.filter(Subscription.status == q.status.value)
    if q.recovery_status:
        query = query.filter(Subscription.recovery_status == q.recovery_status.value)
    if q.interval:
        query = query.filter(Subscription.interval == q.interval.value)
    if q.search:
        term = f"%{q.search}%"
        query = query.join(Customer, Subscription.customer_id == Customer.id).filter(
            or_(Customer.name.ilike(term), Subscription.plan_name.ilike(term))
        )
    sort_map = {
        "nextBilling": Subscription.next_billing_date,
        "amount": Subscription.amount_paise,
        "status": Subscription.status,
    }
    col = sort_map.get(q.sort_by, Subscription.next_billing_date)
    query = query.order_by(col.desc() if q.sort_dir == "desc" else col.asc())
    total = query.count()
    rows = query.offset((q.page - 1) * q.page_size).limit(q.page_size).all()
    cust_ids = {s.customer_id for s in rows}
    customers = {c.id: c for c in db.query(Customer).filter(Customer.id.in_(cust_ids)).all()}
    items = [_build_list_item(s, customers[s.customer_id]) for s in rows]
    return Paginated.build(items=items, total=total, page=q.page, page_size=q.page_size)


def get_subscription(db: Session, merchant_id: str, sub_id: str) -> SubscriptionOut | None:
    sub = db.query(Subscription).filter(
        Subscription.id == sub_id, Subscription.merchant_id == merchant_id
    ).first()
    if not sub:
        return None
    customer = db.get(Customer, sub.customer_id)
    return _build_detail(sub, customer) if customer else None


def execute_subscription_action(
    db: Session, merchant_id: str, sub_id: str, req: SubActionRequest, dry_run: bool
) -> SubActionResponse:
    sub = db.query(Subscription).filter(
        Subscription.id == sub_id, Subscription.merchant_id == merchant_id
    ).first()
    if not sub:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "NOT_FOUND", "message": f"Subscription {sub_id} not found."}},
        )
    action = req.action.value

    # Policy gate.
    allowed = {
        "analyse_renewal": sub.can_analyse,
        "schedule_retry": sub.can_schedule_retry,
        "send_reminder": sub.can_send_reminder,
        "stop_recovery": sub.can_stop_recovery,
    }
    if not allowed.get(action, False):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail={"error": {"code": "ACTION_REJECTED",
                              "message": f"Action '{action}' not allowed on this subscription."}},
        )
    # Retry limit guard for schedule_retry.
    if action == "schedule_retry" and sub.retry_count >= sub.max_retries:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail={"error": {"code": "RETRY_LIMIT", "message": "Maximum retries reached."}},
        )
    outcome = SubActionOutcome.dry_run if dry_run else SubActionOutcome.success
    msg = (f"Action '{action}' recorded in dry-run mode. No real payment was submitted."
           if dry_run else f"Action '{action}' executed.")
    if not dry_run:
        now = datetime.now(timezone.utc)
        if action == "analyse_renewal":
            if sub.recovery_status in {"not_applicable", "open"}:
                sub.recovery_status = "analysing"
            sub.can_analyse = False
            msg = "Renewal failure analysed and recovery options updated."
        elif action == "schedule_retry":
            sub.retry_count += 1
            if sub.failed_renewal_reason not in {"emandate_revoked", "bank_blocked"}:
                sub.status = "active"
                sub.recovery_status = "recovered"
                sub.can_analyse = False
                sub.can_schedule_retry = False
                sub.can_send_reminder = False
                sub.can_stop_recovery = False
                db.add(SubscriptionBillingHistory(
                    subscription_id=sub.id,
                    billed_at=date.today(),
                    amount_paise=sub.amount_paise,
                    status="paid",
                ))
                msg = f"Retry succeeded — subscription renewed for ₹{sub.amount_paise / 100:,.2f}."
            else:
                sub.recovery_status = "retry_scheduled"
                if sub.retry_count >= sub.max_retries:
                    sub.can_schedule_retry = False
                msg = "Retry scheduled for failed renewal."
        elif action == "send_reminder":
            db.add(SubscriptionCommunication(
                subscription_id=sub.id,
                channel="email",
                subject=f"Payment reminder — {sub.plan_name}",
                sent_at=now,
                comm_status="sent",
                template_id="tpl_sub_renewal_reminder",
            ))
            sub.recovery_status = "reminder_sent"
            sub.can_send_reminder = False
            msg = "Payment reminder sent to customer."
        elif action == "stop_recovery":
            sub.recovery_status = "stopped"
            sub.can_analyse = False
            sub.can_schedule_retry = False
            sub.can_send_reminder = False
            sub.can_stop_recovery = False
            msg = "Subscription recovery stopped."
        db.add(AuditLog(
            merchant_id=merchant_id,
            actor_kind="user",
            actor_id="merchant",
            actor_name="Merchant",
            event_type="recovery_execution" if action == "schedule_retry" else "user_action",
            result="success",
            summary=f"Subscription {sub.plan_name}: {msg}",
            metadata_={"subscription_id": sub.id, "action": action, "data_source": "demo"},
            data_source="demo",
            occurred_at=now,
        ))
        db.commit()
    return SubActionResponse(outcome=outcome, message=msg)
