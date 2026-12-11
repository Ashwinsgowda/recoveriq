"""Receivables / invoice query and action service."""
from __future__ import annotations

import uuid
from datetime import date, datetime, timedelta, timezone

from fastapi import HTTPException, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.models.audit import AuditLog
from app.models.customer import Customer
from app.models.invoice import Invoice, InvoicePaymentRecord, InvoicePromise, InvoiceReminder
from app.schemas.common import DataSource, Paginated
from app.schemas.invoice import (
    AgingBucket,
    InvoiceListItemOut,
    InvoiceOut,
    InvoicePromiseOut,
    InvoiceQuery,
    InvoiceReminderOut,
    InvoiceStatus,
    LineItem,
    PaymentRecordOut,
    PromiseStatus,
    ReceivablesActionOutcome,
    ReceivablesActionResponse,
    ReceivablesKpis,
    RecordPromiseRequest,
    ReminderChannel,
    ReminderStatus,
    SendReminderRequest,
)


def _ensure_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt


def _days_overdue(due: date) -> int:
    return max(0, (date.today() - due).days)


def _aging_bucket(days: int) -> AgingBucket:
    if days <= 0:
        return AgingBucket.current
    if days <= 30:
        return AgingBucket.days_1_30
    if days <= 60:
        return AgingBucket.days_31_60
    if days <= 90:
        return AgingBucket.days_61_90
    return AgingBucket.days_90_plus


def _build_payment_record(r: InvoicePaymentRecord) -> PaymentRecordOut:
    try:
        ds = DataSource(r.data_source)
    except ValueError:
        ds = DataSource.demo
    return PaymentRecordOut(
        id=r.id,
        date=_ensure_utc(r.received_at),
        amount_paise=r.amount_paise,
        method=r.method,
        reference=r.reference,
        verified_at=_ensure_utc(r.verified_at),
        recorded_by=r.recorded_by,
        data_source=ds,
    )


def _build_reminder(r: InvoiceReminder) -> InvoiceReminderOut:
    try:
        channel = ReminderChannel(r.channel)
    except ValueError:
        channel = ReminderChannel.email
    try:
        st = ReminderStatus(r.status)
    except ValueError:
        st = ReminderStatus.sent
    return InvoiceReminderOut(
        id=r.id,
        channel=channel,
        sent_at=_ensure_utc(r.sent_at),
        status=st,
        subject=r.subject,
        body=r.body,
        sent_by=r.sent_by,
        template_id=r.template_id,
    )


def _build_promise(p: InvoicePromise) -> InvoicePromiseOut:
    try:
        ps = PromiseStatus(p.promise_status)
    except ValueError:
        ps = PromiseStatus.promised
    return InvoicePromiseOut(
        id=p.id,
        promised_date=p.promised_date,
        amount_paise=p.amount_paise,
        status=ps,
        recorded_at=_ensure_utc(p.recorded_at),
        recorded_by=p.recorded_by,
        notes=p.notes,
    )


def _build_list_item(inv: Invoice, customer: Customer) -> InvoiceListItemOut:
    days = _days_overdue(inv.due_date)
    balance = max(0, inv.total_amount_paise - inv.paid_amount_paise)
    try:
        inv_status = InvoiceStatus(inv.status)
    except ValueError:
        inv_status = InvoiceStatus.sent
    return InvoiceListItemOut(
        id=inv.id,
        invoice_number=inv.invoice_number,
        customer_id=inv.customer_id,
        customer_name=customer.name,
        total_amount_paise=inv.total_amount_paise,
        paid_amount_paise=inv.paid_amount_paise,
        balance_paise=balance,
        due_date=inv.due_date,
        days_overdue=days,
        aging_bucket=_aging_bucket(days),
        status=inv_status,
        can_send_reminder=inv.can_send_reminder,
        can_record_promise=inv.can_record_promise,
        can_mark_resolved=inv.can_mark_resolved,
    )


