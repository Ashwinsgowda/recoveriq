"""
Tests for RecoverIQ's causal feature engineering, zero-leakage guardrails,
cost-sensitive multi-model ML estimators, exact SHAP attributions, and ML endpoints.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

import numpy as np
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

from app.database import get_db
from app.main import create_app
from app.models import Base
from app.models.recovery import RecoveryCase
from seed.generators.customers import seed_customers
from seed.generators.merchant import get_or_create_merchant
from seed.generators.recovery import seed_recovery
from seed.generators.transactions import seed_transactions
from seed.prng import GLOBAL_SEED, PRNG
from ml.features import (
    CAUSAL_FEATURE_NAMES,
    assert_no_future_leakage,
    compute_intervention_cost_paise,
    expected_net_recovery_paise,
    extract_causal_features_from_history,
)
from ml.models_core import (
    GradientBoostedModel,
    LogisticRegressionModel,
    RandomForestModel,
    optimize_cost_threshold,
)
from ml.train import build_causal_fintech_benchmark


class TestCausalZeroLeakage:
    def test_assert_no_future_leakage_raises_on_future_record(self):
        cutoff = datetime(2026, 8, 10, 12, 0, tzinfo=timezone.utc)
        future_rec = {"created_at": cutoff + timedelta(minutes=1)}
        with pytest.raises(ValueError, match="Data leakage detected"):
            assert_no_future_leakage(cutoff, [future_rec])

    def test_same_timestamp_excluded_and_future_transactions_do_not_alter_features(self):
        cutoff = datetime(2026, 8, 10, 12, 0, tzinfo=timezone.utc)
        past_only = [
            {
                "customer_id": "CUST-1",
                "payment_method": "upi",
                "status": "captured",
                "created_at": cutoff - timedelta(days=3),
            },
            {
                "customer_id": "CUST-1",
                "payment_method": "upi",
                "status": "failed",
                "created_at": cutoff - timedelta(hours=4),
            },
        ]
        with_future_noise = past_only + [
            {
                "customer_id": "CUST-1",
                "payment_method": "upi",
                "status": "captured",
                "created_at": cutoff,  # exact cutoff must NOT leak
            },
            {
                "customer_id": "CUST-1",
                "payment_method": "upi",
                "status": "captured",
                "created_at": cutoff + timedelta(days=2),
            },
        ]

        f_past = extract_causal_features_from_history(
            payment_method="upi",
            failure_reason="network_error",
            amount_paise=250_000,
            priority="high",
            risk_category="low",
            retry_count=0,
            created_at=cutoff,
            customer_id="CUST-1",
            historical_transactions=past_only,
        )
        f_with_future = extract_causal_features_from_history(
            payment_method="upi",
            failure_reason="network_error",
            amount_paise=250_000,
            priority="high",
            risk_category="low",
            retry_count=0,
            created_at=cutoff,
            customer_id="CUST-1",
            historical_transactions=with_future_noise,
        )
        assert f_past == f_with_future
        assert len(f_past) == len(CAUSAL_FEATURE_NAMES)


class TestModelsAndShapAdditivity:
    @pytest.mark.parametrize(
        "model_cls",
        [LogisticRegressionModel, RandomForestModel, GradientBoostedModel],
    )
    def test_fit_predict_and_exact_shap_additivity(self, model_cls):
        bench = build_causal_fintech_benchmark(n_cases=160, seed=99)
        X, y = bench["X"], bench["y"]
        X_tr, y_tr = X[:120], y[:120]
        X_te = X[120:]

        model = model_cls()
        model.fit(X_tr, y_tr)
        probs = model.predict_proba(X_te)
        assert probs.shape == (len(X_te),)
        assert np.all((probs >= 0.0) & (probs <= 1.0))

        # Verify exact additive SHAP property: base + sum(phi) == prediction
        for row, pred in zip(X_te[:10], probs[:10]):
            base, phi = model.explain_row(row)
            assert phi.shape == (X.shape[1],)
            assert abs((base + float(phi.sum())) - float(pred)) < 2e-2


class TestCostOptimization:
    def test_intervention_cost_and_net_expected_value(self):
        upi_cost = compute_intervention_cost_paise("upi", 100_000, retry_count=0)
        card_retry_cost = compute_intervention_cost_paise("card", 100_000, retry_count=3)
        assert card_retry_cost > upi_cost

        pos_ev = expected_net_recovery_paise(0.80, 500_000, upi_cost)
        neg_ev = expected_net_recovery_paise(0.01, 50_000, card_retry_cost)
        assert pos_ev > 0
        assert neg_ev < 0

    def test_threshold_optimizer_returns_valid_cutoff_and_sweep(self):
        rng = np.random.default_rng(7)
        y = np.array([1, 1, 0, 0, 1, 0, 1, 0, 1, 0], dtype=int)
        probs = np.array([0.85, 0.72, 0.18, 0.30, 0.65, 0.42, 0.90, 0.15, 0.58, 0.25])
        amts = rng.integers(100_000, 1_000_000, size=10).astype(float)
        costs = np.full(10, 1_200.0)
        best_th, sweep = optimize_cost_threshold(y, probs, amts, costs)
        assert 0.25 <= best_th <= 0.85
        assert len(sweep) == 13


@pytest.fixture(scope="module")
def ml_test_env():
    eng = create_engine(
        "sqlite:///:memory:",
        echo=False,
        connect_args={"check_same_thread": False},
    )

    @event.listens_for(eng, "connect")
    def fk(dbapi_conn, _rec):
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA foreign_keys=ON")
        cur.close()

    conn = eng.connect()
    Base.metadata.create_all(conn)
    Session_ = sessionmaker(bind=conn)
    db = Session_()
    rng = PRNG(GLOBAL_SEED)
    merchant = get_or_create_merchant(db)
    db.commit()
    customers = seed_customers(db, merchant.id)
    db.commit()
    txs = seed_transactions(db, rng, merchant.id, customers)
    db.commit()
    seed_recovery(db, rng, merchant.id, txs)
    db.commit()

    app = create_app()

    def override_db():
        s = Session_()
        try:
            yield s
        finally:
            s.close()

    from app.services.auth_service import DEFAULT_USERS, issue_access_token

    app.dependency_overrides[get_db] = override_db
    token = issue_access_token(DEFAULT_USERS["admin@recoveriq.com"])
    with TestClient(app, headers={"Authorization": f"Bearer {token}"}) as client:
        yield client, db

    db.close()
    conn.close()


class TestMlEndpoints:
    def test_predict_and_validation_422(self, ml_test_env):
        client, _ = ml_test_env
        ok = client.post(
            "/api/ml/predict",
            json={
                "payment_method": "upi",
                "failure_reason": "network_error",
                "amount_paise": 250_000,
                "priority": "high",
                "risk_category": "low",
                "retry_count": 0,
            },
        )
        assert ok.status_code == 200
        body = ok.json()
        assert 0 <= body["ml_probability"] <= 100
        assert "expected_net_recovery_paise" in body
        assert "intervention_cost_paise" in body
        assert len(body["shap_contributions"]) > 0

        bad = client.post(
            "/api/ml/predict",
            json={
                "payment_method": "upi",
                "failure_reason": "network_error",
                "amount_paise": -100,
            },
        )
        assert bad.status_code == 422

    def test_explain_case_and_404(self, ml_test_env):
        client, db_session = ml_test_env
        rc = db_session.query(RecoveryCase).first()
        assert rc is not None
        res = client.get(f"/api/ml/explain/{rc.id}")
        assert res.status_code == 200
        data = res.json()
        assert data["case_id"] == rc.id
        assert data["leakage_checked"] is True
        assert "Policy Engine" in data["policy_separation_note"]
        assert len(data["shap_contributions"]) > 0

        missing = client.get("/api/ml/explain/RC-DOES-NOT-EXIST")
        assert missing.status_code == 404

    def test_experiments_report_endpoint(self, ml_test_env):
        client, _ = ml_test_env
        res = client.get("/api/ml/experiments")
        assert res.status_code == 200
        report = res.json()
        assert report["leakage_audit"]["passed"] is True
        assert report["is_simulated_benchmark"] is True
        assert report["curve_split"] == "oot_test"
        assert len(report["models"]) == 3
        assert len(report["honest_limitations"]) >= 3
        assert "synthetic_db_failure_audit" in report

        # Verify winning model's OOT net_recovered_paise matches cost curve at optimal_threshold
        winner_id = report["selected_model"]["model_id"]
        opt_th = report["selected_model"]["optimal_threshold"]
        winner = next(m for m in report["models"] if m["model_id"] == winner_id)
        curve_pt = next(p for p in report["threshold_cost_curve"] if abs(p["threshold"] - opt_th) < 1e-6)
        assert winner["oot_metrics_at_optimal"]["net_recovered_paise"] == curve_pt["net_recovered_paise"]

        # Verify no cohort slice trivially contains the entire 240-sample OOT set
        assert all(c["samples"] < report["dataset"]["oot_test_count"] for c in report["cohort_failure_analysis"])
