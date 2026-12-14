"""
API endpoint tests for Phase 5: Dashboard, Transactions, Recovery Cases.

Uses in-memory SQLite with the full seed dataset.
Tests: pagination, filtering, empty results, invalid IDs, error handling,
merchant isolation, action safety, idempotency, and dashboard calculations.
"""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker, Session

from app.database import get_db
from app.main import create_app
from app.models import Base
from app.services.auth_service import DEFAULT_USERS, issue_access_token
from app.services.rate_limiter import rate_limiter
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
# SQLite in-memory: each connection is an isolated database.
# We use a single shared connection for the whole module so the seed
# data written by seeded_db is visible to the TestClient sessions.

@pytest.fixture(scope="module")
def shared_connection():
    """One in-memory SQLite connection shared across all module-scoped fixtures."""
    eng = create_engine(
        "sqlite:///:memory:",
        echo=False,
        connect_args={"check_same_thread": False},
    )

    @event.listens_for(eng, "connect")
    def fk(dbapi_conn, _rec):
        c = dbapi_conn.cursor()
        c.execute("PRAGMA foreign_keys=ON")
        c.close()

    conn = eng.connect()
    Base.metadata.create_all(conn)
    yield conn, eng
    conn.close()


@pytest.fixture(scope="module")
def seeded_db(shared_connection):
    conn, eng = shared_connection
    Session_ = sessionmaker(bind=conn)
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
    db.close()
    read_db = Session_()
    yield read_db
    read_db.close()


@pytest.fixture(scope="module")
def client(shared_connection, seeded_db):
    conn, eng = shared_connection
    app = create_app()
    Session_ = sessionmaker(bind=conn)

    def override_db():
        db = Session_()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_db
    rate_limiter.reset()
    token = issue_access_token(DEFAULT_USERS["admin@recoveriq.com"])
    with TestClient(app, headers={"Authorization": f"Bearer {token}"}) as c:
        yield c


# ── Dashboard ─────────────────────────────────────────────────────────────────

class TestDashboard:
    def test_dashboard_200(self, client):
        r = client.get("/api/dashboard")
        assert r.status_code == 200

    def test_dashboard_shape(self, client):
        d = client.get("/api/dashboard").json()
        assert "kpis" in d
        assert "trend" in d
        assert "failureDistribution" in d
        assert "recoveryOutcome" in d
        assert "opportunities" in d
        assert "activity" in d

    def test_kpis_are_non_negative(self, client):
        kpis = client.get("/api/dashboard").json()["kpis"]
        assert kpis["totalTransactionsCount"] >= 0
        assert kpis["totalTransactionValuePaise"] >= 0
        assert kpis["revenueAtRiskPaise"] >= 0
        assert kpis["verifiedRecoveredRevenuePaise"] >= 0
        assert 0.0 <= kpis["recoveryRate"] <= 100.0

    def test_all_paise_values_are_integers(self, client):
        d = client.get("/api/dashboard").json()
        kpis = d["kpis"]
        for key in ["totalTransactionValuePaise", "revenueAtRiskPaise", "verifiedRecoveredRevenuePaise"]:
            assert isinstance(kpis[key], int), f"{key} is not int"

    def test_verified_recovered_not_greater_than_at_risk(self, client):
        kpis = client.get("/api/dashboard").json()["kpis"]
        # Can be equal (100% recovery) but never exceed revenue at risk.
        assert kpis["verifiedRecoveredRevenuePaise"] <= kpis["revenueAtRiskPaise"]

    def test_trend_has_7_points(self, client):
        trend = client.get("/api/dashboard").json()["trend"]
        assert len(trend) == 7

    def test_trend_points_non_negative_paise(self, client):
        for point in client.get("/api/dashboard").json()["trend"]:
            assert point["atRiskPaise"] >= 0
            assert point["recoveredPaise"] >= 0

    def test_failure_distribution_has_valid_reasons(self, client):
        valid = {
            "insufficient_funds", "expired_card", "network_error",
            "fraud_block", "card_declined", "incorrect_cvv",
        }
        for slice_ in client.get("/api/dashboard").json()["failureDistribution"]:
            assert slice_["reason"] in valid

    def test_recovery_outcome_valid_buckets(self, client):
        valid = {"recovered", "in_progress", "failed_final", "written_off"}
        for slice_ in client.get("/api/dashboard").json()["recoveryOutcome"]:
            assert slice_["outcome"] in valid

    def test_opportunities_are_open_cases(self, client):
        for opp in client.get("/api/dashboard").json()["opportunities"]:
            assert opp["status"] == "open"

    def test_dashboard_with_date_range(self, client):
        r = client.get("/api/dashboard", params={"from": "2026-01-01", "to": "2026-12-31"})
        assert r.status_code == 200


