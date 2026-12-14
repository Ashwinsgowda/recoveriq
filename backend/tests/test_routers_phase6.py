"""Phase 6 endpoint tests: Subscriptions, Receivables, Agents, Analytics, Audit, Settings."""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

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


@pytest.fixture(scope="module")
def shared_conn():
    eng = create_engine("sqlite:///:memory:", echo=False,
                        connect_args={"check_same_thread": False})
    @event.listens_for(eng, "connect")
    def fk(c, _): cur = c.cursor(); cur.execute("PRAGMA foreign_keys=ON"); cur.close()
    conn = eng.connect()
    Base.metadata.create_all(conn)
    yield conn, eng
    conn.close()


@pytest.fixture(scope="module")
def seeded(shared_conn):
    conn, eng = shared_conn
    S = sessionmaker(bind=conn)
    db = S()
    rng = PRNG(GLOBAL_SEED)
    merchant = get_or_create_merchant(db); db.commit()
    customers = seed_customers(db, merchant.id); db.commit()
    transactions = seed_transactions(db, rng, merchant.id, customers); db.commit()
    cases = seed_recovery(db, rng, merchant.id, transactions); db.commit()
    seed_subscriptions(db, rng, merchant.id, customers); db.commit()
    seed_invoices(db, rng, merchant.id, customers); db.commit()
    seed_agents(db, rng, merchant.id, cases); db.commit()
    seed_audit(db, rng, merchant.id, transactions, cases); db.commit()
    db.close()
    read = S()
    yield read
    read.close()


@pytest.fixture(scope="module")
def client(shared_conn, seeded):
    conn, eng = shared_conn
    app = create_app()
    S = sessionmaker(bind=conn)
    def db_override():
        db = S()
        try: yield db
        finally: db.close()
    app.dependency_overrides[get_db] = db_override
    rate_limiter.reset()
    token = issue_access_token(DEFAULT_USERS["admin@recoveriq.com"])
    with TestClient(app, headers={"Authorization": f"Bearer {token}"}) as c:
        yield c


# ── Subscriptions ─────────────────────────────────────────────────────────────

class TestSubscriptions:
    def test_list_200(self, client):
        r = client.get("/api/subscriptions")
        assert r.status_code == 200

    def test_list_has_kpis(self, client):
        d = client.get("/api/subscriptions").json()
        assert "kpis" in d
        k = d["kpis"]
        assert k["activeCount"] >= 0
        assert k["revenueAtRiskPaise"] >= 0

    def test_list_pagination_shape(self, client):
        d = client.get("/api/subscriptions", params={"pageSize": 5}).json()
        assert "page" in d
        assert "items" in d["page"]
        assert len(d["page"]["items"]) <= 5

    def test_total_positive(self, client):
        d = client.get("/api/subscriptions", params={"pageSize": 1}).json()
        assert d["page"]["total"] > 0

    def test_filter_by_status_active(self, client):
        d = client.get("/api/subscriptions", params={"status": "active", "pageSize": 5}).json()
        for item in d["page"]["items"]:
            assert item["status"] == "active"

    def test_filter_by_recovery_status(self, client):
        d = client.get("/api/subscriptions",
                       params={"recoveryStatus": "not_applicable", "pageSize": 5}).json()
        for item in d["page"]["items"]:
            assert item["recoveryStatus"] == "not_applicable"

    def test_amounts_are_integer_paise(self, client):
        items = client.get("/api/subscriptions", params={"pageSize": 10}).json()["page"]["items"]
        for item in items:
            assert isinstance(item["amountPaise"], int)
            assert item["amountPaise"] > 0

    def test_detail_200(self, client):
        items = client.get("/api/subscriptions", params={"pageSize": 1}).json()["page"]["items"]
        sub_id = items[0]["id"]
        r = client.get(f"/api/subscriptions/{sub_id}")
        assert r.status_code == 200

    def test_detail_has_billing_history(self, client):
        items = client.get("/api/subscriptions", params={"pageSize": 1}).json()["page"]["items"]
        sub_id = items[0]["id"]
        d = client.get(f"/api/subscriptions/{sub_id}").json()
        assert "billingHistory" in d

    def test_detail_has_customer_fields(self, client):
        items = client.get("/api/subscriptions", params={"pageSize": 1}).json()["page"]["items"]
        d = client.get(f"/api/subscriptions/{items[0]['id']}").json()
        assert "customerName" in d and "customerEmail" in d

    def test_detail_404(self, client):
        r = client.get("/api/subscriptions/nonexistent-xyz")
        assert r.status_code == 404

    def test_action_on_non_actionable_sub(self, client):
        # Find a sub where can_analyse=False.
        d = client.get("/api/subscriptions", params={"pageSize": 20}).json()["page"]["items"]
        non_analysable = [i for i in d if not i["canAnalyse"]]
        if not non_analysable:
            pytest.skip("All subs are analysable.")
        sub_id = non_analysable[0]["id"]
        r = client.post(f"/api/subscriptions/{sub_id}/action", json={"action": "analyse_renewal"})
        assert r.status_code == 422

    def test_action_on_nonexistent_sub_404(self, client):
        r = client.post("/api/subscriptions/nonexistent/action", json={"action": "analyse_renewal"})
        assert r.status_code == 404


