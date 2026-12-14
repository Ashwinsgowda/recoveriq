"""
Tests for RecoverIQ JWT authentication, RBAC roles (`viewer`, `operator`, `admin`),
and sliding-window rate limiting on recovery / batch / QR endpoints.
"""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

from app.database import get_db
from app.main import create_app
from app.models import Base
from app.services.rate_limiter import rate_limiter
from seed.generators.customers import seed_customers
from seed.generators.merchant import get_or_create_merchant
from seed.generators.recovery import seed_recovery
from seed.generators.transactions import seed_transactions
from seed.prng import GLOBAL_SEED, PRNG


@pytest.fixture(scope="module")
def auth_client():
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
    db.close()

    app = create_app()

    def override_db():
        s = Session_()
        try:
            yield s
        finally:
            s.close()

    app.dependency_overrides[get_db] = override_db
    with TestClient(app) as client:
        yield client

    conn.close()


def _login(client: TestClient, email: str, password: str) -> dict[str, str]:
    res = client.post("/api/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200
    token = res.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


class TestAuthAndRbac:
    def test_unauthenticated_requests_rejected_401(self, auth_client):
        assert auth_client.get("/api/dashboard").status_code == 401
        assert auth_client.post("/api/recovery-cases/batch", json={"maxCases": 2}).status_code == 401
        assert auth_client.get("/api/auth/me").status_code == 401
        assert auth_client.get("/health").status_code == 200

    def test_invalid_login_401_and_valid_me(self, auth_client):
        bad = auth_client.post(
            "/api/auth/login",
            json={"email": "admin@recoveriq.com", "password": "wrong-password"},
        )
        assert bad.status_code == 401

        hdrs = _login(auth_client, "viewer@recoveriq.com", "recoveriq-view")
        me = auth_client.get("/api/auth/me", headers=hdrs)
        assert me.status_code == 200
        assert me.json()["role"] == "viewer"

    def test_viewer_read_only_vs_operator_vs_admin_permissions(self, auth_client):
        rate_limiter.reset()
        viewer_h = _login(auth_client, "viewer@recoveriq.com", "recoveriq-view")
        ops_h = _login(auth_client, "operator@recoveriq.com", "recoveriq-ops")
        admin_h = _login(auth_client, "admin@recoveriq.com", "recoveriq-admin")

        # Viewer can read dashboard & ML experiments, but cannot execute batch or change settings
        assert auth_client.get("/api/dashboard", headers=viewer_h).status_code == 200
        assert auth_client.get("/api/ml/experiments", headers=viewer_h).status_code == 200
        assert auth_client.post(
            "/api/recovery-cases/batch",
            json={"maxCases": 2, "dryRun": True},
            headers=viewer_h,
        ).status_code == 403
        assert auth_client.patch(
            "/api/settings/retry-policy",
            json={"max_retries": 3},
            headers=viewer_h,
        ).status_code == 403

        # Operator can execute batch recovery, but cannot mutate admin settings
        assert auth_client.post(
            "/api/recovery-cases/batch",
            json={"maxCases": 2},
            params={"dryRun": True},
            headers=ops_h,
        ).status_code == 200
        assert auth_client.patch(
            "/api/settings/retry-policy",
            json={"max_retries": 3},
            headers=ops_h,
        ).status_code == 403

        # Admin can mutate settings
        assert auth_client.patch(
            "/api/settings/retry-policy",
            json={"max_retries": 3},
            headers=admin_h,
        ).status_code == 200


class TestRateLimiting:
    def test_batch_recovery_rate_limited_after_burst(self, auth_client):
        rate_limiter.reset()
        ops_h = _login(auth_client, "operator@recoveriq.com", "recoveriq-ops")
        # batch_recovery limit is 4 requests per 60s
        for _ in range(4):
            r = auth_client.post(
                "/api/recovery-cases/batch",
                json={"maxCases": 1},
                params={"dryRun": True},
                headers=ops_h,
            )
            assert r.status_code == 200

        blocked = auth_client.post(
            "/api/recovery-cases/batch",
            json={"maxCases": 1},
            params={"dryRun": True},
            headers=ops_h,
        )
        assert blocked.status_code == 429
        assert blocked.json()["detail"]["error"]["code"] == "RATE_LIMITED"
        assert "Retry-After" in blocked.headers
        rate_limiter.reset()
