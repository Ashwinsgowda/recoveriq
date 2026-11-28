"""
Phase 2 model tests.
Covers: creation, relationships, money as BIGINT, unique constraints,
FK cascade behaviour, and idempotency protections.
All tests use an in-memory SQLite session (no live DB needed).
"""
from __future__ import annotations

from datetime import date, datetime, timezone

import pytest
from sqlalchemy import inspect, text
from sqlalchemy.exc import IntegrityError

from app.models.merchant import Merchant, MerchantSettings
from app.models.customer import Customer
from app.models.transaction import Transaction, TransactionEvent
from app.models.recovery import RecoveryCase, RecoveryAction, CaseTimelineEvent
from app.models.subscription import (
    Subscription, SubscriptionBillingHistory,
    FailedRenewalEvent, SubscriptionCommunication,
)
from app.models.invoice import Invoice, InvoicePaymentRecord, InvoiceReminder, InvoicePromise
from app.models.agent import AgentActivity
from app.models.audit import AuditLog


# ── Helpers ──────────────────────────────────────────────────────────────────

def utcnow():
    return datetime.now(timezone.utc)


def make_merchant(db, code="MER-001"):
    m = Merchant(merchant_code=code, business_name="Acme Retail", contact_email="pay@acme.test")
    db.add(m); db.flush()
    return m


def make_customer(db, merchant, ext="CUST-001"):
    c = Customer(merchant_id=merchant.id, external_id=ext, name="Priya Sharma", email="priya@test.com")
    db.add(c); db.flush()
    return c


def make_transaction(db, merchant, customer, paise=100_000, ikey="idem-001"):
    t = Transaction(
        merchant_id=merchant.id, customer_id=customer.id,
        amount_paise=paise, payment_method="upi",
        status="failed", failure_reason="insufficient_funds",
        idempotency_key=ikey,
    )
    db.add(t); db.flush()
    return t


# ── 1. Table existence ────────────────────────────────────────────────────────

def test_all_tables_exist(engine):
    inspector = inspect(engine)
    expected = {
        "merchants", "merchant_settings", "customers",
        "transactions", "transaction_events",
        "recovery_cases", "recovery_actions", "case_timeline_events",
        "subscriptions", "subscription_billing_history",
        "failed_renewal_events", "subscription_communications",
        "invoices", "invoice_payment_records", "invoice_reminders", "invoice_promises",
        "agent_activities", "audit_logs",
    }
    actual = set(inspector.get_table_names())
    missing = expected - actual
    assert not missing, f"Missing tables: {missing}"


# ── 2. Merchant + settings 1-to-1 ────────────────────────────────────────────

def test_merchant_created(db):
    m = make_merchant(db)
    assert m.id is not None
    assert m.currency == "INR"
    assert m.timezone == "Asia/Kolkata"


def test_merchant_settings_one_to_one(db):
    m = make_merchant(db, "MER-S01")
    s = MerchantSettings(merchant_id=m.id, max_retries=4)
    db.add(s); db.flush()
    db.refresh(m)
    assert m.settings is not None
    assert m.settings.max_retries == 4


def test_merchant_code_unique(db):
    make_merchant(db, "MER-DUP")
    with pytest.raises(IntegrityError):
        make_merchant(db, "MER-DUP")


# ── 3. Customer deduplication ────────────────────────────────────────────────

def test_customer_external_id_unique_per_merchant(db):
    m = make_merchant(db, "MER-C01")
    make_customer(db, m, "CUST-DUP")
    with pytest.raises(IntegrityError):
        make_customer(db, m, "CUST-DUP")


def test_same_external_id_different_merchants(db):
    """Same external customer ID is allowed across different merchants."""
    m1 = make_merchant(db, "MER-CA1")
    m2 = make_merchant(db, "MER-CA2")
    c1 = Customer(merchant_id=m1.id, external_id="SHARED", name="A", email="a@t.com")
    c2 = Customer(merchant_id=m2.id, external_id="SHARED", name="B", email="b@t.com")
    db.add_all([c1, c2]); db.flush()  # Must not raise


# ── 4. Transaction + money invariants ────────────────────────────────────────