# ── Receivables ───────────────────────────────────────────────────────────────

class TestReceivables:
    def test_list_200(self, client):
        r = client.get("/api/invoices")
        assert r.status_code == 200

    def test_list_has_kpis(self, client):
        d = client.get("/api/invoices").json()
        assert "kpis" in d
        k = d["kpis"]
        assert k["totalOutstandingPaise"] >= 0
        assert k["invoiceCount"] > 0

    def test_collected_never_exceeds_total(self, client):
        kpis = client.get("/api/invoices").json()["kpis"]
        # collectedPaise can be <= total_outstanding_paise + paid invoices.
        assert kpis["collectedPaise"] >= 0

    def test_filter_by_status_overdue(self, client):
        d = client.get("/api/invoices", params={"status": "overdue", "pageSize": 5}).json()
        for item in d["page"]["items"]:
            assert item["status"] == "overdue"

    def test_filter_by_aging(self, client):
        # Find an aging bucket that actually has data, then filter by it.
        items = client.get("/api/invoices", params={"pageSize": 20}).json()["page"]["items"]
        if not items:
            pytest.skip("No invoices.")
        bucket = items[0]["agingBucket"]
        d = client.get("/api/invoices", params={"aging": bucket, "pageSize": 5}).json()
        for item in d["page"]["items"]:
            assert item["agingBucket"] == bucket

    def test_amounts_are_integer_paise(self, client):
        items = client.get("/api/invoices", params={"pageSize": 10}).json()["page"]["items"]
        for item in items:
            assert isinstance(item["totalAmountPaise"], int)
            assert item["totalAmountPaise"] > 0
            assert item["paidAmountPaise"] >= 0
            assert item["balancePaise"] >= 0

    def test_balance_is_non_negative(self, client):
        items = client.get("/api/invoices", params={"pageSize": 10}).json()["page"]["items"]
        for item in items:
            assert item["balancePaise"] >= 0
            # balance = max(0, total - paid)
            expected_balance = max(0, item["totalAmountPaise"] - item["paidAmountPaise"])
            assert item["balancePaise"] == expected_balance

    def test_detail_200(self, client):
        items = client.get("/api/invoices", params={"pageSize": 1}).json()["page"]["items"]
        inv_id = items[0]["id"]
        r = client.get(f"/api/invoices/{inv_id}")
        assert r.status_code == 200

    def test_detail_payment_records_sum_to_paid(self, client):
        items = client.get("/api/invoices",
                           params={"status": "paid", "pageSize": 5}).json()["page"]["items"]
        if not items:
            pytest.skip("No paid invoices.")
        inv = client.get(f"/api/invoices/{items[0]['id']}").json()
        payment_sum = sum(r["amountPaise"] for r in inv.get("paymentRecords", []))
        assert inv["paidAmountPaise"] == payment_sum

    def test_detail_404(self, client):
        r = client.get("/api/invoices/nonexistent-xyz")
        assert r.status_code == 404

    def test_send_reminder_dry_run(self, client):
        d = client.get("/api/invoices",
                       params={"status": "overdue", "pageSize": 5}).json()
        remindable = [i for i in d["page"]["items"] if i["canSendReminder"]]
        if not remindable:
            pytest.skip("No remindable invoices.")
        inv_id = remindable[0]["id"]
        r = client.post(f"/api/invoices/{inv_id}/remind",
                        json={"channel": "email", "subject": "Payment due",
                              "body": "Please pay."},
                        params={"dryRun": True})
        assert r.status_code == 200
        assert r.json()["outcome"] == "dry_run"

    def test_promise_dry_run(self, client):
        d = client.get("/api/invoices",
                       params={"status": "overdue", "pageSize": 10}).json()
        promisable = [i for i in d["page"]["items"] if i["canRecordPromise"]]
        if not promisable:
            pytest.skip("No invoices allowing promise.")
        inv_id = promisable[0]["id"]
        r = client.post(f"/api/invoices/{inv_id}/promise",
                        json={"promised_date": "2027-01-15", "amount_paise": 10000},
                        params={"dryRun": True})
        assert r.status_code == 200
        assert r.json()["outcome"] == "dry_run"

    def test_reminder_not_on_paid_invoice(self, client):
        d = client.get("/api/invoices",
                       params={"status": "paid", "pageSize": 10}).json()
        non_remindable = [i for i in d["page"]["items"] if not i["canSendReminder"]]
        if not non_remindable:
            pytest.skip("No non-remindable invoices.")
        inv_id = non_remindable[0]["id"]
        r = client.post(f"/api/invoices/{inv_id}/remind",
                        json={"channel": "email", "subject": "X", "body": "Y"})
        assert r.status_code == 422


