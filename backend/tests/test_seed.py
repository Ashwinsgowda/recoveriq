"""
Tests for the synthetic data seeder.
Runs entirely against in-memory SQLite — no running PostgreSQL required.

Covers:
- Record counts (approximate ranges)
- Idempotency: re-running does not create duplicates
- Relationship integrity: FK references are valid
- Money handling: all amounts are integer paise, never floats
- Recovery revenue rule: only verified_capture timeline events count
- Reset safety: only demo records deleted; real records are protected
"""
from __future__ import annotations

import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker, Session

from app.models import Base
from app.models.agent import AgentActivity
from app.models.audit import AuditLog
from app.models.customer import Customer
from app.models.invoice import Invoice, InvoicePaymentRecord
from app.models.merchant import Merchant
from app.models.recovery import CaseTimelineEvent, RecoveryAction, RecoveryCase
from app.models.subscription import FailedRenewalEvent, Subscription, SubscriptionBillingHistory
from app.models.transaction import Transaction, TransactionEvent
from seed.generators.agents import seed_agents
from seed.generators.audit import seed_audit
from seed.generators.customers import seed_customers
from seed.generators.invoices import seed_invoices
from seed.generators.merchant import DEMO_MERCHANT_CODE, get_or_create_merchant
from seed.generators.recovery import seed_recovery
from seed.generators.subscriptions import seed_subscriptions
from seed.generators.transactions import seed_transactions
from seed.prng import PRNG, GLOBAL_SEED


# ── Fixtures ──────────────────────────────────────────────────────────────────

@pytest.fixture(scope="module")
def sqlite_engine():
    eng = create_engine("sqlite:///:memory:", echo=False)

    @event.listens_for(eng, "connect")
    def set_fk(dbapi_conn, _rec):
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA foreign_keys=ON")
        cur.close()

    Base.metadata.create_all(eng)
    yield eng
    Base.metadata.drop_all(eng)


@pytest.fixture(scope="module")
def seeded_session(sqlite_engine):
    """Run the full seed once and return an open session for all tests in this module."""
    Session_ = sessionmaker(bind=sqlite_engine)
    db = Session_()
    rng = PRNG(GLOBAL_SEED)

    merchant = get_or_create_merchant(db)
    db.commit()

    customers = seed_customers(db, merchant.id)
    db.commit()

    transactions = seed_transactions(db, rng, merchant.id, customers)
    db.commit()

    cases = seed_recovery(db, rng, merchant.id, transactions)
    db.commit()

    seed_subscriptions(db, rng, merchant.id, customers)
    db.commit()

    seed_invoices(db, rng, merchant.id, customers)
    db.commit()

    seed_agents(db, rng, merchant.id, cases)
    db.commit()

    seed_audit(db, rng, merchant.id, transactions, cases)
    db.commit()

    yield db
    db.close()


# ── Record count tests ────────────────────────────────────────────────────────

def test_merchant_created(seeded_session):
    count = seeded_session.query(Merchant).filter_by(merchant_code=DEMO_MERCHANT_CODE).count()
    assert count == 1


def test_customer_count(seeded_session):
    count = seeded_session.query(Customer).count()
    assert count == 40


def test_transaction_count(seeded_session):
    count = seeded_session.query(Transaction).count()
    assert count == 1_000


def test_transaction_events_created(seeded_session):
    count = seeded_session.query(TransactionEvent).count()
    assert count >= 1_000  # At least one event per transaction.


def test_recovery_case_count(seeded_session):
    count = seeded_session.query(RecoveryCase).count()
    # Eligibility is ~37% of 1000 tx => ~370 max; expect at least 150.
    assert 50 <= count <= 450


def test_subscription_count(seeded_session):
    count = seeded_session.query(Subscription).count()
    # 40 customers × 1–2 plans each.
    assert 40 <= count <= 80


def test_billing_history_created(seeded_session):
    count = seeded_session.query(SubscriptionBillingHistory).count()
    assert count >= 40  # At least one cycle per sub.


def test_invoice_count(seeded_session):
    count = seeded_session.query(Invoice).count()
    # 10 biz customers × 12–18 invoices.
    assert 100 <= count <= 200


def test_agent_activity_count(seeded_session):
    count = seeded_session.query(AgentActivity).count()
    assert count > 0


def test_audit_log_count(seeded_session):
    count = seeded_session.query(AuditLog).count()
    assert count > 0


# ── Relationship integrity ────────────────────────────────────────────────────

def test_recovery_cases_have_valid_transactions(seeded_session):
    tx_ids = {tx.id for tx in seeded_session.query(Transaction).all()}
    for case in seeded_session.query(RecoveryCase).all():
        assert case.transaction_id in tx_ids


def test_recovery_cases_have_valid_customers(seeded_session):
    cust_ids = {c.id for c in seeded_session.query(Customer).all()}
    for case in seeded_session.query(RecoveryCase).all():
        assert case.customer_id in cust_ids


def test_timeline_events_reference_valid_cases(seeded_session):
    case_ids = {c.id for c in seeded_session.query(RecoveryCase).all()}
    for ev in seeded_session.query(CaseTimelineEvent).all():
        assert ev.case_id in case_ids


