"""
Razorpay UPI QR payment lifecycle service.

Handles:
- Validated QR code creation (merchant isolation, amount validation, active-QR reuse)
- Authoritative QR & payment status reconciliation with Razorpay
- Verified webhook processing (HMAC SHA256, idempotency, atomic DB updates)
"""
from __future__ import annotations

import json
import logging
from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models.audit import AuditLog
from app.models.customer import Customer
from app.models.merchant import Merchant
from app.models.payment_qr import PaymentQrCode, RazorpayWebhookEvent
from app.models.recovery import CaseTimelineEvent, RecoveryAction, RecoveryCase
from app.models.transaction import Transaction, TransactionEvent
from app.schemas.payment_qr import (
    GenerateQrRequest,
    QrPaymentResponse,
    QrPaymentStatus,
    WebhookAckResponse,
)
from app.services.razorpay_client import (
    RazorpayApiError,
    RazorpayClient,
    RazorpayConfigError,
    verify_webhook_signature,
)

logger = logging.getLogger(__name__)


def _ensure_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt


def _data_source_for_config() -> str:
    key_id = get_settings().razorpay_key_id.strip()
    if key_id.startswith("rzp_live_"):
        return "razorpay_live"
    return "razorpay_test"


def _to_response(db: Session, qr: PaymentQrCode) -> QrPaymentResponse:
    tx = db.get(Transaction, qr.transaction_id)
    customer = db.get(Customer, tx.customer_id) if tx else None
    case = db.get(RecoveryCase, qr.recovery_case_id) if qr.recovery_case_id else None
    if case is None and tx is not None:
        case = tx.recovery_case

    return QrPaymentResponse(
        qr_code_id=qr.razorpay_qr_id,
        razorpay_qr_id=qr.razorpay_qr_id,
        razorpay_payment_id=qr.razorpay_payment_id,
        transaction_id=qr.transaction_id,
        recovery_case_id=case.id if case else qr.recovery_case_id,
        customer_name=customer.name if customer else "Customer",
        qr_image_url=qr.qr_image_url,
        image_content=qr.image_content,
        short_url=qr.short_url,
        amount=qr.amount_paise,
        currency=qr.currency,
        status=QrPaymentStatus(qr.status),
        transaction_status=tx.status if tx else "unknown",
        recovery_case_status=case.status if case else None,
        webhook_status=qr.webhook_status,
        failure_reason=qr.failure_reason,
        created_at=_ensure_utc(qr.created_at) or datetime.now(timezone.utc),
        expires_at=_ensure_utc(qr.expires_at),
        paid_at=_ensure_utc(qr.paid_at),
    )


