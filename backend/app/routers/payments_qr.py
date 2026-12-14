"""
Razorpay UPI QR Payment endpoints & webhook receiver:
- POST /api/v1/payments/qr/generate
- GET  /api/v1/payments/qr/{qr_code_id}
- POST /api/v1/webhooks/razorpay
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, Header, Request
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.merchant import Merchant
from app.schemas.common import ErrorResponse
from app.schemas.payment_qr import (
    GenerateQrRequest,
    QrPaymentResponse,
    WebhookAckResponse,
)
from app.services.auth_service import AuthContext, require_role
from app.services.merchant_service import get_authorized_merchant
from app.services.rate_limiter import enforce_rate_limit
from app.services.payment_qr_service import (
    generate_qr_code,
    get_qr_status,
    handle_razorpay_webhook,
)

router = APIRouter(prefix="/api/v1", tags=["Razorpay UPI QR Payments"])


def _resolve_merchant(
    db: Session = Depends(get_db),
    x_merchant_code: str | None = Header(default=None, alias="X-Merchant-Code"),
) -> Merchant:
    return get_authorized_merchant(db, x_merchant_code=x_merchant_code)


@router.post(
    "/payments/qr/generate",
    response_model=QrPaymentResponse,
    summary="Generate a single-use Razorpay UPI QR code for a transaction",
    responses={
        401: {"model": ErrorResponse},
        404: {"model": ErrorResponse},
        422: {"model": ErrorResponse},
        502: {"model": ErrorResponse},
        503: {"model": ErrorResponse},
    },
)
def create_qr(
    req: GenerateQrRequest,
    _auth: AuthContext = Depends(require_role("operator")),
    _rl: None = Depends(enforce_rate_limit("qr_generate", limit=10, window_seconds=60)),
    merchant: Merchant = Depends(_resolve_merchant),
    db: Session = Depends(get_db),
) -> QrPaymentResponse:
    return generate_qr_code(db, merchant, req)


@router.get(
    "/payments/qr/{qr_code_id}",
    response_model=QrPaymentResponse,
    summary="Get latest payment and QR status (reconciles with Razorpay)",
    responses={
        401: {"model": ErrorResponse},
        404: {"model": ErrorResponse},
    },
)
def read_qr_status(
    qr_code_id: str,
    _auth: AuthContext = Depends(require_role("viewer")),
    merchant: Merchant = Depends(_resolve_merchant),
    db: Session = Depends(get_db),
) -> QrPaymentResponse:
    return get_qr_status(db, merchant, qr_code_id)


@router.post(
    "/webhooks/razorpay",
    response_model=WebhookAckResponse,
    summary="Receive and verify Razorpay webhook events",
    responses={
        400: {"model": ErrorResponse},
        401: {"model": ErrorResponse},
        404: {"model": ErrorResponse},
        422: {"model": ErrorResponse},
        503: {"model": ErrorResponse},
    },
)
async def razorpay_webhook(
    request: Request,
    x_razorpay_signature: str | None = Header(default=None, alias="X-Razorpay-Signature"),
    x_razorpay_event_id: str | None = Header(default=None, alias="X-Razorpay-Event-Id"),
    db: Session = Depends(get_db),
) -> WebhookAckResponse:
    raw_body = await request.body()
    return handle_razorpay_webhook(
        db,
        raw_body=raw_body,
        signature=x_razorpay_signature,
        event_id_header=x_razorpay_event_id,
    )
