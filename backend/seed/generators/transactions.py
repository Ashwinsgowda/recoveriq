"""
Generate 1,000 synthetic transactions with events.
Scenario distribution matches reference.py TX_STATUS_WEIGHTS.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.models.customer import Customer
from app.models.transaction import Transaction, TransactionEvent
from seed.prng import PRNG
from seed.reference import (
    AMOUNT_BUCKETS,
    FAILURE_CATEGORIES,
    FAILURE_LABELS,
    FAILURE_WEIGHTS,
    PAYMENT_METHODS,
    PAYMENT_METHOD_WEIGHTS,
    RECOVERY_ELIGIBLE_FAILURES,
    TX_STATUSES,
    TX_STATUS_WEIGHTS,
)

# Seed window: transactions spread over the last 180 days.
_WINDOW_DAYS = 180
_TX_COUNT = 1_000


def _random_paise(rng: PRNG) -> int:
    bucket = rng.weighted(AMOUNT_BUCKETS, [b[2] for b in AMOUNT_BUCKETS])
    return rng.int(bucket[0], bucket[1])


def _base_time(rng: PRNG) -> datetime:
    offset_days = rng.int(0, _WINDOW_DAYS)
    offset_hours = rng.int(0, 23)
    offset_mins = rng.int(0, 59)
    return (
        datetime.now(timezone.utc)
        - timedelta(days=offset_days, hours=offset_hours, minutes=offset_mins)
    )


def seed_transactions(
    db: Session, rng: PRNG, merchant_id: str, customers: list[Customer]
) -> list[Transaction]:
    # Check idempotency: skip if already seeded.
    existing_count = db.query(Transaction).filter_by(merchant_id=merchant_id).count()
    if existing_count >= _TX_COUNT:
        return db.query(Transaction).filter_by(merchant_id=merchant_id).all()

    transactions: list[Transaction] = []

    for i in range(_TX_COUNT):
        ext_id = f"pay_DEMO{i+1:010d}"
        existing = db.query(Transaction).filter_by(
            merchant_id=merchant_id, external_id=ext_id
        ).first()
        if existing:
            transactions.append(existing)
            continue

        customer = rng.pick(customers)
        status = rng.weighted(TX_STATUSES, TX_STATUS_WEIGHTS)
        payment_method = rng.weighted(PAYMENT_METHODS, PAYMENT_METHOD_WEIGHTS)
        amount_paise = _random_paise(rng)
        created_at = _base_time(rng)

        failure_reason: str | None = None
        recovery_eligible = False
        ineligible_reason: str | None = None

        if status == "failed":
            failure_reason = rng.weighted(FAILURE_CATEGORIES, FAILURE_WEIGHTS)
            if failure_reason in RECOVERY_ELIGIBLE_FAILURES:
                recovery_eligible = True
            else:
                ineligible_reason = "Hard decline — fraud block"

        tx = Transaction(
            merchant_id=merchant_id,
            customer_id=customer.id,
            external_id=ext_id,
            idempotency_key=f"idem_{ext_id}",
            amount_paise=amount_paise,
            payment_method=payment_method,
            status=status,
            failure_reason=failure_reason,
            recovery_eligible=recovery_eligible,
            recovery_ineligible_reason=ineligible_reason,
            created_at=created_at,
            updated_at=created_at,
        )
        db.add(tx)
        db.flush()

        # Generate timeline events.
        events = _make_events(rng, tx, created_at)
        for ev in events:
            db.add(ev)

        transactions.append(tx)

    db.flush()
    return transactions


def _make_events(rng: PRNG, tx: Transaction, base: datetime) -> list[TransactionEvent]:
    events: list[TransactionEvent] = []
    t = base

    # Always: created event.
    events.append(TransactionEvent(
        transaction_id=tx.id,
        event_type="created",
        label="Payment initiated",
        description=f"Customer submitted a {tx.payment_method.upper()} payment for ₹{tx.amount_paise // 100:,}.",
        actor="gateway",
        occurred_at=t,
    ))

    t += timedelta(seconds=rng.int(1, 10))

    if tx.status == "captured":
        events.append(TransactionEvent(
            transaction_id=tx.id,
            event_type="authorized",
            label="Authorised",
            description="Issuer authorised the payment.",
            actor="gateway",
            occurred_at=t,
        ))
        t += timedelta(seconds=rng.int(1, 5))
        events.append(TransactionEvent(
            transaction_id=tx.id,
            event_type="captured",
            label="Captured",
            description="Funds captured successfully.",
            actor="gateway",
            occurred_at=t,
        ))

    elif tx.status == "failed":
        reason_label = FAILURE_LABELS.get(tx.failure_reason or "", "Unknown failure")
        events.append(TransactionEvent(
            transaction_id=tx.id,
            event_type="failed",
            label=f"Failed — {reason_label}",
            description=f"Payment declined: {reason_label}.",
            actor="gateway",
            occurred_at=t,
        ))
        if tx.recovery_eligible:
            t += timedelta(seconds=rng.int(10, 60))
            events.append(TransactionEvent(
                transaction_id=tx.id,
                event_type="diagnosis",
                label="Flagged for recovery analysis",
                description="Revenue Detective flagged this transaction for recovery.",
                actor="revenue_detective",
                occurred_at=t,
            ))

    elif tx.status == "refunded":
        events.append(TransactionEvent(
            transaction_id=tx.id,
            event_type="captured",
            label="Originally captured",
            description="Payment captured.",
            actor="gateway",
            occurred_at=t,
        ))
        t += timedelta(hours=rng.int(1, 48))
        events.append(TransactionEvent(
            transaction_id=tx.id,
            event_type="refunded",
            label="Refunded",
            description="Full refund initiated by merchant.",
            actor="merchant",
            occurred_at=t,
        ))

    elif tx.status == "cancelled":
        events.append(TransactionEvent(
            transaction_id=tx.id,
            event_type="cancelled",
            label="Cancelled — checkout abandoned",
            description="Customer abandoned checkout before completing payment.",
            actor="gateway",
            occurred_at=t,
        ))

    elif tx.status == "pending":
        events.append(TransactionEvent(
            transaction_id=tx.id,
            event_type="authorized",
            label="Authorisation pending",
            description="Payment is pending bank confirmation.",
            actor="gateway",
            occurred_at=t,
        ))

    return events