def _mark_qr_paid(
    db: Session,
    qr: PaymentQrCode,
    *,
    payment_id: str,
    event_name: str,
    actor_kind: str,
    actor_id: str,
    actor_name: str,
    method: str = "upi",
) -> None:
    """
    Atomically mark a QR code PAID and update Transaction, RecoveryCase,
    CaseTimelineEvent, RecoveryAction, and AuditLog. Caller commits.
    """
    now = datetime.now(timezone.utc)
    data_source = _data_source_for_config()

    qr.status = QrPaymentStatus.PAID.value
    qr.razorpay_payment_id = payment_id
    qr.paid_at = now
    qr.webhook_status = "processed"
    qr.last_webhook_event = event_name
    qr.failure_reason = None
    qr.gateway_metadata = {
        **(qr.gateway_metadata or {}),
        "payment_method": method,
        "verified": True,
    }
    qr.updated_at = now

    tx = db.get(Transaction, qr.transaction_id)
    if tx is not None:
        tx.status = "captured"
        tx.updated_at = now
        db.add(
            TransactionEvent(
                transaction_id=tx.id,
                event_type="recovered",
                label="UPI QR payment captured",
                description=(
                    f"Verified Razorpay payment {payment_id} captured for "
                    f"₹{qr.amount_paise / 100:,.2f} via QR {qr.razorpay_qr_id}."
                ),
                actor=actor_id,
                occurred_at=now,
            )
        )

    case = db.get(RecoveryCase, qr.recovery_case_id) if qr.recovery_case_id else None
    if case is None and tx is not None:
        case = tx.recovery_case

    if case is not None:
        case.status = "recovered"
        case.can_approve = False
        case.can_execute = False
        case.can_stop = False
        case.updated_at = now

        db.add(
            CaseTimelineEvent(
                case_id=case.id,
                kind="verified_capture",
                label="Verified UPI QR payment capture",
                detail=(
                    f"Razorpay payment {payment_id} verified via {event_name} "
                    f"for QR {qr.razorpay_qr_id}."
                ),
                actor="razorpay_gateway",
                actor_kind="gateway",
                amount_paise=qr.amount_paise,
                occurred_at=now,
            )
        )

        idem_key = f"rzp_qr_{qr.razorpay_qr_id}_{payment_id}"
        existing_action = (
            db.query(RecoveryAction).filter_by(idempotency_key=idem_key).first()
        )
        if existing_action is None:
            db.add(
                RecoveryAction(
                    case_id=case.id,
                    action_type="execute",
                    actor=actor_id,
                    outcome="success",
                    dry_run=False,
                    idempotency_key=idem_key,
                    metadata_={
                        "razorpay_qr_id": qr.razorpay_qr_id,
                        "razorpay_payment_id": payment_id,
                        "method": method,
                        "data_source": data_source,
                    },
                    created_at=now,
                )
            )

    db.add(
        AuditLog(
            merchant_id=qr.merchant_id,
            actor_kind=actor_kind,
            actor_id=actor_id,
            actor_name=actor_name,
            event_type="webhook_processing" if actor_kind == "webhook" else "payment_state_change",
            case_id=case.id if case else None,
            transaction_id=qr.transaction_id,
            result="success",
            summary=(
                f"Razorpay UPI QR {qr.razorpay_qr_id} paid ({payment_id}) "
                f"for ₹{qr.amount_paise / 100:,.2f}."
            ),
            metadata_={
                "razorpay_qr_id": qr.razorpay_qr_id,
                "razorpay_payment_id": payment_id,
                "amount_paise": qr.amount_paise,
                "currency": qr.currency,
                "event": event_name,
                "data_source": data_source,
            },
            data_source=data_source,
            occurred_at=now,
        )
    )


def _mark_qr_expired(
    db: Session,
    qr: PaymentQrCode,
    *,
    event_name: str,
    actor_kind: str,
    actor_id: str,
) -> None:
    if qr.status in {QrPaymentStatus.PAID.value, QrPaymentStatus.EXPIRED.value}:
        return
    now = datetime.now(timezone.utc)
    qr.status = QrPaymentStatus.EXPIRED.value
    qr.webhook_status = "processed" if actor_kind == "webhook" else qr.webhook_status
    qr.last_webhook_event = event_name
    qr.updated_at = now
    db.add(
        AuditLog(
            merchant_id=qr.merchant_id,
            actor_kind=actor_kind,
            actor_id=actor_id,
            actor_name="Razorpay" if actor_kind in {"webhook", "system"} else actor_id,
            event_type="payment_state_change",
            case_id=qr.recovery_case_id,
            transaction_id=qr.transaction_id,
            result="skipped",
            summary=f"Razorpay UPI QR {qr.razorpay_qr_id} expired without payment.",
            metadata_={
                "razorpay_qr_id": qr.razorpay_qr_id,
                "event": event_name,
            },
            data_source=_data_source_for_config(),
            occurred_at=now,
        )
    )


