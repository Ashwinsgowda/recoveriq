"""
Tests for Razorpay UPI QR Code payment integration:
1.  QR generation success (mocked Razorpay response)
2.  Invalid amount (zero, negative, float, exceeds balance)
3.  Missing Razorpay credentials
4.  Razorpay API failure (HTTP error, feature unavailable, timeout)
5.  Successful QR payment webhook -> updates QR, Transaction, RecoveryCase, Dashboard, AuditLog
6.  Failed payment webhook -> retains Transaction as unpaid
7.  Invalid webhook signature -> 401
8.  Duplicate webhook -> idempotent 200, no duplicate capture
9.  Incorrect payment amount in webhook -> 422, stays unpaid
10. Unknown QR code (GET + webhook) -> 404
11. Expired QR code (authoritative Razorpay check + closed webhook) -> EXPIRED
12. Merchant isolation & unauthorized merchant header
"""
from __future__ import annotations

import hashlib
import hmac
import json
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

from app.config import get_settings
from app.database import get_db
from app.main import create_app
from app.models import Base
from app.models.audit import AuditLog
from app.models.customer import Customer
from app.models.merchant import Merchant
from app.models.payment_qr import PaymentQrCode
from app.models.recovery import CaseTimelineEvent, RecoveryCase
from app.models.transaction import Transaction
from app.services.razorpay_client import httpx as rzp_httpx


def _sign_payload(raw_body: bytes, secret: str) -> str:
    return hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()


class _FakeHttpResponse:
    def __init__(self, status_code: int, payload: dict):
        self.status_code = status_code
        self._payload = payload

    def json(self) -> dict:
        return self._payload


class _FakeHttpxClient:
    """Mock httpx2.Client context manager returning queued or handler responses."""

    def __init__(self, handler):
        self._handler = handler

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return False

    def request(self, method: str, url: str, **kwargs):
        return self._handler(method, url, kwargs)