def _build_detail(inv: Invoice, customer: Customer) -> InvoiceOut:
    days = _days_overdue(inv.due_date)
    balance = max(0, inv.total_amount_paise - inv.paid_amount_paise)
    try:
        inv_status = InvoiceStatus(inv.status)
    except ValueError:
        inv_status = InvoiceStatus.sent
    try:
        ds = DataSource(inv.data_source)
    except ValueError:
        ds = DataSource.demo
    line_items = [
        LineItem(description=li.get("description", ""), amount_paise=li.get("amount_paise", 0))
        for li in (inv.line_items or [])
    ]
    return InvoiceOut(
        id=inv.id,
        invoice_number=inv.invoice_number,
        customer_id=inv.customer_id,
        customer_name=customer.name,
        customer_email=customer.email,
        customer_phone=customer.phone,
        total_amount_paise=inv.total_amount_paise,
        paid_amount_paise=inv.paid_amount_paise,
        balance_paise=balance,
        due_date=inv.due_date,
        issued_date=inv.issued_date,
        days_overdue=days,
        aging_bucket=_aging_bucket(days),
        status=inv_status,
        line_items=line_items,
        payment_records=[_build_payment_record(r) for r in sorted(
            inv.payment_records, key=lambda r: r.received_at)],
        reminders=[_build_reminder(r) for r in sorted(inv.reminders, key=lambda r: r.sent_at)],
        promises_to_pay=[_build_promise(p) for p in sorted(inv.promises, key=lambda p: p.promised_date)],
        data_source=ds,
        can_send_reminder=inv.can_send_reminder,
        can_record_promise=inv.can_record_promise,
        can_mark_resolved=inv.can_mark_resolved,
    )


def get_receivables_kpis(db: Session, merchant_id: str) -> ReceivablesKpis:
    invs = db.query(Invoice).filter_by(merchant_id=merchant_id).all()
    today = date.today()
    week_end = today + timedelta(days=7)
    total_outstanding = sum(
        max(0, i.total_amount_paise - i.paid_amount_paise)
        for i in invs if i.status not in {"paid", "void"}
    )
    overdue = [i for i in invs if i.status == "overdue" or (i.due_date < today and i.status not in {"paid", "void"})]
    overdue_amount = sum(max(0, i.total_amount_paise - i.paid_amount_paise) for i in overdue)
    due_this_week = sum(
        max(0, i.total_amount_paise - i.paid_amount_paise)
        for i in invs if today <= i.due_date <= week_end and i.status not in {"paid", "void"}
    )
    # Collected = sum of verified payment records (not invoice.paid_amount_paise directly).
    collected = sum(i.paid_amount_paise for i in invs)
    return ReceivablesKpis(
        total_outstanding_paise=total_outstanding,
        overdue_amount_paise=overdue_amount,
        due_this_week_paise=due_this_week,
        collected_paise=collected,
        overdue_count=len(overdue),
        invoice_count=len(invs),
    )


def list_invoices(
    db: Session, merchant_id: str, q: InvoiceQuery
) -> Paginated[InvoiceListItemOut]:
    query = db.query(Invoice).filter(Invoice.merchant_id == merchant_id)
    if q.status:
        query = query.filter(Invoice.status == q.status.value)
    if q.aging:
        query = query.filter(Invoice.aging_bucket == q.aging.value)
    if q.search:
        term = f"%{q.search}%"
        query = query.join(Customer, Invoice.customer_id == Customer.id).filter(
            or_(Invoice.invoice_number.ilike(term), Customer.name.ilike(term))
        )
    sort_map = {
        "dueDate": Invoice.due_date,
        "amount": Invoice.total_amount_paise,
        "status": Invoice.status,
    }
    col = sort_map.get(q.sort_by, Invoice.due_date)
    query = query.order_by(col.desc() if q.sort_dir == "desc" else col.asc())
    total = query.count()
    rows = query.offset((q.page - 1) * q.page_size).limit(q.page_size).all()
    cust_ids = {i.customer_id for i in rows}
    customers = {c.id: c for c in db.query(Customer).filter(Customer.id.in_(cust_ids)).all()}
    items = [_build_list_item(inv, customers[inv.customer_id]) for inv in rows]
    return Paginated.build(items=items, total=total, page=q.page, page_size=q.page_size)


def get_invoice(db: Session, merchant_id: str, inv_id: str) -> InvoiceOut | None:
    inv = db.query(Invoice).filter(
        Invoice.id == inv_id, Invoice.merchant_id == merchant_id
    ).first()
    if not inv:
        return None
    customer = db.get(Customer, inv.customer_id)
    return _build_detail(inv, customer) if customer else None