def generate_qr_code(
    db: Session,
    merchant: Merchant,
    req: GenerateQrRequest,
    *,
    client: RazorpayClient | None = None,
) -> QrPaymentResponse:
    """Validate ownership & amount, call Razorpay QR API, and persist QR record."""
    settings = get_settings()
    rzp = client or RazorpayClient()

    try:
        rzp._ensure_credentials()
    except RazorpayConfigError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={"error": {"code": "RAZORPAY_NOT_CONFIGURED", "message": str(exc)}},
        ) from exc

    # Strict merchant isolation: only transactions owned by this merchant.
    tx = (
        db.query(Transaction)
        .filter(Transaction.id == req.transaction_id, Transaction.merchant_id == merchant.id)
        .first()
    )
    if not tx:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={
                "error": {
                    "code": "NOT_FOUND",
                    "message": f"Transaction {req.transaction_id} not found.",
                }
            },
        )

    if tx.status in {"captured", "refunded", "cancelled"}:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail={
                "error": {
                    "code": "ALREADY_PAID" if tx.status == "captured" else "INVALID_TRANSACTION_STATE",
                    "message": f"Transaction status '{tx.status}' does not allow QR generation.",
                }
            },
        )

    if req.amount <= 0 or req.amount > tx.amount_paise:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail={
                "error": {
                    "code": "INVALID_AMOUNT",
                    "message": (
                        f"Amount must be between 1 and {tx.amount_paise} paise "
                        f"(outstanding balance)."
                    ),
                }
            },
        )

    case_id = req.recovery_case_id
    if case_id:
        case = (
            db.query(RecoveryCase)
            .filter(
                RecoveryCase.id == case_id,
                RecoveryCase.merchant_id == merchant.id,
                RecoveryCase.transaction_id == tx.id,
            )
            .first()
        )
        if not case:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail={
                    "error": {
                        "code": "NOT_FOUND",
                        "message": f"Recovery case {case_id} not found for this transaction.",
                    }
                },
            )
    else:
        case = tx.recovery_case
        case_id = case.id if case else None

    now = datetime.now(timezone.utc)

    # Idempotency: reuse an existing non-expired active QR for the same tx & amount.
    existing_qrs = (
        db.query(PaymentQrCode)
        .filter(
            PaymentQrCode.merchant_id == merchant.id,
            PaymentQrCode.transaction_id == tx.id,
            PaymentQrCode.status.in_(
                [QrPaymentStatus.QR_GENERATED.value, QrPaymentStatus.PENDING.value]
            ),
        )
        .order_by(PaymentQrCode.created_at.desc())
        .all()
    )
    for existing in existing_qrs:
        exp = _ensure_utc(existing.expires_at)
        if existing.amount_paise == req.amount and (exp is None or exp > now):
            return _to_response(db, existing)

    close_by_dt = now + timedelta(seconds=settings.razorpay_qr_ttl_seconds)
    close_by_epoch = int(close_by_dt.timestamp())

    notes = {
        "merchant_id": merchant.id,
        "transaction_id": tx.id,
        "recovery_case_id": case_id or "",
    }

    try:
        rzp_data = rzp.create_upi_qr(
            name=merchant.business_name or "RecoverIQ",
            payment_amount=req.amount,
            close_by=close_by_epoch,
            description="RecoverIQ payment recovery",
            notes=notes,
        )
    except RazorpayApiError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail={"error": {"code": exc.error_code, "message": str(exc)}},
        ) from exc

    razorpay_qr_id = str(rzp_data.get("id") or "")
    if not razorpay_qr_id:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail={
                "error": {
                    "code": "RAZORPAY_INVALID_RESPONSE",
                    "message": "Razorpay did not return a QR code ID.",
                }
            },
        )

    close_by_val = rzp_data.get("close_by") or close_by_epoch
    expires_at = datetime.fromtimestamp(int(close_by_val), tz=timezone.utc)
    qr_image_url = rzp_data.get("image_url")
    image_content = rzp_data.get("image_content")
    short_url = rzp_data.get("short_url") or qr_image_url

    qr = PaymentQrCode(
        merchant_id=merchant.id,
        transaction_id=tx.id,
        recovery_case_id=case_id,
        razorpay_qr_id=razorpay_qr_id,
        amount_paise=req.amount,
        currency="INR",
        status=QrPaymentStatus.QR_GENERATED.value,
        qr_image_url=qr_image_url,
        image_content=image_content,
        short_url=short_url,
        description="RecoverIQ payment recovery",
        close_by=int(close_by_val),
        expires_at=expires_at,
        webhook_status="pending",
        gateway_metadata={
            "type": rzp_data.get("type", "upi_qr"),
            "usage": rzp_data.get("usage", "single_use"),
            "razorpay_status": rzp_data.get("status", "active"),
        },
        created_at=now,
        updated_at=now,
    )
    db.add(qr)
    db.add(
        TransactionEvent(
            transaction_id=tx.id,
            event_type="message",
            label="UPI QR payment generated",
            description=(
                f"Generated Razorpay UPI QR {razorpay_qr_id} for "
                f"₹{req.amount / 100:,.2f}."
            ),
            actor="merchant",
            occurred_at=now,
        )
    )
    db.add(
        AuditLog(
            merchant_id=merchant.id,
            actor_kind="user",
            actor_id="merchant",
            actor_name="Merchant",
            event_type="user_action",
            case_id=case_id,
            transaction_id=tx.id,
            result="success",
            summary=f"Generated Razorpay UPI QR {razorpay_qr_id} for ₹{req.amount / 100:,.2f}.",
            metadata_={
                "razorpay_qr_id": razorpay_qr_id,
                "amount_paise": req.amount,
                "currency": "INR",
                "data_source": _data_source_for_config(),
            },
            data_source=_data_source_for_config(),
            occurred_at=now,
        )
    )
    db.commit()
    db.refresh(qr)
    return _to_response(db, qr)