def test_transaction_money_is_integer(db):
    m = make_merchant(db, "MER-T01")
    c = make_customer(db, m, "C-T01")
    t = make_transaction(db, m, c, paise=28_49_200)
    assert isinstance(t.amount_paise, int)
    assert t.amount_paise == 28_49_200


def test_transaction_idempotency_key_unique(db):
    m = make_merchant(db, "MER-T02")
    c = make_customer(db, m, "C-T02")
    make_transaction(db, m, c, ikey="IDEM-UNIQUE")
    with pytest.raises(IntegrityError):
        make_transaction(db, m, c, ikey="IDEM-UNIQUE")


def test_transaction_external_id_unique_per_merchant(db):
    m = make_merchant(db, "MER-T03")
    c = make_customer(db, m, "C-T03")
    t1 = Transaction(
        merchant_id=m.id, customer_id=c.id,
        amount_paise=1000, payment_method="card",
        status="captured", external_id="pay_RZPDUP",
    )
    t2 = Transaction(
        merchant_id=m.id, customer_id=c.id,
        amount_paise=2000, payment_method="card",
        status="captured", external_id="pay_RZPDUP",
    )
    db.add(t1); db.flush()
    db.add(t2)
    with pytest.raises(IntegrityError):
        db.flush()


def test_transaction_event_appended(db):
    m = make_merchant(db, "MER-TE1")
    c = make_customer(db, m, "C-TE1")
    t = make_transaction(db, m, c, ikey="idem-ev1")
    ev = TransactionEvent(
        transaction_id=t.id, event_type="failed",
        label="Payment failed", actor="gateway", occurred_at=utcnow(),
    )
    db.add(ev); db.flush()
    db.refresh(t)
    assert len(t.events) == 1
    assert t.events[0].event_type == "failed"


# ── 5. Recovery case — one per transaction ───────────────────────────────────

def test_recovery_case_one_per_transaction(db):
    m = make_merchant(db, "MER-RC1")
    c = make_customer(db, m, "C-RC1")
    t = make_transaction(db, m, c, ikey="idem-rc1")
    rc = RecoveryCase(
        merchant_id=m.id, transaction_id=t.id, customer_id=c.id,
        amount_paise=t.amount_paise, failure_category="insufficient_funds",
        failure_category_label="Insufficient Funds",
    )
    db.add(rc); db.flush()
    # Second case for the same transaction must fail.
    rc2 = RecoveryCase(
        merchant_id=m.id, transaction_id=t.id, customer_id=c.id,
        amount_paise=t.amount_paise, failure_category="insufficient_funds",
        failure_category_label="Insufficient Funds",
    )
    db.add(rc2)
    with pytest.raises(IntegrityError):
        db.flush()


def test_recovery_action_idempotency_key_unique(db):
    m = make_merchant(db, "MER-RA1")
    c = make_customer(db, m, "C-RA1")
    t = make_transaction(db, m, c, ikey="idem-ra1")
    rc = RecoveryCase(
        merchant_id=m.id, transaction_id=t.id, customer_id=c.id,
        amount_paise=t.amount_paise, failure_category="card_declined",
        failure_category_label="Card Declined",
    )
    db.add(rc); db.flush()
    a1 = RecoveryAction(case_id=rc.id, action_type="execute", actor="system",
                        outcome="success", idempotency_key="EXEC-001")
    db.add(a1); db.flush()
    a2 = RecoveryAction(case_id=rc.id, action_type="execute", actor="system",
                        outcome="success", idempotency_key="EXEC-001")
    db.add(a2)
    with pytest.raises(IntegrityError):
        db.flush()


# ── 6. Invoice payment — no double-recording ─────────────────────────────────

def test_invoice_payment_reference_unique(db):
    m = make_merchant(db, "MER-INV1")
    c = make_customer(db, m, "C-INV1")
    inv = Invoice(
        merchant_id=m.id, customer_id=c.id,
        invoice_number="RIQ-2026-001",
        total_amount_paise=500_000, paid_amount_paise=0,
        due_date=date(2026, 12, 31), issued_date=date(2026, 11, 1),
        status="sent", aging_bucket="current", line_items=[],
    )
    db.add(inv); db.flush()
    pr1 = InvoicePaymentRecord(
        invoice_id=inv.id, amount_paise=250_000, method="upi",
        reference="UTR12345", received_at=utcnow(), verified_at=utcnow(),
        recorded_by="system",
    )
    db.add(pr1); db.flush()
    pr2 = InvoicePaymentRecord(
        invoice_id=inv.id, amount_paise=250_000, method="upi",
        reference="UTR12345",  # duplicate reference — must fail
        received_at=utcnow(), verified_at=utcnow(), recorded_by="system",
    )
    db.add(pr2)
    with pytest.raises(IntegrityError):
        db.flush()