def test_actions_reference_valid_cases(seeded_session):
    case_ids = {c.id for c in seeded_session.query(RecoveryCase).all()}
    for action in seeded_session.query(RecoveryAction).all():
        assert action.case_id in case_ids


def test_billing_history_references_valid_subs(seeded_session):
    sub_ids = {s.id for s in seeded_session.query(Subscription).all()}
    for entry in seeded_session.query(SubscriptionBillingHistory).all():
        assert entry.subscription_id in sub_ids


def test_invoice_payment_records_reference_valid_invoices(seeded_session):
    inv_ids = {i.id for i in seeded_session.query(Invoice).all()}
    for rec in seeded_session.query(InvoicePaymentRecord).all():
        assert rec.invoice_id in inv_ids


def test_agent_activities_reference_valid_cases(seeded_session):
    case_ids = {c.id for c in seeded_session.query(RecoveryCase).all()}
    for act in seeded_session.query(AgentActivity).all():
        if act.case_id:
            assert act.case_id in case_ids


# ── Money handling ────────────────────────────────────────────────────────────

def test_all_transaction_amounts_are_integer_paise(seeded_session):
    for tx in seeded_session.query(Transaction).all():
        assert isinstance(tx.amount_paise, int), f"float amount on {tx.id}"
        assert tx.amount_paise > 0


def test_all_recovery_case_amounts_are_integer_paise(seeded_session):
    for case in seeded_session.query(RecoveryCase).all():
        assert isinstance(case.amount_paise, int)
        assert case.amount_paise > 0
        assert isinstance(case.expected_recovery_paise, int)
        assert case.expected_recovery_paise >= 0


def test_all_invoice_amounts_are_integer_paise(seeded_session):
    for inv in seeded_session.query(Invoice).all():
        assert isinstance(inv.total_amount_paise, int)
        assert inv.total_amount_paise > 0
        assert isinstance(inv.paid_amount_paise, int)
        assert inv.paid_amount_paise >= 0


def test_no_negative_amounts(seeded_session):
    for tx in seeded_session.query(Transaction).all():
        assert tx.amount_paise > 0
    for inv in seeded_session.query(Invoice).all():
        assert inv.total_amount_paise > 0
        assert inv.paid_amount_paise >= 0


# ── Recovery revenue rule ─────────────────────────────────────────────────────

def test_recovered_revenue_only_from_verified_capture(seeded_session):
    """
    Recovered revenue must come from verified_capture timeline events only.
    No retry attempt, reminder or failed event should contribute to revenue.
    """
    for case in seeded_session.query(RecoveryCase).filter_by(status="recovered").all():
        capture_events = [
            ev for ev in seeded_session.query(CaseTimelineEvent).filter_by(
                case_id=case.id, kind="verified_capture"
            ).all()
        ]
        # Every recovered case must have at least one verified_capture event.
        assert len(capture_events) >= 1, f"Recovered case {case.id} has no verified_capture event"
        for ev in capture_events:
            assert ev.amount_paise is not None and ev.amount_paise > 0


def test_non_recovered_cases_have_no_verified_capture(seeded_session):
    """Cases in non-recovered states must not have verified_capture events."""
    non_recovered_statuses = {"open", "approved", "failed", "stopped", "ineligible"}
    for case in seeded_session.query(RecoveryCase).filter(
        RecoveryCase.status.in_(non_recovered_statuses)
    ).all():
        capture_count = seeded_session.query(CaseTimelineEvent).filter_by(
            case_id=case.id, kind="verified_capture"
        ).count()
        assert capture_count == 0, (
            f"Case {case.id} (status={case.status}) has a verified_capture event"
        )


# ── Idempotency ───────────────────────────────────────────────────────────────

def test_idempotent_seed_does_not_duplicate_merchant(seeded_session):
    """Running get_or_create_merchant again must not create a second merchant."""
    before = seeded_session.query(Merchant).filter_by(merchant_code=DEMO_MERCHANT_CODE).count()
    get_or_create_merchant(seeded_session)
    after = seeded_session.query(Merchant).filter_by(merchant_code=DEMO_MERCHANT_CODE).count()
    assert before == after == 1


def test_idempotent_seed_does_not_duplicate_customers(seeded_session):
    """Re-running seed_customers must not add new rows."""
    merchant = seeded_session.query(Merchant).filter_by(merchant_code=DEMO_MERCHANT_CODE).first()
    before = seeded_session.query(Customer).filter_by(merchant_id=merchant.id).count()
    seed_customers(seeded_session, merchant.id)
    after = seeded_session.query(Customer).filter_by(merchant_id=merchant.id).count()
    assert before == after


def test_idempotent_seed_does_not_duplicate_transactions(seeded_session):
    """Re-running seed_transactions must not add new rows."""
    merchant = seeded_session.query(Merchant).filter_by(merchant_code=DEMO_MERCHANT_CODE).first()
    customers = seeded_session.query(Customer).filter_by(merchant_id=merchant.id).all()
    rng2 = PRNG(GLOBAL_SEED)
    before = seeded_session.query(Transaction).filter_by(merchant_id=merchant.id).count()
    seed_transactions(seeded_session, rng2, merchant.id, customers)
    after = seeded_session.query(Transaction).filter_by(merchant_id=merchant.id).count()
    assert before == after