@pytest.fixture
def qr_env(monkeypatch):
    """Isolated in-memory SQLite DB + TestClient + configured test Razorpay env."""
    monkeypatch.setenv("RAZORPAY_KEY_ID", "rzp_test_1234567890")
    monkeypatch.setenv("RAZORPAY_KEY_SECRET", "test_secret_xyz")
    monkeypatch.setenv("RAZORPAY_WEBHOOK_SECRET", "whsec_test_secret_123")
    get_settings.cache_clear()

    eng = create_engine(
        "sqlite:///:memory:",
        echo=False,
        connect_args={"check_same_thread": False},
    )

    @event.listens_for(eng, "connect")
    def fk(c, _):
        cur = c.cursor()
        cur.execute("PRAGMA foreign_keys=ON")
        cur.close()

    conn = eng.connect()
    Base.metadata.create_all(conn)
    Session_ = sessionmaker(bind=conn)

    db = Session_()
    merchant_a = Merchant(
        id="merc-a-001",
        merchant_code="MID-DEMO-001",
        business_name="RecoverIQ Merchant A",
        contact_email="a@example.com",
        timezone="Asia/Kolkata",
        currency="INR",
        is_active=True,
    )
    merchant_b = Merchant(
        id="merc-b-002",
        merchant_code="MID-OTHER-002",
        business_name="Other Merchant B",
        contact_email="b@example.com",
        timezone="Asia/Kolkata",
        currency="INR",
        is_active=True,
    )
    db.add_all([merchant_a, merchant_b])
    db.flush()

    cust_a = Customer(
        id="cust-a-001",
        merchant_id=merchant_a.id,
        external_id="EXT-CUST-A1",
        name="Aarav Mehta",
        email="aarav@example.com",
    )
    cust_b = Customer(
        id="cust-b-001",
        merchant_id=merchant_b.id,
        external_id="EXT-CUST-B1",
        name="Neha Kapoor",
        email="neha@example.com",
    )
    db.add_all([cust_a, cust_b])
    db.flush()

    now = datetime.now(timezone.utc)
    tx_failed = Transaction(
        id="tx-failed-001",
        merchant_id=merchant_a.id,
        customer_id=cust_a.id,
        external_id="pay_orig_fail_001",
        amount_paise=150_000,  # ₹1,500.00
        payment_method="upi",
        status="failed",
        failure_reason="insufficient_funds",
        recovery_eligible=True,
        created_at=now - timedelta(hours=2),
        updated_at=now - timedelta(hours=2),
    )
    tx_paid = Transaction(
        id="tx-paid-002",
        merchant_id=merchant_a.id,
        customer_id=cust_a.id,
        external_id="pay_orig_paid_002",
        amount_paise=50_000,
        payment_method="card",
        status="captured",
        recovery_eligible=False,
        created_at=now - timedelta(hours=3),
        updated_at=now - timedelta(hours=3),
    )
    tx_other_merchant = Transaction(
        id="tx-other-b-001",
        merchant_id=merchant_b.id,
        customer_id=cust_b.id,
        external_id="pay_orig_b_001",
        amount_paise=80_000,
        payment_method="upi",
        status="failed",
        failure_reason="network_error",
        recovery_eligible=True,
        created_at=now - timedelta(hours=1),
        updated_at=now - timedelta(hours=1),
    )
    db.add_all([tx_failed, tx_paid, tx_other_merchant])
    db.flush()

    case_a = RecoveryCase(
        id="rc-a-001",
        merchant_id=merchant_a.id,
        transaction_id=tx_failed.id,
        customer_id=cust_a.id,
        amount_paise=tx_failed.amount_paise,
        expected_recovery_paise=120_000,
        failure_category="insufficient_funds",
        failure_category_label="Insufficient funds",
        ml_probability=80,
        priority="high",
        risk_category="medium",
        status="open",
        can_approve=True,
        can_execute=False,
        can_stop=True,
        created_at=now - timedelta(hours=1),
        updated_at=now - timedelta(hours=1),
    )
    db.add(case_a)
    db.commit()
    db.close()

    app = create_app()

    def override_db():
        s = Session_()
        try:
            yield s
        finally:
            s.close()

    from app.services.auth_service import DEFAULT_USERS, issue_access_token
    from app.services.rate_limiter import rate_limiter

    app.dependency_overrides[get_db] = override_db
    rate_limiter.reset()
    token = issue_access_token(DEFAULT_USERS["admin@recoveriq.com"])
    with TestClient(app, headers={"Authorization": f"Bearer {token}"}) as client:
        yield client, Session_

    conn.close()
    get_settings.cache_clear()


def _create_qr_via_api(client: TestClient, tx_id: str = "tx-failed-001", amount: int = 150_000, qr_id: str = "qr_TestMock001"):
    future_epoch = int((datetime.now(timezone.utc) + timedelta(minutes=30)).timestamp())

    def handler(method: str, url: str, kwargs: dict):
        assert method == "POST"
        assert url.endswith("/payments/qr_codes")
        assert kwargs["auth"] == ("rzp_test_1234567890", "test_secret_xyz")
        body = kwargs["json"]
        assert body["type"] == "upi_qr"
        assert body["usage"] == "single_use"
        assert body["fixed_amount"] is True
        assert body["payment_amount"] == amount
        assert body["notes"]["transaction_id"] == tx_id
        return _FakeHttpResponse(
            200,
            {
                "id": qr_id,
                "entity": "qr_code",
                "type": "upi_qr",
                "usage": "single_use",
                "fixed_amount": True,
                "payment_amount": amount,
                "status": "active",
                "image_url": f"https://rzp.io/i/{qr_id}",
                "short_url": f"https://rzp.io/i/{qr_id}",
                "close_by": future_epoch,
            },
        )

    with patch.object(rzp_httpx, "Client", side_effect=lambda **_kw: _FakeHttpxClient(handler)):
        return client.post(
            "/api/v1/payments/qr/generate",
            json={"transaction_id": tx_id, "amount": amount},
        )