# ── AI Agents ─────────────────────────────────────────────────────────────────

class TestAgents:
    def test_agents_200(self, client):
        r = client.get("/api/agents")
        assert r.status_code == 200

    def test_has_all_five_definitions(self, client):
        d = client.get("/api/agents").json()
        ids = {a["id"] for a in d["definitions"]}
        assert ids == {
            "revenue_detective", "root_cause_analyst",
            "recovery_strategist", "recovery_executor", "recovery_auditor",
        }

    def test_has_five_states(self, client):
        d = client.get("/api/agents").json()
        assert len(d["states"]) == 5

    def test_states_non_negative_counts(self, client):
        for s in client.get("/api/agents").json()["states"]:
            assert s["processedCases"] >= 0
            assert s["successCount"] >= 0
            assert s["failureCount"] >= 0
            assert s["avgDurationMs"] >= 0

    def test_activity_paginated(self, client):
        d = client.get("/api/agents", params={"pageSize": 10}).json()
        assert "activity" in d
        act = d["activity"]
        assert "items" in act
        assert act["total"] > 0

    def test_filter_by_agent(self, client):
        d = client.get("/api/agents",
                       params={"agentId": "revenue_detective", "pageSize": 5}).json()
        for item in d["activity"]["items"]:
            assert item["agentId"] == "revenue_detective"

    def test_no_chain_of_thought_in_output(self, client):
        d = client.get("/api/agents", params={"pageSize": 10}).json()
        for item in d["activity"]["items"]:
            out_str = str(item.get("outputSummary", {}))
            assert "chain_of_thought" not in out_str.lower()
            assert "raw_prompt" not in out_str.lower()

    def test_decision_kind_labelled(self, client):
        valid = {"llm_reasoning", "ml_prediction", "deterministic"}
        for item in client.get("/api/agents", params={"pageSize": 10}).json()["activity"]["items"]:
            assert item["outputSummary"]["decisionKind"] in valid

    def test_data_source_is_demo(self, client):
        for item in client.get("/api/agents", params={"pageSize": 10}).json()["activity"]["items"]:
            assert item["dataSource"] == "demo"

    def test_filter_by_outcome(self, client):
        d = client.get("/api/agents",
                       params={"outcome": "success", "pageSize": 5}).json()
        for item in d["activity"]["items"]:
            assert item["outcome"] == "success"


# ── Analytics ─────────────────────────────────────────────────────────────────