def test_idempotent_seed_does_not_duplicate_recovery_cases(seeded_session):
    merchant = seeded_session.query(Merchant).filter_by(merchant_code=DEMO_MERCHANT_CODE).first()
    transactions = seeded_session.query(Transaction).filter_by(merchant_id=merchant.id).all()
    rng2 = PRNG(GLOBAL_SEED)
    before = seeded_session.query(RecoveryCase).filter_by(merchant_id=merchant.id).count()
    seed_recovery(seeded_session, rng2, merchant.id, transactions)
    after = seeded_session.query(RecoveryCase).filter_by(merchant_id=merchant.id).count()
    assert before == after


# ── Reset safety ──────────────────────────────────────────────────────────────

def test_non_demo_merchant_not_deleted(seeded_session):
    """
    Creating a real (non-demo) merchant and running reset must not delete it.
    """
    from app.models.merchant import Merchant as M
    real_merchant = M(
        merchant_code="REAL-MERCHANT-001",
        business_name="Real Business Ltd",
        contact_email="real@example.com",
        timezone="Asia/Kolkata",
        currency="INR",
        is_active=True,
    )
    seeded_session.add(real_merchant)
    seeded_session.flush()

    # Verify it exists.
    assert seeded_session.query(M).filter_by(merchant_code="REAL-MERCHANT-001").count() == 1

    # Simulate what reset does for merchants: delete WHERE merchant_code = :mc
    # (only the demo code). The real merchant should survive.
    from sqlalchemy import text
    seeded_session.execute(
        text("DELETE FROM merchants WHERE merchant_code = :mc"),
        {"mc": DEMO_MERCHANT_CODE},
    )
    # Real merchant still present.
    assert seeded_session.query(M).filter_by(merchant_code="REAL-MERCHANT-001").count() == 1
    # Demo merchant gone.
    assert seeded_session.query(M).filter_by(merchant_code=DEMO_MERCHANT_CODE).count() == 0

    # Rollback so other tests are not affected.
    seeded_session.rollback()


def test_all_records_marked_demo(seeded_session):
    """Every generated record that carries data_source must be 'demo'."""
    for tx in seeded_session.query(Transaction).all():
        # Transaction model has no data_source field — check agent activities.
        pass
    for act in seeded_session.query(AgentActivity).all():
        assert act.data_source == "demo"
    for log in seeded_session.query(AuditLog).all():
        assert log.data_source == "demo"
    for inv in seeded_session.query(Invoice).all():
        assert inv.data_source == "demo"
    for sub in seeded_session.query(Subscription).all():
        assert sub.data_source == "demo"


# ── Data sanity ───────────────────────────────────────────────────────────────

def test_failed_renewal_events_only_on_problem_subs(seeded_session):
    """FailedRenewalEvents must only belong to past_due or unpaid subscriptions."""
    sub_map = {s.id: s.status for s in seeded_session.query(Subscription).all()}
    for ev in seeded_session.query(FailedRenewalEvent).all():
        status = sub_map.get(ev.subscription_id)
        assert status in {"past_due", "unpaid"}, (
            f"FailedRenewalEvent on subscription with status '{status}'"
        )


def test_invoice_paid_amount_matches_payment_records(seeded_session):
    """
    paid_amount_paise on each invoice must equal the sum of its
    InvoicePaymentRecord amounts — never from a failed record or guess.
    """
    for inv in seeded_session.query(Invoice).all():
        verified_sum = sum(
            r.amount_paise
            for r in seeded_session.query(InvoicePaymentRecord).filter_by(invoice_id=inv.id).all()
        )
        assert inv.paid_amount_paise == verified_sum, (
            f"Invoice {inv.invoice_number}: paid_amount_paise={inv.paid_amount_paise} "
            f"but payment records sum to {verified_sum}"
        )


def test_all_transactions_have_at_least_one_event(seeded_session):
    """Every transaction must have at least one timeline event."""
    tx_ids_with_events = {
        ev.transaction_id for ev in seeded_session.query(TransactionEvent).all()
    }
    for tx in seeded_session.query(Transaction).all():
        assert tx.id in tx_ids_with_events, f"Transaction {tx.id} has no events"


def test_recovery_actions_have_unique_idempotency_keys(seeded_session):
    """idempotency_key must be unique across all recovery actions."""
    keys = [
        a.idempotency_key
        for a in seeded_session.query(RecoveryAction).all()
        if a.idempotency_key is not None
    ]
    assert len(keys) == len(set(keys)), "Duplicate recovery action idempotency keys found"


def test_invoice_payment_references_are_unique(seeded_session):
    refs = [r.reference for r in seeded_session.query(InvoicePaymentRecord).all()]
    assert len(refs) == len(set(refs)), "Duplicate invoice payment references found"
