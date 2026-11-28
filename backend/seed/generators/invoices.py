"""
Generate invoices for B2B business customers, with payment records,
reminders and promises. paid_amount_paise is set only from verified payment records.
"""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.models.customer import Customer
from app.models.invoice import Invoice, InvoicePaymentRecord, InvoicePromise, InvoiceReminder
from seed.prng import PRNG
from seed.reference import BUSINESS_CUSTOMERS, INVOICE_BUCKETS

_INVOICE_STATUSES = ["draft", "sent", "partial", "overdue", "paid", "disputed", "void"]
_INVOICE_STATUS_WEIGHTS = [0.05, 0.10, 0.12, 0.30, 0.30, 0.08, 0.05]

_PAYMENT_METHODS = ["bank_transfer", "neft", "rtgs", "upi", "cheque"]


def _aging_bucket(days_overdue: int) -> str:
    if days_overdue <= 0:
        return "current"
    if days_overdue <= 30:
        return "1_30"
    if days_overdue <= 60:
        return "31_60"
    if days_overdue <= 90:
        return "61_90"
    return "90_plus"


def _random_invoice_paise(rng: PRNG) -> int:
    bucket = rng.weighted(INVOICE_BUCKETS, [b[2] for b in INVOICE_BUCKETS])
    return rng.int(bucket[0], bucket[1])


def seed_invoices(
    db: Session, rng: PRNG, merchant_id: str, all_customers: list[Customer]
) -> list[Invoice]:
    # Idempotency.
    if db.query(Invoice).filter_by(merchant_id=merchant_id).count() > 0:
        return db.query(Invoice).filter_by(merchant_id=merchant_id).all()

    # Only B2B customers (last 10 — the business customers).
    biz_customers = all_customers[-len(BUSINESS_CUSTOMERS):]
    today = date.today()
    invoices: list[Invoice] = []
    inv_counter = 1

    # ~150 invoices spread across 10 business customers (~15 each).
    for customer in biz_customers:
        n_invoices = rng.int(12, 18)
        for _ in range(n_invoices):
            status = rng.weighted(_INVOICE_STATUSES, _INVOICE_STATUS_WEIGHTS)
            total_paise = _random_invoice_paise(rng)
            issued_days_ago = rng.int(5, 300)
            issued = today - timedelta(days=issued_days_ago)
            due_days = rng.int(14, 60)
            due = issued + timedelta(days=due_days)
            days_overdue = max(0, (today - due).days)

            if status == "paid":
                aging_bucket = "current"
            else:
                aging_bucket = _aging_bucket(days_overdue)

            inv_number = f"INV-DEMO-{inv_counter:05d}"
            inv_counter += 1

            # Line items (1-4 items summing to total_paise approx).
            n_items = rng.int(1, 4)
            line_items = []
            remaining = total_paise
            for li in range(n_items):
                if li == n_items - 1:
                    line_items.append({"description": f"Service item {li+1}", "amount_paise": remaining})
                else:
                    item_amount = rng.int(total_paise // (n_items * 2), total_paise // n_items)
                    line_items.append({"description": f"Service item {li+1}", "amount_paise": item_amount})
                    remaining -= item_amount

            can_send_reminder = status in {"sent", "overdue", "partial"}
            can_record_promise = status in {"overdue", "partial", "disputed"}
            can_mark_resolved = status in {"partial", "disputed", "overdue"}

            invoice = Invoice(
                merchant_id=merchant_id,
                customer_id=customer.id,
                invoice_number=inv_number,
                total_amount_paise=total_paise,
                paid_amount_paise=0,  # Will be set after payment records below.
                due_date=due,
                issued_date=issued,
                status=status,
                aging_bucket=aging_bucket,
                line_items=line_items,
                data_source="demo",
                can_send_reminder=can_send_reminder,
                can_record_promise=can_record_promise,
                can_mark_resolved=can_mark_resolved,
            )
            db.add(invoice)
            db.flush()

            # Payment records — only for paid/partial invoices.
            total_verified_paise = 0
            if status in {"paid", "partial"}:
                n_payments = 1 if status == "paid" else rng.int(1, 3)
                for pi in range(n_payments):
                    if status == "paid":
                        pay_amount = total_paise
                    else:
                        pay_amount = rng.int(total_paise // 4, total_paise // 2)
                    total_verified_paise += pay_amount
                    paid_dt = datetime(
                        due.year, due.month, due.day,
                        rng.int(9, 17), rng.int(0, 59), tzinfo=timezone.utc
                    )
                    db.add(InvoicePaymentRecord(
                        invoice_id=invoice.id,
                        amount_paise=pay_amount,
                        method=rng.pick(_PAYMENT_METHODS),
                        reference=f"UTR{inv_counter:06d}P{pi+1:02d}",
                        received_at=paid_dt,
                        verified_at=paid_dt + timedelta(hours=rng.int(1, 4)),
                        recorded_by="system",
                        data_source="demo",
                    ))

            # Update paid_amount_paise from verified records only.
            invoice.paid_amount_paise = total_verified_paise

            # Reminders (0-3 for overdue/partial).
            if status in {"overdue", "partial", "disputed"} and rng.bool(0.7):
                n_reminders = rng.int(1, 3)
                for ri in range(n_reminders):
                    sent_dt = datetime.now(timezone.utc) - timedelta(days=rng.int(1, days_overdue or 1))
                    channel = rng.pick(["email", "sms", "whatsapp"])
                    db.add(InvoiceReminder(
                        invoice_id=invoice.id,
                        channel=channel,
                        subject=f"Reminder: Invoice {inv_number} is overdue",
                        sent_at=sent_dt,
                        status=rng.pick(["sent", "delivered", "opened"]),
                        sent_by="system",
                        template_id=f"TMPL-{channel.upper()}-INVOICE-01",
                    ))

            # Promises (0-2 for overdue/disputed).
            if status in {"overdue", "disputed"} and rng.bool(0.5):
                n_promises = rng.int(1, 2)
                for pri in range(n_promises):
                    promised = today + timedelta(days=rng.int(3, 21))
                    p_status = rng.pick(["promised", "promised", "broken", "kept"])
                    db.add(InvoicePromise(
                        invoice_id=invoice.id,
                        promised_date=promised,
                        amount_paise=rng.int(total_paise // 4, total_paise),
                        promise_status=p_status,
                        recorded_by="merchant",
                        notes=rng.pick([
                            "Customer confirmed payment by end of week.",
                            "CFO travel — payment expected on return.",
                            "Awaiting internal approvals.",
                            None,
                        ]),
                    ))

            invoices.append(invoice)

    db.flush()
    return invoices
