"""
Transaction query and detail service.
All amounts are integer paise. No floats.
"""
from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.models.customer import Customer
from app.models.recovery import RecoveryCase
from app.models.transaction import Transaction, TransactionEvent
from app.schemas.common import Paginated
from app.schemas.transaction import (
    RetryAttemptOut,
    RetryOutcome,
    TransactionEventOut,
    TransactionEventType,
    TransactionListItemOut,
    TransactionOut,
    TransactionQuery,
    TransactionStatus,
)


def _tx_event_type(raw: str) -> TransactionEventType:
    try:
        return TransactionEventType(raw)
    except ValueError:
        return TransactionEventType.created


def _build_list_item(tx: Transaction, customer: Customer) -> TransactionListItemOut:
    rc = tx.recovery_case
    return TransactionListItemOut(
        id=tx.id,
        customer_id=tx.customer_id,
        customer_name=customer.name,
        customer_email=customer.email,
        amount_paise=tx.amount_paise,
        payment_method=tx.payment_method,
        status=tx.status,
        failure_reason=tx.failure_reason,
        created_at=tx.created_at,
        recovery_eligible=tx.recovery_eligible,
        recovery_case_id=rc.id if rc else None,
    )


def _build_detail(tx: Transaction, customer: Customer) -> TransactionOut:
    rc = tx.recovery_case
    events = [
        TransactionEventOut(
            id=ev.id,
            type=_tx_event_type(ev.event_type),
            label=ev.label,
            description=ev.description,
            timestamp=ev.occurred_at,
            actor=ev.actor,
        )
        for ev in sorted(tx.events, key=lambda e: e.occurred_at)
    ]
    # Retry history: events with type "retry".
    retry_history = [
        RetryAttemptOut(
            id=ev.id,
            timestamp=ev.occurred_at,
            method="retry",
            outcome=RetryOutcome.pending,
            actor=ev.actor,
        )
        for ev in tx.events
        if ev.event_type == "retry"
    ]
    return TransactionOut(
        id=tx.id,
        customer_id=tx.customer_id,
        customer_name=customer.name,
        customer_email=customer.email,
        amount_paise=tx.amount_paise,
        payment_method=tx.payment_method,
        status=tx.status,
        failure_reason=tx.failure_reason,
        created_at=tx.created_at,
        events=events,
        retry_history=retry_history,
        recovery_eligible=tx.recovery_eligible,
        recovery_ineligible_reason=tx.recovery_ineligible_reason,
        recovery_case_id=rc.id if rc else None,
    )


def _parse_dt(s: str) -> datetime | None:
    if not s:
        return None
    try:
        return datetime.fromisoformat(s).replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def list_transactions(
    db: Session, merchant_id: str, q: TransactionQuery
) -> Paginated[TransactionListItemOut]:
    query = (
        db.query(Transaction)
        .filter(Transaction.merchant_id == merchant_id)
    )

    if q.status:
        query = query.filter(Transaction.status == q.status.value)
    if q.method:
        query = query.filter(Transaction.payment_method == q.method.value)
    if q.failure:
        query = query.filter(Transaction.failure_reason == q.failure.value)

    from_dt = _parse_dt(q.from_date)
    to_dt = _parse_dt(q.to_date)
    if from_dt:
        query = query.filter(Transaction.created_at >= from_dt)
    if to_dt:
        query = query.filter(Transaction.created_at <= to_dt)

    if q.search:
        term = f"%{q.search}%"
        # Join customer for name/email search.
        query = query.join(Customer, Transaction.customer_id == Customer.id)
        query = query.filter(
            or_(
                Transaction.external_id.ilike(term),
                Customer.name.ilike(term),
                Customer.email.ilike(term),
            )
        )

    # Sorting.
    sort_col_map = {
        "createdAt": Transaction.created_at,
        "amount": Transaction.amount_paise,
        "status": Transaction.status,
    }
    col = sort_col_map.get(q.sort_by, Transaction.created_at)
    query = query.order_by(col.desc() if q.sort_dir == "desc" else col.asc())

    total = query.count()
    offset = (q.page - 1) * q.page_size
    rows = query.offset(offset).limit(q.page_size).all()

    # Bulk-load customers to avoid N+1.
    cust_ids = {tx.customer_id for tx in rows}
    customers = {
        c.id: c for c in db.query(Customer).filter(Customer.id.in_(cust_ids)).all()
    }

    items = [_build_list_item(tx, customers[tx.customer_id]) for tx in rows]
    return Paginated.build(items=items, total=total, page=q.page, page_size=q.page_size)


def get_transaction(db: Session, merchant_id: str, tx_id: str) -> TransactionOut | None:
    tx = (
        db.query(Transaction)
        .filter(Transaction.id == tx_id, Transaction.merchant_id == merchant_id)
        .first()
    )
    if not tx:
        return None
    customer = db.get(Customer, tx.customer_id)
    if not customer:
        return None
    return _build_detail(tx, customer)