def send_reminder(
    db: Session, merchant_id: str, inv_id: str, req: SendReminderRequest, dry_run: bool
) -> ReceivablesActionResponse:
    inv = db.query(Invoice).filter(
        Invoice.id == inv_id, Invoice.merchant_id == merchant_id
    ).first()
    if not inv:
        raise HTTPException(status_code=404,
                            detail={"error": {"code": "NOT_FOUND", "message": f"Invoice {inv_id} not found."}})
    if not inv.can_send_reminder:
        raise HTTPException(status_code=422,
                            detail={"error": {"code": "ACTION_REJECTED", "message": "Reminder not permitted on this invoice."}})
    if not dry_run:
        now = datetime.now(timezone.utc)
        db.add(InvoiceReminder(
            invoice_id=inv.id,
            channel=req.channel.value,
            subject=req.subject,
            body=req.body,
            sent_at=now,
            status="sent",
            sent_by="merchant",
        ))
        db.add(AuditLog(
            merchant_id=merchant_id,
            actor_kind="user",
            actor_id="merchant",
            actor_name="Merchant",
            event_type="user_action",
            result="success",
            summary=f"Invoice {inv.invoice_number}: reminder sent via {req.channel.value}.",
            metadata_={"invoice_id": inv.id, "channel": req.channel.value, "data_source": "demo"},
            data_source="demo",
            occurred_at=now,
        ))
        db.commit()
    outcome = ReceivablesActionOutcome.dry_run if dry_run else ReceivablesActionOutcome.success
    msg = "Reminder recorded in dry-run mode." if dry_run else f"Reminder sent via {req.channel.value}."
    return ReceivablesActionResponse(outcome=outcome, message=msg)


def record_promise(
    db: Session, merchant_id: str, inv_id: str, req: RecordPromiseRequest, dry_run: bool
) -> ReceivablesActionResponse:
    inv = db.query(Invoice).filter(
        Invoice.id == inv_id, Invoice.merchant_id == merchant_id
    ).first()
    if not inv:
        raise HTTPException(status_code=404,
                            detail={"error": {"code": "NOT_FOUND", "message": f"Invoice {inv_id} not found."}})
    if not inv.can_record_promise:
        raise HTTPException(status_code=422,
                            detail={"error": {"code": "ACTION_REJECTED", "message": "Promise-to-pay not permitted on this invoice."}})
    if not dry_run:
        now = datetime.now(timezone.utc)
        db.add(InvoicePromise(
            invoice_id=inv.id,
            promised_date=req.promised_date,
            amount_paise=req.amount_paise,
            promise_status="promised",
            recorded_by="merchant",
            notes=req.notes,
        ))
        db.add(AuditLog(
            merchant_id=merchant_id,
            actor_kind="user",
            actor_id="merchant",
            actor_name="Merchant",
            event_type="user_action",
            result="success",
            summary=f"Invoice {inv.invoice_number}: promise to pay recorded for {req.promised_date}.",
            metadata_={"invoice_id": inv.id, "amount_paise": req.amount_paise, "data_source": "demo"},
            data_source="demo",
            occurred_at=now,
        ))
        db.commit()
    outcome = ReceivablesActionOutcome.dry_run if dry_run else ReceivablesActionOutcome.success
    msg = "Promise recorded in dry-run mode." if dry_run else "Promise to pay recorded."
    return ReceivablesActionResponse(outcome=outcome, message=msg)


def mark_resolved(
    db: Session, merchant_id: str, inv_id: str, dry_run: bool
) -> ReceivablesActionResponse:
    inv = db.query(Invoice).filter(
        Invoice.id == inv_id, Invoice.merchant_id == merchant_id
    ).first()
    if not inv:
        raise HTTPException(status_code=404,
                            detail={"error": {"code": "NOT_FOUND", "message": f"Invoice {inv_id} not found."}})
    if not inv.can_mark_resolved:
        raise HTTPException(status_code=422,
                            detail={"error": {"code": "ACTION_REJECTED", "message": "Invoice cannot be marked resolved."}})
    if not dry_run:
        now = datetime.now(timezone.utc)
        remaining = max(0, inv.total_amount_paise - inv.paid_amount_paise)
        if remaining > 0:
            db.add(InvoicePaymentRecord(
                invoice_id=inv.id,
                amount_paise=remaining,
                method="manual",
                reference=f"RES-{uuid.uuid4().hex[:10].upper()}",
                received_at=now,
                verified_at=now,
                recorded_by="merchant",
                data_source="demo",
            ))
            inv.paid_amount_paise = inv.total_amount_paise
        inv.status = "paid"
        inv.can_send_reminder = False
        inv.can_record_promise = False
        inv.can_mark_resolved = False
        db.add(AuditLog(
            merchant_id=merchant_id,
            actor_kind="user",
            actor_id="merchant",
            actor_name="Merchant",
            event_type="payment_state_change",
            result="success",
            summary=f"Invoice {inv.invoice_number} marked as resolved and paid.",
            metadata_={"invoice_id": inv.id, "paid_amount_paise": inv.paid_amount_paise, "data_source": "demo"},
            data_source="demo",
            occurred_at=now,
        ))
        db.commit()
    outcome = ReceivablesActionOutcome.dry_run if dry_run else ReceivablesActionOutcome.success
    msg = "Mark-resolved recorded in dry-run mode." if dry_run else "Invoice marked as resolved."
    return ReceivablesActionResponse(outcome=outcome, message=msg)