# ── Transactions ──────────────────────────────────────────────────────────────

class TestTransactions:
    def test_list_200(self, client):
        r = client.get("/api/transactions")
        assert r.status_code == 200

    def test_list_pagination_shape(self, client):
        d = client.get("/api/transactions", params={"pageSize": 10}).json()
        assert "items" in d
        assert "total" in d
        assert "page" in d
        assert "pageSize" in d
        assert "totalPages" in d
        assert len(d["items"]) <= 10

    def test_list_total_matches_seed(self, client):
        d = client.get("/api/transactions", params={"pageSize": 1}).json()
        assert d["total"] == 1000

    def test_filter_by_status_captured(self, client):
        d = client.get("/api/transactions", params={"status": "captured", "pageSize": 5}).json()
        for item in d["items"]:
            assert item["status"] == "captured"

    def test_filter_by_status_failed(self, client):
        d = client.get("/api/transactions", params={"status": "failed", "pageSize": 5}).json()
        for item in d["items"]:
            assert item["status"] == "failed"

    def test_filter_by_payment_method(self, client):
        d = client.get("/api/transactions", params={"method": "upi", "pageSize": 5}).json()
        for item in d["items"]:
            assert item["paymentMethod"] == "upi"

    def test_filter_by_failure_reason(self, client):
        d = client.get("/api/transactions", params={"failure": "insufficient_funds", "pageSize": 5}).json()
        for item in d["items"]:
            assert item["failureReason"] == "insufficient_funds"

    def test_search_returns_results(self, client):
        # Search by partial external ID prefix — all seed IDs start with pay_DEMO.
        d = client.get("/api/transactions", params={"search": "DEMO"}).json()
        assert d["total"] > 0

    def test_all_amounts_are_integer_paise(self, client):
        items = client.get("/api/transactions", params={"pageSize": 20}).json()["items"]
        for item in items:
            assert isinstance(item["amountPaise"], int)
            assert item["amountPaise"] > 0

    def test_sort_asc(self, client):
        items = client.get(
            "/api/transactions", params={"sortBy": "amount", "sortDir": "asc", "pageSize": 5}
        ).json()["items"]
        amounts = [i["amountPaise"] for i in items]
        assert amounts == sorted(amounts)

    def test_sort_desc(self, client):
        items = client.get(
            "/api/transactions", params={"sortBy": "amount", "sortDir": "desc", "pageSize": 5}
        ).json()["items"]
        amounts = [i["amountPaise"] for i in items]
        assert amounts == sorted(amounts, reverse=True)

    def test_page_2_different_from_page_1(self, client):
        p1 = {i["id"] for i in client.get(
            "/api/transactions", params={"page": 1, "pageSize": 20}
        ).json()["items"]}
        p2 = {i["id"] for i in client.get(
            "/api/transactions", params={"page": 2, "pageSize": 20}
        ).json()["items"]}
        assert p1.isdisjoint(p2)

    def test_detail_200(self, client):
        # Get any transaction ID from the list.
        items = client.get("/api/transactions", params={"pageSize": 1}).json()["items"]
        tx_id = items[0]["id"]
        r = client.get(f"/api/transactions/{tx_id}")
        assert r.status_code == 200

    def test_detail_has_events(self, client):
        items = client.get("/api/transactions", params={"pageSize": 1}).json()["items"]
        tx_id = items[0]["id"]
        d = client.get(f"/api/transactions/{tx_id}").json()
        assert "events" in d
        assert len(d["events"]) >= 1

    def test_detail_has_customer_fields(self, client):
        items = client.get("/api/transactions", params={"pageSize": 1}).json()["items"]
        tx_id = items[0]["id"]
        d = client.get(f"/api/transactions/{tx_id}").json()
        assert "customerName" in d
        assert "customerEmail" in d

    def test_detail_404(self, client):
        r = client.get("/api/transactions/nonexistent-id-xyz")
        assert r.status_code == 404
        assert r.json()["detail"]["error"]["code"] == "NOT_FOUND"

    def test_empty_result_on_impossible_filter(self, client):
        d = client.get("/api/transactions", params={"search": "ZZZZZNOSUCHTHING99999"}).json()
        assert d["total"] == 0
        assert d["items"] == []


# ── Recovery Cases ────────────────────────────────────────────────────────────