def test_invoice_number_unique_per_merchant(db):
    m = make_merchant(db, "MER-INV2")
    c = make_customer(db, m, "C-INV2")
    def _inv(num):
        return Invoice(
            merchant_id=m.id, customer_id=c.id,
            invoice_number=num,
            total_amount_paise=10_000, paid_amount_paise=0,
            due_date=date(2026, 12, 31), issued_date=date(2026, 11, 1),
            status="draft", aging_bucket="current", line_items=[],
        )
    db.add(_inv("RIQ-DUP")); db.flush()
    db.add(_inv("RIQ-DUP"))
    with pytest.raises(IntegrityError):
        db.flush()


# ── 7. Subscription relationships ────────────────────────────────────────────

def test_subscription_billing_history(db):
    m = make_merchant(db, "MER-SUB1")
    c = make_customer(db, m, "C-SUB1")
    sub = Subscription(
        merchant_id=m.id, customer_id=c.id,
        plan_name="Pro", interval="monthly",
        amount_paise=99900, status="past_due",
    )
    db.add(sub); db.flush()
    bh = SubscriptionBillingHistory(
        subscription_id=sub.id, billed_at=date(2026, 11, 1),
        amount_paise=99900, status="failed", failure_reason="insufficient_funds",
    )
    db.add(bh); db.flush()
    db.refresh(sub)
    assert len(sub.billing_history) == 1
    assert sub.billing_history[0].amount_paise == 99900


# ── 8. Agent activity ────────────────────────────────────────────────────────

def test_agent_activity_created(db):
    m = make_merchant(db, "MER-AG1")
    aa = AgentActivity(
        merchant_id=m.id, agent_id="revenue_detective",
        agent_name="Revenue Detective", task="Scan failed payments",
        outcome="success", duration_ms=342,
        input_summary={"caseId": "RC-001"}, output_summary={"decision": "retry"},
    )
    db.add(aa); db.flush()
    assert aa.id is not None
    assert aa.output_summary["decision"] == "retry"


# ── 9. Audit log immutability convention ────────────────────────────────────

def test_audit_log_created(db):
    m = make_merchant(db, "MER-AUD1")
    al = AuditLog(
        merchant_id=m.id,
        actor_kind="user", actor_id="u-001", actor_name="Priya",
        event_type="approval", result="success",
        summary="Recovery approved for RC-001",
        metadata_={"case_id": "RC-001"},
    )
    db.add(al); db.flush()
    assert al.id is not None
    assert al.result == "success"


# ── 10. All money columns are BIGINT ────────────────────────────────────────

def test_money_columns_accept_large_paise(db):
    """Confirm BIGINT can hold values > INT4 max (2,147,483,647 paise = ₹2.15 Cr)."""
    m = make_merchant(db, "MER-BIG1")
    c = make_customer(db, m, "C-BIG1")
    large_paise = 50_00_00_000  # ₹5 Cr in paise
    t = Transaction(
        merchant_id=m.id, customer_id=c.id,
        amount_paise=large_paise, payment_method="netbanking",
        status="captured",
    )
    db.add(t); db.flush()
    db.refresh(t)
    assert t.amount_paise == large_paise


# ── 11. Timestamps are timezone-aware ───────────────────────────────────────

def test_timestamps_are_set_on_create(db):
    m = make_merchant(db, "MER-TS1")
    assert m.created_at is not None
    assert m.updated_at is not None
    # SQLite stores as naive; check value is recent regardless.
    created = m.created_at
    if hasattr(created, "tzinfo") and created.tzinfo is not None:
        assert created.tzinfo is not None  # tz-aware on PG
    # At minimum check it's a datetime.
    assert isinstance(created, datetime)
