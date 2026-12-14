"""
Razorpay webhook verification, idempotent deduplication, and atomic state reconciliation.
Extracted from `payment_qr_service.py` for modularity.
"""
from __future__ import annotations

from datetime import datetime, timezone
import json
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models.audit import AuditLog
from app.models.payment_qr import PaymentQrCode, RazorpayWebhookEvent
from app.models.transaction import TransactionEvent
from app.schemas.payment_qr import QrPaymentStatus, WebhookAckResponse
from app.services.razorpay_client import verify_webhook_signature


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
    from app.services.payment_qr_service import (
        _data_source_for_config,
        _mark_qr_expired,
        _mark_qr_paid,
    )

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

    existing_event = db.query(RazorpayWebhookEvent).filter_by(dedup_key=dedup_key).first()
    if existing_event is not None:
        return WebhookAckResponse(
            status="duplicate",
            event=event_name,
            message="Webhook delivery already processed (idempotent).",
            qr_code_id=qr_id,
            payment_id=payment_id,
        )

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
