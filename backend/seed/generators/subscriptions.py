"""
Generate subscriptions, billing history, failed renewal events and communications.
"""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.models.customer import Customer
from app.models.subscription import (
    FailedRenewalEvent,
    Subscription,
    SubscriptionBillingHistory,
    SubscriptionCommunication,
)
from seed.prng import PRNG
from seed.reference import FAILURE_CATEGORIES, FAILURE_LABELS, SUBSCRIPTION_PLANS

_SUB_STATUSES = ["active", "past_due", "paused", "cancelled", "unpaid"]
_SUB_STATUS_WEIGHTS = [0.60, 0.15, 0.10, 0.10, 0.05]

_RECOVERY_STATUS_BY_SUB: dict[str, list[str]] = {
    "active":    ["not_applicable"],
    "paused":    ["not_applicable", "stopped"],
    "cancelled": ["not_applicable", "stopped", "failed"],
    "past_due":  ["open", "analysing", "retry_scheduled", "reminder_sent", "recovered", "failed"],
    "unpaid":    ["open", "retry_scheduled", "reminder_sent", "failed"],
}

_COMM_CHANNELS = ["email", "sms", "whatsapp"]
_COMM_TEMPLATES = {
    "email": "TMPL-EMAIL-RENEWAL-01",
    "sms": "TMPL-SMS-RENEWAL-01",
    "whatsapp": "TMPL-WA-RENEWAL-01",
}


def seed_subscriptions(
    db: Session, rng: PRNG, merchant_id: str, customers: list[Customer]
) -> list[Subscription]:
    # Idempotency.
    if db.query(Subscription).filter_by(merchant_id=merchant_id).count() > 0:
        return db.query(Subscription).filter_by(merchant_id=merchant_id).all()

    subs: list[Subscription] = []
    today = date.today()

    for idx, customer in enumerate(customers):
        # 2 plans per customer; some share the same plan to vary the dataset.
        plan_count = rng.int(1, 2)
        plans_chosen = rng.sample(SUBSCRIPTION_PLANS, plan_count)

        for plan_idx, plan in enumerate(plans_chosen):
            plan_name, plan_desc, interval, amount_paise = plan
            status = rng.weighted(_SUB_STATUSES, _SUB_STATUS_WEIGHTS)
            recovery_candidates = _RECOVERY_STATUS_BY_SUB.get(status, ["not_applicable"])
            recovery_status = rng.pick(recovery_candidates)

            start_days_ago = rng.int(90, 540)
            started_at = datetime.now(timezone.utc) - timedelta(days=start_days_ago)

            # Next billing date depends on interval and status.
            if interval == "monthly":
                cycle_days = 30
            elif interval == "quarterly":
                cycle_days = 91
            else:  # yearly
                cycle_days = 365

            if status == "active":
                next_billing = today + timedelta(days=rng.int(1, cycle_days))
            elif status in {"past_due", "unpaid"}:
                next_billing = today - timedelta(days=rng.int(1, 45))
            elif status == "paused":
                next_billing = today + timedelta(days=rng.int(10, 60))
            else:
                next_billing = None

            failed_reason: str | None = None
            failed_reason_label: str | None = None
            retry_count = 0
            if status in {"past_due", "unpaid"}:
                failed_reason = rng.pick(["insufficient_funds", "card_declined", "expired_card"])
                failed_reason_label = FAILURE_LABELS.get(failed_reason, failed_reason)
                retry_count = rng.int(1, 3)

            can_analyse = status in {"past_due", "unpaid"} and recovery_status in {"open"}
            can_schedule_retry = recovery_status in {"open", "analysing", "reminder_sent"}
            can_send_reminder = status in {"past_due", "unpaid"} and recovery_status not in {"recovered", "stopped", "failed"}
            can_stop = recovery_status in {"open", "analysing", "retry_scheduled", "reminder_sent"}

            sub = Subscription(
                merchant_id=merchant_id,
                customer_id=customer.id,
                external_id=f"sub_DEMO{idx+1:04d}{plan_idx}",
                plan_name=plan_name,
                plan_description=plan_desc,
                interval=interval,
                amount_paise=amount_paise,
                status=status,
                recovery_status=recovery_status,
                next_billing_date=next_billing,
                started_at=started_at,
                retry_count=retry_count,
                max_retries=3,
                failed_renewal_reason=failed_reason,
                failed_renewal_reason_label=failed_reason_label,
                can_analyse=can_analyse,
                can_schedule_retry=can_schedule_retry,
                can_send_reminder=can_send_reminder,
                can_stop_recovery=can_stop,
                data_source="demo",
            )
            db.add(sub)
            db.flush()

            # Billing history (4-6 cycles).
            cycles = rng.int(4, 6)
            for c in range(cycles):
                cycle_date = (started_at + timedelta(days=cycle_days * c)).date()
                is_last = c == cycles - 1
                if is_last and status in {"past_due", "unpaid"}:
                    billed_status = "failed"
                    billed_failure = failed_reason
                else:
                    billed_status = "paid"
                    billed_failure = None

                db.add(SubscriptionBillingHistory(
                    subscription_id=sub.id,
                    billed_at=cycle_date,
                    amount_paise=amount_paise,
                    status=billed_status,
                    failure_reason=billed_failure,
                ))

            # Failed renewal events (only for past_due/unpaid).
            if status in {"past_due", "unpaid"} and failed_reason:
                for attempt in range(1, retry_count + 1):
                    event_date = (
                        started_at + timedelta(days=cycle_days * cycles + attempt * 3)
                    ).date()
                    db.add(FailedRenewalEvent(
                        subscription_id=sub.id,
                        event_date=event_date,
                        amount_paise=amount_paise,
                        reason=failed_reason,
                        reason_label=FAILURE_LABELS.get(failed_reason, failed_reason),
                        retry_number=attempt,
                        gateway_code=f"GW_ERR_{attempt:03d}",
                    ))

            # Communications (only for subs with recovery activity).
            if recovery_status not in {"not_applicable"} and rng.bool(0.7):
                n_comms = rng.int(1, 3)
                for k in range(n_comms):
                    channel = rng.pick(_COMM_CHANNELS)
                    sent_dt = datetime.now(timezone.utc) - timedelta(days=rng.int(1, 30))
                    db.add(SubscriptionCommunication(
                        subscription_id=sub.id,
                        channel=channel,
                        subject=f"Action required: renewal payment for {plan_name}",
                        sent_at=sent_dt,
                        comm_status=rng.pick(["sent", "delivered", "opened", "clicked"]),
                        template_id=_COMM_TEMPLATES[channel],
                    ))

            subs.append(sub)

    db.flush()
    return subs