def get_qr_status(
    db: Session,
    merchant: Merchant,
    qr_code_id: str,
    *,
    client: RazorpayClient | None = None,
) -> QrPaymentResponse:
    """
    Fetch QR payment status scoped to the merchant, reconciling authoritatively
    with Razorpay while still QR_GENERATED/PENDING so missed webhooks never stall.
    """
    qr = (
        db.query(PaymentQrCode)
        .filter(
            PaymentQrCode.merchant_id == merchant.id,
            (PaymentQrCode.razorpay_qr_id == qr_code_id) | (PaymentQrCode.id == qr_code_id),
        )
        .first()
    )
    if not qr:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={
                "error": {
                    "code": "UNKNOWN_QR_CODE",
                    "message": f"QR code {qr_code_id} not found.",
                }
            },
        )

    if qr.status in {QrPaymentStatus.QR_GENERATED.value, QrPaymentStatus.PENDING.value}:
        rzp = client or RazorpayClient()
        try:
            rzp._ensure_credentials()
            auth_qr = rzp.fetch_qr_code(qr.razorpay_qr_id)
            payments_count = int(auth_qr.get("payments_count_received") or 0)
            rzp_status = str(auth_qr.get("status") or "").lower()
            now = datetime.now(timezone.utc)
            exp = _ensure_utc(qr.expires_at)

            if payments_count > 0:
                payments_data = rzp.fetch_qr_payments(qr.razorpay_qr_id)
                items = payments_data.get("items") or []
                captured_payment = next(
                    (
                        p
                        for p in items
                        if isinstance(p, dict) and p.get("status") == "captured"
                    ),
                    None,
                )
                if captured_payment is not None:
                    pay_amount = int(captured_payment.get("amount") or 0)
                    pay_currency = str(captured_payment.get("currency") or "INR")
                    pay_id = str(captured_payment.get("id") or "")
                    if pay_amount == qr.amount_paise and pay_currency == qr.currency and pay_id:
                        _mark_qr_paid(
                            db,
                            qr,
                            payment_id=pay_id,
                            event_name="qr_code.reconciled",
                            actor_kind="system",
                            actor_id="razorpay_reconciler",
                            actor_name="Razorpay Reconciler",
                            method=str(captured_payment.get("method") or "upi"),
                        )
                        db.commit()
                        db.refresh(qr)
                        return _to_response(db, qr)

            # Only mark expired after checking authoritative Razorpay status.
            if rzp_status == "closed" or (exp is not None and now >= exp and payments_count == 0):
                _mark_qr_expired(
                    db,
                    qr,
                    event_name="qr_code.expired_check",
                    actor_kind="system",
                    actor_id="razorpay_reconciler",
                )
                db.commit()
                db.refresh(qr)
            elif rzp_status == "active" and qr.status == QrPaymentStatus.QR_GENERATED.value:
                qr.status = QrPaymentStatus.PENDING.value
                qr.updated_at = now
                db.commit()
                db.refresh(qr)
        except (RazorpayConfigError, RazorpayApiError):
            # Do not fabricate paid or expired status if Razorpay cannot be reached.
            pass

    return _to_response(db, qr)