def test_1_qr_generation_success(qr_env):
    client, Session_ = qr_env
    res = _create_qr_via_api(client)
    assert res.status_code == 200
    body = res.json()
    assert body["qr_code_id"] == "qr_TestMock001"
    assert body["qr_image_url"] == "https://rzp.io/i/qr_TestMock001"
    assert body["short_url"] == "https://rzp.io/i/qr_TestMock001"
    assert body["amount"] == 150_000
    assert body["currency"] == "INR"
    assert body["status"] == "QR_GENERATED"
    assert body["expires_at"] is not None

    # Idempotent reuse on duplicate request for same transaction + amount (no 2nd Razorpay call).
    with patch.object(rzp_httpx, "Client", side_effect=AssertionError("Should reuse active QR")):
        res2 = client.post(
            "/api/v1/payments/qr/generate",
            json={"transaction_id": "tx-failed-001", "amount": 150_000},
        )
    assert res2.status_code == 200
    assert res2.json()["qr_code_id"] == "qr_TestMock001"

    db = Session_()
    assert db.query(PaymentQrCode).count() == 1
    assert db.query(AuditLog).filter_by(transaction_id="tx-failed-001").count() == 1
    db.close()


def test_2_invalid_amount_rejected(qr_env):
    client, _ = qr_env
    for bad_amount in [0, -500, 1500.5, 999_999]:
        r = client.post(
            "/api/v1/payments/qr/generate",
            json={"transaction_id": "tx-failed-001", "amount": bad_amount},
        )
        assert r.status_code == 422

    # Already captured transaction cannot generate QR.
    r_paid = client.post(
        "/api/v1/payments/qr/generate",
        json={"transaction_id": "tx-paid-002", "amount": 50_000},
    )
    assert r_paid.status_code == 422
    assert r_paid.json()["detail"]["error"]["code"] == "ALREADY_PAID"


def test_3_missing_razorpay_credentials(qr_env, monkeypatch):
    client, _ = qr_env
    monkeypatch.setenv("RAZORPAY_KEY_ID", "")
    monkeypatch.setenv("RAZORPAY_KEY_SECRET", "")
    get_settings.cache_clear()

    r = client.post(
        "/api/v1/payments/qr/generate",
        json={"transaction_id": "tx-failed-001", "amount": 150_000},
    )
    assert r.status_code == 503
    assert r.json()["detail"]["error"]["code"] == "RAZORPAY_NOT_CONFIGURED"


def test_4_razorpay_api_failure_and_timeout(qr_env):
    client, _ = qr_env

    # Feature unavailable error (403 / QR API disabled)
    def unavailable_handler(_method, _url, _kwargs):
        return _FakeHttpResponse(
            403,
            {"error": {"code": "BAD_REQUEST_ERROR", "description": "QR Codes feature is not enabled"}},
        )

    with patch.object(rzp_httpx, "Client", side_effect=lambda **_kw: _FakeHttpxClient(unavailable_handler)):
        r = client.post(
            "/api/v1/payments/qr/generate",
            json={"transaction_id": "tx-failed-001", "amount": 150_000},
        )
    assert r.status_code == 503
    assert r.json()["detail"]["error"]["code"] == "RAZORPAY_FEATURE_UNAVAILABLE"

    # Timeout error
    def timeout_handler(_method, _url, _kwargs):
        raise rzp_httpx.TimeoutException("timed out")

    with patch.object(rzp_httpx, "Client", side_effect=lambda **_kw: _FakeHttpxClient(timeout_handler)):
        r2 = client.post(
            "/api/v1/payments/qr/generate",
            json={"transaction_id": "tx-failed-001", "amount": 150_000},
        )
    assert r2.status_code == 504
    assert r2.json()["detail"]["error"]["code"] == "RAZORPAY_TIMEOUT"