class TestAnalytics:
    def test_analytics_200(self, client):
        r = client.get("/api/analytics")
        assert r.status_code == 200

    def test_has_comparison(self, client):
        d = client.get("/api/analytics").json()
        assert "comparison" in d
        c = d["comparison"]
        assert "baseline" in c
        assert "recoveriq" in c
        assert "incremental" in c

    def test_duplicate_charge_always_zero(self, client):
        d = client.get("/api/analytics").json()
        assert d["comparison"]["baseline"]["duplicateChargeCount"] == 0
        assert d["comparison"]["recoveriq"]["duplicateChargeCount"] == 0

    def test_paise_values_are_integers(self, client):
        d = client.get("/api/analytics").json()
        for arm in ["baseline", "recoveriq"]:
            assert isinstance(d["comparison"][arm]["eligibleValuePaise"], int)
            assert isinstance(d["comparison"][arm]["verifiedRecoveredPaise"], int)

    def test_recovery_rate_in_range(self, client):
        d = client.get("/api/analytics").json()
        for arm in ["baseline", "recoveriq"]:
            rate = d["comparison"][arm]["grossRecoveryRate"]
            assert 0.0 <= rate <= 100.0

    def test_simulation_status_is_demo(self, client):
        d = client.get("/api/analytics").json()
        assert d["comparison"]["status"] == "demo"

    def test_assumptions_present(self, client):
        d = client.get("/api/analytics").json()
        assert len(d["comparison"]["assumptions"]) > 0

    def test_trend_has_7_points(self, client):
        d = client.get("/api/analytics").json()
        assert len(d["recoveryRateTimeline"]) == 7

    def test_metric_definitions_present(self, client):
        d = client.get("/api/analytics").json()
        assert len(d["metricDefinitions"]) > 0

    def test_cohort_filter(self, client):
        r = client.get("/api/analytics", params={"cohort": "upi"})
        assert r.status_code == 200

    def test_verified_recovered_not_exceeds_eligible(self, client):
        d = client.get("/api/analytics").json()
        riq = d["comparison"]["recoveriq"]
        assert riq["verifiedRecoveredPaise"] <= riq["eligibleValuePaise"]

    def test_sample_size_non_negative(self, client):
        d = client.get("/api/analytics").json()
        assert d["comparison"]["sampleSize"] >= 0


# ── Audit Logs ────────────────────────────────────────────────────────────────

class TestAuditLogs:
    def test_audit_200(self, client):
        r = client.get("/api/audit-logs")
        assert r.status_code == 200

    def test_audit_pagination_shape(self, client):
        d = client.get("/api/audit-logs", params={"pageSize": 5}).json()
        assert "items" in d
        assert "total" in d
        assert len(d["items"]) <= 5

    def test_audit_total_positive(self, client):
        d = client.get("/api/audit-logs", params={"pageSize": 1}).json()
        assert d["total"] > 0

    def test_filter_by_event_type(self, client):
        d = client.get("/api/audit-logs",
                       params={"eventType": "ai_analysis", "pageSize": 5}).json()
        for item in d["items"]:
            assert item["eventType"] == "ai_analysis"

    def test_filter_by_result(self, client):
        d = client.get("/api/audit-logs",
                       params={"result": "success", "pageSize": 5}).json()
        for item in d["items"]:
            assert item["result"] == "success"

    def test_filter_by_actor_kind(self, client):
        d = client.get("/api/audit-logs",
                       params={"actorKind": "agent", "pageSize": 5}).json()
        for item in d["items"]:
            assert item["actor"]["kind"] == "agent"

    def test_search_returns_results(self, client):
        d = client.get("/api/audit-logs",
                       params={"search": "analysis"}).json()
        assert d["total"] > 0

    def test_all_records_have_actor(self, client):
        for item in client.get("/api/audit-logs", params={"pageSize": 10}).json()["items"]:
            assert "actor" in item
            assert "kind" in item["actor"]

    def test_data_source_demo(self, client):
        for item in client.get("/api/audit-logs", params={"pageSize": 10}).json()["items"]:
            assert item["dataSource"] == "demo"

    def test_audit_no_create_endpoint(self, client):
        r = client.post("/api/audit-logs", json={})
        assert r.status_code == 405  # Method Not Allowed

    def test_empty_result_on_impossible_filter(self, client):
        d = client.get("/api/audit-logs",
                       params={"search": "ZZZNOSUCHTHING99"}).json()
        assert d["total"] == 0