class TestRecoveryCases:
    def test_list_200(self, client):
        r = client.get("/api/recovery-cases")
        assert r.status_code == 200

    def test_list_pagination_shape(self, client):
        d = client.get("/api/recovery-cases", params={"pageSize": 5}).json()
        assert "items" in d
        assert "total" in d
        assert len(d["items"]) <= 5

    def test_list_total_positive(self, client):
        d = client.get("/api/recovery-cases", params={"pageSize": 1}).json()
        assert d["total"] > 50  # Should have hundreds of cases.

    def test_filter_by_status_open(self, client):
        d = client.get("/api/recovery-cases", params={"status": "open", "pageSize": 5}).json()
        for item in d["items"]:
            assert item["status"] == "open"

    def test_filter_by_risk(self, client):
        d = client.get("/api/recovery-cases", params={"risk": "high", "pageSize": 5}).json()
        for item in d["items"]:
            assert item["riskCategory"] == "high"

    def test_filter_by_min_probability(self, client):
        d = client.get("/api/recovery-cases", params={"minProbability": 80, "pageSize": 5}).json()
        for item in d["items"]:
            assert item["mlProbability"] >= 80

    def test_filter_by_min_amount(self, client):
        min_paise = 500_00
        d = client.get("/api/recovery-cases", params={"minAmountPaise": min_paise, "pageSize": 5}).json()
        for item in d["items"]:
            assert item["amountPaise"] >= min_paise

    def test_all_amounts_are_integer_paise(self, client):
        items = client.get("/api/recovery-cases", params={"pageSize": 20}).json()["items"]
        for item in items:
            assert isinstance(item["amountPaise"], int)
            assert item["amountPaise"] > 0

    def test_detail_200(self, client):
        items = client.get("/api/recovery-cases", params={"pageSize": 1}).json()["items"]
        case_id = items[0]["id"]
        r = client.get(f"/api/recovery-cases/{case_id}")
        assert r.status_code == 200

    def test_detail_has_timeline(self, client):
        items = client.get("/api/recovery-cases", params={"pageSize": 1}).json()["items"]
        case_id = items[0]["id"]
        d = client.get(f"/api/recovery-cases/{case_id}").json()
        assert "timeline" in d
        assert len(d["timeline"]) >= 1

    def test_detail_has_diagnosis(self, client):
        # Find a case that has a diagnosis (open/approved/executing status).
        d = client.get("/api/recovery-cases", params={"status": "open", "pageSize": 5}).json()
        if d["items"]:
            case_id = d["items"][0]["id"]
            case = client.get(f"/api/recovery-cases/{case_id}").json()
            assert "diagnosis" in case
            # diagnosis should not expose chain-of-thought.
            if case["diagnosis"]:
                assert "chain_of_thought" not in str(case["diagnosis"])

    def test_detail_has_action_gating_flags(self, client):
        items = client.get("/api/recovery-cases", params={"pageSize": 1}).json()["items"]
        case_id = items[0]["id"]
        d = client.get(f"/api/recovery-cases/{case_id}").json()
        assert "canApprove" in d
        assert "canExecute" in d
        assert "canStop" in d

    def test_detail_404(self, client):
        r = client.get("/api/recovery-cases/nonexistent-id-xyz")
        assert r.status_code == 404

    def test_action_on_nonexistent_case_404(self, client):
        r = client.post(
            "/api/recovery-cases/nonexistent/action",
            json={"action": "analyse"},
        )
        assert r.status_code == 404

    def test_action_analyse_on_open_case(self, client):
        # Find an open case.
        d = client.get("/api/recovery-cases", params={"status": "open", "pageSize": 5}).json()
        if not d["items"]:
            pytest.skip("No open cases in seed data.")
        case_id = d["items"][0]["id"]
        r = client.post(
            f"/api/recovery-cases/{case_id}/action",
            json={"action": "analyse"},
            params={"dryRun": True},
        )
        assert r.status_code == 200
        body = r.json()
        assert body["outcome"] == "dry_run"
        assert "dry-run" in body["message"].lower() or "dry run" in body["message"].lower()

        # Repeating analyse on the same case must not collide on idempotency_key.
        r2 = client.post(
            f"/api/recovery-cases/{case_id}/action",
            json={"action": "analyse"},
            params={"dryRun": True},
        )
        assert r2.status_code == 200

    def test_action_approve_on_open_case(self, client):
        # Find an open case that allows approval.
        d = client.get("/api/recovery-cases", params={"status": "open", "pageSize": 20}).json()
        approvable = [i for i in d["items"] if i["canApprove"]]
        if not approvable:
            pytest.skip("No open+approvable cases.")
        case_id = approvable[0]["id"]
        r = client.post(
            f"/api/recovery-cases/{case_id}/action",
            json={"action": "approve"},
            params={"dryRun": True},
        )
        assert r.status_code == 200
        body = r.json()
        assert body["outcome"] == "dry_run"
        # updatedCase should reflect new status.
        assert body["updatedCase"]["status"] == "approved"

    def test_live_execute_recovers_case_and_records_capture(self, client):
        # Find an approved case (or approve an open one) and execute with dryRun=false.
        d = client.get("/api/recovery-cases", params={"status": "approved", "pageSize": 20}).json()
        executable = [i for i in d["items"] if i["canExecute"] and i["failureCategory"] not in {"fraud_block", "incorrect_cvv"}]
        if not executable:
            pytest.skip("No executable soft-decline approved cases.")
        case_id = executable[0]["id"]
        r = client.post(
            f"/api/recovery-cases/{case_id}/action",
            json={"action": "execute"},
            params={"dryRun": False},
        )
        assert r.status_code == 200
        body = r.json()
        assert body["outcome"] == "success"
        assert body["updatedCase"]["status"] == "recovered"
        kinds = [ev["kind"] for ev in body["updatedCase"]["timeline"]]
        assert "verified_capture" in kinds

    def test_hinglish_outreach_and_batch_recovery_with_stopping_rules(self, client):
        r_batch = client.post(
            "/api/recovery-cases/batch",
            json={
                "maxCases": 5,
                "minProbability": 60,
                "autoApprove": True,
                "respectStoppingRules": True,
                "channel": "auto",
            },
        )
        assert r_batch.status_code == 200
        b = r_batch.json()
        assert b["evaluatedCount"] <= 5
        assert b["recoveredCount"] + b["stoppedCount"] + b["failedCount"] == b["evaluatedCount"]
        assert isinstance(b["totalRecoveredPaise"], int)
        assert len(b["stoppingRulesApplied"]) >= 1
        assert b["batchAuditId"]

    def test_action_on_recovered_case_rejected(self, client):
        # A recovered case should not be approvable or executable.
        d = client.get("/api/recovery-cases", params={"status": "recovered", "pageSize": 5}).json()
        if not d["items"]:
            pytest.skip("No recovered cases.")
        case_id = d["items"][0]["id"]
        r = client.post(
            f"/api/recovery-cases/{case_id}/action",
            json={"action": "approve"},
        )
        assert r.status_code == 422
        assert r.json()["detail"]["error"]["code"] == "ACTION_REJECTED"

    def test_invalid_action_type_422(self, client):
        items = client.get("/api/recovery-cases", params={"pageSize": 1}).json()["items"]
        case_id = items[0]["id"]
        r = client.post(
            f"/api/recovery-cases/{case_id}/action",
            json={"action": "LAUNCH_MISSILES"},
        )
        # FastAPI returns 422 for invalid enum.
        assert r.status_code == 422

    def test_empty_filter_result(self, client):
        d = client.get(
            "/api/recovery-cases",
            params={"minAmountPaise": 999_999_999_00},
        ).json()
        assert d["total"] == 0
        assert d["items"] == []

    def test_recovered_cases_have_verified_capture_in_timeline(self, client):
        d = client.get("/api/recovery-cases", params={"status": "recovered", "pageSize": 5}).json()
        for item in d["items"]:
            case = client.get(f"/api/recovery-cases/{item['id']}").json()
            kinds = [ev["kind"] for ev in case["timeline"]]
            assert "verified_capture" in kinds, f"Recovered case {item['id']} has no verified_capture"