def test_5_successful_qr_payment_webhook_updates_entire_lifecycle(qr_env):
    client, Session_ = qr_env
    assert _create_qr_via_api(client).status_code == 200

    # Baseline dashboard before payment
    dash_before = client.get("/api/dashboard").json()
    assert dash_before["kpis"]["verifiedRecoveredRevenuePaise"] == 0

    payload = {
        "entity": "event",
        "event": "qr_code.credited",
        "payload": {
            "payment": {
                "entity": {
                    "id": "pay_RzpQrSuccess001",
                    "entity": "payment",
                    "amount": 150_000,
                    "currency": "INR",
                    "status": "captured",
                    "captured": True,
                    "method": "upi",
                }
            },
            "qr_code": {
                "entity": {
                    "id": "qr_TestMock001",
                    "entity": "qr_code",
                    "status": "closed",
                    "payments_count_received": 1,
                    "payments_amount_received": 150_000,
                }
            },
        },
    }
    raw = json.dumps(payload).encode("utf-8")
    sig = _sign_payload(raw, "whsec_test_secret_123")

    wh_res = client.post(
        "/api/v1/webhooks/razorpay",
        content=raw,
        headers={"X-Razorpay-Signature": sig, "Content-Type": "application/json"},
    )
    assert wh_res.status_code == 200
    assert wh_res.json()["status"] == "processed"

    # Check QR status, Transaction, RecoveryCase, Timeline, AuditLog, and Dashboard KPI!
    qr_status = client.get("/api/v1/payments/qr/qr_TestMock001").json()
    assert qr_status["status"] == "PAID"
    assert qr_status["razorpay_payment_id"] == "pay_RzpQrSuccess001"
    assert qr_status["transaction_status"] == "captured"
    assert qr_status["recovery_case_status"] == "recovered"

    tx_detail = client.get("/api/transactions/tx-failed-001").json()
    assert tx_detail["status"] == "captured"
    assert any(ev["type"] == "recovered" for ev in tx_detail["events"])

    rc_detail = client.get("/api/recovery-cases/rc-a-001").json()
    assert rc_detail["status"] == "recovered"
    assert rc_detail["canApprove"] is False
    assert rc_detail["canExecute"] is False
    assert any(ev["kind"] == "verified_capture" and ev["amountPaise"] == 150_000 for ev in rc_detail["timeline"])

    dash_after = client.get("/api/dashboard").json()
    assert dash_after["kpis"]["verifiedRecoveredRevenuePaise"] == 150_000

    db = Session_()
    assert db.query(AuditLog).filter_by(event_type="webhook_processing", result="success").count() == 1
    db.close()


def test_6_failed_payment_webhook_retains_unpaid(qr_env):
    client, _ = qr_env
    assert _create_qr_via_api(client).status_code == 200

    payload = {
        "entity": "event",
        "event": "payment.failed",
        "payload": {
            "payment": {
                "entity": {
                    "id": "pay_RzpQrFail001",
                    "entity": "payment",
                    "amount": 150_000,
                    "currency": "INR",
                    "status": "failed",
                    "error_description": "Payment declined by UPI bank",
                }
            },
            "qr_code": {"entity": {"id": "qr_TestMock001"}},
        },
    }
    raw = json.dumps(payload).encode("utf-8")
    sig = _sign_payload(raw, "whsec_test_secret_123")

    wh_res = client.post(
        "/api/v1/webhooks/razorpay",
        content=raw,
        headers={"X-Razorpay-Signature": sig, "Content-Type": "application/json"},
    )
    assert wh_res.status_code == 200
    assert wh_res.json()["status"] == "processed"

    qr_status = client.get("/api/v1/payments/qr/qr_TestMock001").json()
    assert qr_status["status"] == "FAILED"
    assert qr_status["transaction_status"] == "failed"
    assert "declined" in qr_status["failure_reason"].lower()

    rc_detail = client.get("/api/recovery-cases/rc-a-001").json()
    assert rc_detail["status"] == "open"