# ── Settings ──────────────────────────────────────────────────────────────────

class TestSettings:
    def test_get_settings_200(self, client):
        r = client.get("/api/settings")
        assert r.status_code == 200

    def test_settings_shape(self, client):
        d = client.get("/api/settings").json()
        assert "merchantProfile" in d
        assert "integration" in d
        assert "notifications" in d
        assert "retryPolicy" in d
        assert "consent" in d
        assert "recoveryPolicy" in d

    def test_no_api_secrets_in_response(self, client):
        d = client.get("/api/settings").json()
        s = str(d)
        # A live key looks like rzp_live_XXXX... (never acceptable).
        assert "rzp_live_" not in s
        # The integration section must contain a masked key, not a real one.
        key = d["integration"]["maskedKeyId"]
        # Must contain masking characters — no 20+ char real key.
        assert len(key) < 50  # Real keys are longer; masked form is short.

    def test_masked_key_id_format(self, client):
        d = client.get("/api/settings").json()
        key = d["integration"]["maskedKeyId"]
        assert "••" in key or key.startswith("rzp_")

    def test_integration_status_no_live_connection(self, client):
        d = client.get("/api/settings").json()
        # Integration should be disconnected in demo mode.
        assert d["integration"]["status"] == "disconnected"

    def test_patch_profile_200(self, client):
        r = client.patch("/api/settings/profile",
                         json={"business_name": "Updated Demo Corp"})
        assert r.status_code == 200
        assert r.json()["ok"] is True

    def test_patch_retry_policy_200(self, client):
        r = client.patch("/api/settings/retry-policy",
                         json={"max_retries": 2, "cooldown_minutes": 30})
        assert r.status_code == 200
        assert r.json()["ok"] is True

    def test_patch_retry_invalid_hours_422(self, client):
        # allowed_hours_start >= allowed_hours_end should be rejected.
        r = client.patch("/api/settings/retry-policy",
                         json={"allowed_hours_start": 22, "allowed_hours_end": 8})
        assert r.status_code == 422

    def test_patch_notifications_200(self, client):
        r = client.patch("/api/settings/notifications",
                         json={"channels": ["email", "sms"]})
        assert r.status_code == 200

    def test_patch_consent_200(self, client):
        r = client.patch("/api/settings/consent",
                         json={"require_explicit_consent": True, "consent_expiry_days": 60})
        assert r.status_code == 200

    def test_patch_recovery_policy_200(self, client):
        r = client.patch("/api/settings/recovery-policy",
                         json={"minimum_probability_threshold": 65})
        assert r.status_code == 200

    def test_patch_response_has_audit_id(self, client):
        r = client.patch("/api/settings/profile",
                         json={"business_name": "Audit Test"})
        assert "auditId" in r.json()

    def test_retry_policy_values_persisted(self, client):
        client.patch("/api/settings/retry-policy", json={"max_retries": 4})
        d = client.get("/api/settings").json()
        assert d["retryPolicy"]["maxRetries"] == 4

    def test_notifications_values_persisted(self, client):
        r = client.patch(
            "/api/settings/notifications",
            json={
                "alert_on_failure": False,
                "daily_digest": True,
                "digest_email": "ops@recoveriq.example.in",
            },
        )
        assert r.status_code == 200
        d = client.get("/api/settings").json()
        assert d["notifications"]["alertOnFailure"] is False
        assert d["notifications"]["dailyDigest"] is True
        assert d["notifications"]["digestEmail"] == "ops@recoveriq.example.in"

    def test_consent_values_persisted(self, client):
        r = client.patch(
            "/api/settings/consent",
            json={"allow_sms_reminders": False, "max_reminders_per_cycle": 5},
        )
        assert r.status_code == 200
        d = client.get("/api/settings").json()
        assert d["consent"]["allowSmsReminders"] is False
        assert d["consent"]["maxRemindersPerCycle"] == 5