# ── Merchant isolation ────────────────────────────────────────────────────────

class TestMerchantIsolation:
    """
    All queries must be scoped to the demo merchant.
    If the demo merchant is absent, endpoints return 503.
    """
    def test_list_transactions_scoped_to_demo_merchant(self, client, seeded_db):
        from app.models.transaction import Transaction as Tx
        merchant_ids = {
            tx.merchant_id
            for tx in seeded_db.query(Tx).limit(50).all()
        }
        from app.models.merchant import Merchant
        demo = seeded_db.query(Merchant).filter_by(merchant_code=DEMO_MERCHANT_CODE).first()
        # Every transaction must belong to the demo merchant.
        assert merchant_ids == {demo.id}

    def test_seed_required_503_without_merchant(self, shared_connection):
        """A fresh DB (no seed data) must return 503 SEED_REQUIRED."""
        fresh_engine = create_engine(
            "sqlite:///:memory:",
            echo=False,
            connect_args={"check_same_thread": False},
        )
        fresh_conn = fresh_engine.connect()
        Base.metadata.create_all(fresh_conn)
        FreshSession = sessionmaker(bind=fresh_conn)

        fresh_app = create_app()

        def fresh_db():
            db = FreshSession()
            try:
                yield db
            finally:
                db.close()

        fresh_app.dependency_overrides[get_db] = fresh_db
        token = issue_access_token(DEFAULT_USERS["admin@recoveriq.com"])
        with TestClient(fresh_app, headers={"Authorization": f"Bearer {token}"}) as fresh_client:
            r = fresh_client.get("/api/transactions")
            assert r.status_code == 503
        fresh_conn.close()