def test_7_invalid_webhook_signature_rejected(qr_env):
    client, Session_ = qr_env
    assert _create_qr_via_api(client).status_code == 200

    raw = json.dumps({"event": "qr_code.credited", "payload": {}}).encode("utf-8")
    wh_res = client.post(
        "/api/v1/webhooks/razorpay",
        content=raw,
        headers={"X-Razorpay-Signature": "deadbeef_invalid_sig", "Content-Type": "application/json"},
    )
    assert wh_res.status_code == 401
    assert wh_res.json()["detail"]["error"]["code"] == "INVALID_SIGNATURE"

    db = Session_()
    assert db.query(AuditLog).filter_by(event_type="webhook_processing", result="failure").count() == 1
    db.close()


def test_8_duplicate_webhook_is_idempotent(qr_env):
    client, Session_ = qr_env
    assert _create_qr_via_api(client).status_code == 200

    payload = {
        "entity": "event",
        "event": "qr_code.credited",
        "payload": {
            "payment": {
                "entity": {
                    "id": "pay_Dup001",
                    "amount": 150_000,
                    "currency": "INR",
                    "status": "captured",
                    "captured": True,
                }
            },
            "qr_code": {"entity": {"id": "qr_TestMock001"}},
        },
    }
    raw = json.dumps(payload).encode("utf-8")
    sig = _sign_payload(raw, "whsec_test_secret_123")

    r1 = client.post(
        "/api/v1/webhooks/razorpay",
        content=raw,
        headers={"X-Razorpay-Signature": sig, "Content-Type": "application/json"},
    )
    assert r1.status_code == 200
    assert r1.json()["status"] == "processed"

    # Replay exact same webhook
    r2 = client.post(
        "/api/v1/webhooks/razorpay",
        content=raw,
        headers={"X-Razorpay-Signature": sig, "Content-Type": "application/json"},
    )
    assert r2.status_code == 200
    assert r2.json()["status"] == "duplicate"

    # Also test payment.captured arriving after qr_code.credited for same payment_id
    payload2 = {**payload, "event": "payment.captured"}
    raw2 = json.dumps(payload2).encode("utf-8")
    sig2 = _sign_payload(raw2, "whsec_test_secret_123")
    r3 = client.post(
        "/api/v1/webhooks/razorpay",
        content=raw2,
        headers={"X-Razorpay-Signature": sig2, "Content-Type": "application/json"},
    )
    assert r3.status_code == 200
    assert r3.json()["status"] == "duplicate"

    db = Session_()
    assert db.query(CaseTimelineEvent).filter_by(case_id="rc-a-001", kind="verified_capture").count() == 1
    db.close()


def test_9_incorrect_payment_amount_in_webhook_rejected(qr_env):
    client, _ = qr_env
    assert _create_qr_via_api(client).status_code == 200

    payload = {
        "entity": "event",
        "event": "qr_code.credited",
        "payload": {
            "payment": {
                "entity": {
                    "id": "pay_WrongAmt001",
                    "amount": 100,  # Wrong amount! QR is for 150_000 paise
                    "currency": "INR",
                    "status": "captured",
                    "captured": True,
                }
            },
            "qr_code": {"entity": {"id": "qr_TestMock001"}},
        },
    }
    raw = json.dumps(payload).encode("utf-8")
    sig = _sign_payload(raw, "whsec_test_secret_123")

    r = client.post(
        "/api/v1/webhooks/razorpay",
        content=raw,
        headers={"X-Razorpay-Signature": sig, "Content-Type": "application/json"},
    )
    assert r.status_code == 422
    assert r.json()["detail"]["error"]["code"] == "AMOUNT_MISMATCH"

    # Transaction must still be unpaid.
    tx = client.get("/api/transactions/tx-failed-001").json()
    assert tx["status"] == "failed"


def test_10_unknown_qr_code_returns_404(qr_env):
    client, _ = qr_env
    r_get = client.get("/api/v1/payments/qr/qr_DoesNotExist")
    assert r_get.status_code == 404
    assert r_get.json()["detail"]["error"]["code"] == "UNKNOWN_QR_CODE"

    payload = {
        "event": "qr_code.credited",
        "payload": {
            "payment": {"entity": {"id": "pay_UnknownQr", "amount": 1000, "currency": "INR", "status": "captured"}},
            "qr_code": {"entity": {"id": "qr_DoesNotExist"}},
        },
    }
    raw = json.dumps(payload).encode("utf-8")
    sig = _sign_payload(raw, "whsec_test_secret_123")
    r_wh = client.post(
        "/api/v1/webhooks/razorpay",
        content=raw,
        headers={"X-Razorpay-Signature": sig, "Content-Type": "application/json"},
    )
    assert r_wh.status_code == 404
    assert r_wh.json()["detail"]["error"]["code"] == "UNKNOWN_QR_CODE"