def handle_razorpay_webhook(
    db: Session,
    *,
    raw_body: bytes,
    signature: str | None,
    event_id_header: str | None = None,
) -> WebhookAckResponse:
    """
    Verify Razorpay webhook HMAC SHA256 signature and process QR/payment events
    atomically and idempotently.
    """
    settings = get_settings()
    secret = settings.razorpay_webhook_secret.strip()
    if not secret:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "error": {
                    "code": "WEBHOOK_SECRET_NOT_CONFIGURED",
                    "message": "RAZORPAY_WEBHOOK_SECRET is not configured.",
                }
            },
        )

    if not verify_webhook_signature(raw_body, signature or "", secret):
        db.add(
            AuditLog(
                merchant_id=None,
                actor_kind="webhook",
                actor_id="razorpay",
                actor_name="Razorpay Webhook",
                event_type="webhook_processing",
                result="failure",
                summary="Rejected Razorpay webhook due to invalid X-Razorpay-Signature.",
                metadata_={"reason": "invalid_signature"},
                data_source=_data_source_for_config(),
                occurred_at=datetime.now(timezone.utc),
            )
        )
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={
                "error": {
                    "code": "INVALID_SIGNATURE",
                    "message": "Invalid Razorpay webhook signature.",
                }
            },
        )

    try:
        body: dict[str, Any] = json.loads(raw_body.decode("utf-8"))
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"error": {"code": "INVALID_PAYLOAD", "message": "Invalid JSON webhook payload."}},
        ) from exc

    event_name = str(body.get("event") or "")
    payload = body.get("payload") or {}
    payment_entity = (payload.get("payment") or {}).get("entity") or {}
    qr_entity = (payload.get("qr_code") or {}).get("entity") or {}

    payment_id = str(payment_entity.get("id") or "") or None
    notes = payment_entity.get("notes") if isinstance(payment_entity.get("notes"), dict) else {}
    qr_id = (
        str(qr_entity.get("id") or "")
        or str(payment_entity.get("qr_code_id") or "")
        or str(notes.get("qr_code_id") or "")
        or None
    )

    dedup_key = (
        event_id_header.strip()
        if event_id_header and event_id_header.strip()
        else f"{event_name}:{qr_id or ''}:{payment_id or ''}"
    )

    existing_event = (
        db.query(RazorpayWebhookEvent).filter_by(dedup_key=dedup_key).first()
    )
    if existing_event is not None:
        return WebhookAckResponse(
            status="duplicate",
            event=event_name,
            message="Webhook delivery already processed (idempotent).",
            qr_code_id=qr_id,
            payment_id=payment_id,
        )

    # Locate matching QR record.
    qr: PaymentQrCode | None = None
    if qr_id:
        qr = db.query(PaymentQrCode).filter_by(razorpay_qr_id=qr_id).first()
        if qr is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail={
                    "error": {
                        "code": "UNKNOWN_QR_CODE",
                        "message": f"Unknown Razorpay QR code: {qr_id}.",
                    }
                },
            )
    elif notes.get("transaction_id"):
        qr = (
            db.query(PaymentQrCode)
            .filter(PaymentQrCode.transaction_id == str(notes["transaction_id"]))
            .order_by(PaymentQrCode.created_at.desc())
            .first()
        )

    if qr is None:
        db.add(
            RazorpayWebhookEvent(
                merchant_id=None,
                dedup_key=dedup_key,
                event_type=event_name,
                razorpay_qr_id=qr_id,
                razorpay_payment_id=payment_id,
                processing_status="ignored",
            )
        )
        db.commit()
        return WebhookAckResponse(
            status="ignored",
            event=event_name,
            message="Event does not reference a RecoverIQ QR payment.",
            qr_code_id=qr_id,
            payment_id=payment_id,
        )

    # Check if this payment or QR was already paid by another event (e.g. payment.captured vs qr_code.credited).
    if event_name in {"qr_code.credited", "payment.captured"}:
        if qr.status == QrPaymentStatus.PAID.value or (
            payment_id and qr.razorpay_payment_id == payment_id
        ):
            db.add(
                RazorpayWebhookEvent(
                    merchant_id=qr.merchant_id,
                    dedup_key=dedup_key,
                    event_type=event_name,
                    razorpay_qr_id=qr.razorpay_qr_id,
                    razorpay_payment_id=payment_id,
                    processing_status="duplicate",
                )
            )
            db.commit()
            return WebhookAckResponse(
                status="duplicate",
                event=event_name,
                message="QR payment already marked PAID (idempotent).",
                qr_code_id=qr.razorpay_qr_id,
                payment_id=payment_id,
            )

        if not payment_id:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail={
                    "error": {
                        "code": "MISSING_PAYMENT_ID",
                        "message": "Webhook payload missing payment ID.",
                    }
                },
            )

        pay_amount = payment_entity.get("amount")
        pay_currency = str(payment_entity.get("currency") or "INR")
        pay_status = str(payment_entity.get("status") or "")

        if pay_amount != qr.amount_paise or pay_currency != qr.currency:
            db.add(
                RazorpayWebhookEvent(
                    merchant_id=qr.merchant_id,
                    dedup_key=dedup_key,
                    event_type=event_name,
                    razorpay_qr_id=qr.razorpay_qr_id,
                    razorpay_payment_id=payment_id,
                    processing_status="rejected",
                )
            )
            db.add(
                AuditLog(
                    merchant_id=qr.merchant_id,
                    actor_kind="webhook",
                    actor_id="razorpay",
                    actor_name="Razorpay Webhook",
                    event_type="webhook_processing",
                    case_id=qr.recovery_case_id,
                    transaction_id=qr.transaction_id,
                    result="failure",
                    summary=(
                        f"Rejected payment {payment_id} for QR {qr.razorpay_qr_id}: "
                        f"expected {qr.amount_paise} {qr.currency}, got {pay_amount} {pay_currency}."
                    ),
                    metadata_={
                        "razorpay_qr_id": qr.razorpay_qr_id,
                        "razorpay_payment_id": payment_id,
                        "expected_amount_paise": qr.amount_paise,
                        "received_amount_paise": pay_amount,
                        "received_currency": pay_currency,
                    },
                    data_source=_data_source_for_config(),
                    occurred_at=datetime.now(timezone.utc),
                )
            )
            db.commit()
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail={
                    "error": {
                        "code": "AMOUNT_MISMATCH",
                        "message": "Webhook payment amount or currency does not match QR amount.",
                    }
                },
            )

        if pay_status != "captured" and not bool(payment_entity.get("captured")):
            db.add(
                RazorpayWebhookEvent(
                    merchant_id=qr.merchant_id,
                    dedup_key=dedup_key,
                    event_type=event_name,
                    razorpay_qr_id=qr.razorpay_qr_id,
                    razorpay_payment_id=payment_id,
                    processing_status="ignored",
                )
            )
            db.commit()
            return WebhookAckResponse(
                status="ignored",
                event=event_name,
                message=f"Payment {payment_id} is not captured (status={pay_status}).",
                qr_code_id=qr.razorpay_qr_id,
                payment_id=payment_id,
            )

        _mark_qr_paid(
            db,
            qr,
            payment_id=payment_id,
            event_name=event_name,
            actor_kind="webhook",
            actor_id="razorpay_webhook",
            actor_name="Razorpay Webhook",
            method=str(payment_entity.get("method") or "upi"),
        )
        db.add(
            RazorpayWebhookEvent(
                merchant_id=qr.merchant_id,
                dedup_key=dedup_key,
                event_type=event_name,
                razorpay_qr_id=qr.razorpay_qr_id,
                razorpay_payment_id=payment_id,
                processing_status="processed",
            )
        )
        db.commit()
        return WebhookAckResponse(
            status="processed",
            event=event_name,
            message="Payment verified and recorded.",
            qr_code_id=qr.razorpay_qr_id,
            payment_id=payment_id,
        )

    if event_name == "payment.failed":
        if qr.status == QrPaymentStatus.PAID.value:
            db.add(
                RazorpayWebhookEvent(
                    merchant_id=qr.merchant_id,
                    dedup_key=dedup_key,
                    event_type=event_name,
                    razorpay_qr_id=qr.razorpay_qr_id,
                    razorpay_payment_id=payment_id,
                    processing_status="duplicate",
                )
            )
            db.commit()
            return WebhookAckResponse(
                status="duplicate",
                event=event_name,
                message="QR already PAID; failed event ignored.",
                qr_code_id=qr.razorpay_qr_id,
                payment_id=payment_id,
            )

        reason = (
            payment_entity.get("error_description")
            or payment_entity.get("error_reason")
            or "UPI payment failed"
        )
        now = datetime.now(timezone.utc)
        qr.status = QrPaymentStatus.FAILED.value
        qr.failure_reason = str(reason)[:255]
        qr.webhook_status = "processed"
        qr.last_webhook_event = event_name
        qr.updated_at = now

        db.add(
            TransactionEvent(
                transaction_id=qr.transaction_id,
                event_type="failed",
                label="UPI QR payment failed",
                description=f"Razorpay payment {payment_id or 'unknown'} failed: {qr.failure_reason}",
                actor="razorpay_webhook",
                occurred_at=now,
            )
        )
        db.add(
            AuditLog(
                merchant_id=qr.merchant_id,
                actor_kind="webhook",
                actor_id="razorpay",
                actor_name="Razorpay Webhook",
                event_type="webhook_processing",
                case_id=qr.recovery_case_id,
                transaction_id=qr.transaction_id,
                result="failure",
                summary=f"UPI QR {qr.razorpay_qr_id} payment failed: {qr.failure_reason}",
                metadata_={
                    "razorpay_qr_id": qr.razorpay_qr_id,
                    "razorpay_payment_id": payment_id,
                    "event": event_name,
                },
                data_source=_data_source_for_config(),
                occurred_at=now,
            )
        )
        db.add(
            RazorpayWebhookEvent(
                merchant_id=qr.merchant_id,
                dedup_key=dedup_key,
                event_type=event_name,
                razorpay_qr_id=qr.razorpay_qr_id,
                razorpay_payment_id=payment_id,
                processing_status="processed",
            )
        )
        db.commit()
        return WebhookAckResponse(
            status="processed",
            event=event_name,
            message="Failed payment recorded; transaction remains unpaid.",
            qr_code_id=qr.razorpay_qr_id,
            payment_id=payment_id,
        )

    if event_name == "qr_code.closed":
        payments_received = int(qr_entity.get("payments_count_received") or 0)
        if qr.status != QrPaymentStatus.PAID.value and payments_received == 0:
            _mark_qr_expired(
                db,
                qr,
                event_name=event_name,
                actor_kind="webhook",
                actor_id="razorpay",
            )
        db.add(
            RazorpayWebhookEvent(
                merchant_id=qr.merchant_id,
                dedup_key=dedup_key,
                event_type=event_name,
                razorpay_qr_id=qr.razorpay_qr_id,
                razorpay_payment_id=payment_id,
                processing_status="processed",
            )
        )
        db.commit()
        return WebhookAckResponse(
            status="processed",
            event=event_name,
            message="QR closed event processed.",
            qr_code_id=qr.razorpay_qr_id,
            payment_id=payment_id,
        )

    db.add(
        RazorpayWebhookEvent(
            merchant_id=qr.merchant_id,
            dedup_key=dedup_key,
            event_type=event_name,
            razorpay_qr_id=qr.razorpay_qr_id,
            razorpay_payment_id=payment_id,
            processing_status="ignored",
        )
    )
    db.commit()
    return WebhookAckResponse(
        status="ignored",
        event=event_name,
        message=f"Event '{event_name}' acknowledged.",
        qr_code_id=qr.razorpay_qr_id,
        payment_id=payment_id,
    )