def test_11_expired_qr_reconciled_after_authoritative_check(qr_env):
    client, _ = qr_env
    assert _create_qr_via_api(client).status_code == 200

    # Authoritative Razorpay check returns closed with 0 payments -> EXPIRED.
    def closed_handler(method: str, url: str, _kwargs: dict):
        assert method == "GET"
        assert url.endswith("/payments/qr_codes/qr_TestMock001")
        return _FakeHttpResponse(
            200,
            {
                "id": "qr_TestMock001",
                "status": "closed",
                "payments_count_received": 0,
                "payments_amount_received": 0,
            },
        )

    with patch.object(rzp_httpx, "Client", side_effect=lambda **_kw: _FakeHttpxClient(closed_handler)):
        r = client.get("/api/v1/payments/qr/qr_TestMock001")
    assert r.status_code == 200
    assert r.json()["status"] == "EXPIRED"
    assert r.json()["transaction_status"] == "failed"


def test_11b_missed_webhook_reconciled_as_paid_on_status_check(qr_env):
    """Never assume absence of webhook means unpaid: authoritative check marks PAID."""
    client, _ = qr_env
    assert _create_qr_via_api(client).status_code == 200

    def paid_handler(method: str, url: str, _kwargs: dict):
        assert method == "GET"
        if url.endswith("/payments/qr_codes/qr_TestMock001"):
            return _FakeHttpResponse(
                200,
                {
                    "id": "qr_TestMock001",
                    "status": "closed",
                    "payments_count_received": 1,
                    "payments_amount_received": 150_000,
                },
            )
        if url.endswith("/payments/qr_codes/qr_TestMock001/payments"):
            return _FakeHttpResponse(
                200,
                {
                    "items": [
                        {
                            "id": "pay_Reconciled001",
                            "amount": 150_000,
                            "currency": "INR",
                            "status": "captured",
                            "method": "upi",
                        }
                    ]
                },
            )
        raise AssertionError(f"Unexpected URL: {url}")

    with patch.object(rzp_httpx, "Client", side_effect=lambda **_kw: _FakeHttpxClient(paid_handler)):
        r = client.get("/api/v1/payments/qr/qr_TestMock001")
    assert r.status_code == 200
    assert r.json()["status"] == "PAID"
    assert r.json()["razorpay_payment_id"] == "pay_Reconciled001"
    assert r.json()["transaction_status"] == "captured"
    assert r.json()["recovery_case_status"] == "recovered"


def test_12_merchant_isolation_and_authorization(qr_env):
    client, _ = qr_env

    # Merchant A generates a QR for Merchant A's transaction.
    assert _create_qr_via_api(client).status_code == 200

    # Merchant A cannot generate a QR for Merchant B's transaction.
    r_cross_gen = client.post(
        "/api/v1/payments/qr/generate",
        json={"transaction_id": "tx-other-b-001", "amount": 80_000},
        headers={"X-Merchant-Code": "MID-DEMO-001"},
    )
    assert r_cross_gen.status_code == 404

    # Merchant B cannot view Merchant A's QR code.
    r_cross_get = client.get(
        "/api/v1/payments/qr/qr_TestMock001",
        headers={"X-Merchant-Code": "MID-OTHER-002"},
    )
    assert r_cross_get.status_code == 404

    # Unknown/unauthorized merchant header is rejected with 401.
    r_unauth = client.get(
        "/api/v1/payments/qr/qr_TestMock001",
        headers={"X-Merchant-Code": "MID-HACKER-999"},
    )
    assert r_unauth.status_code == 401
