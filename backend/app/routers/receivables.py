"""GET /api/invoices, GET /api/invoices/{id}, POST /api/invoices/{id}/remind|promise|resolve"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.schemas.common import ErrorResponse
from app.schemas.invoice import (
    AgingBucket,
    InvoiceOut,
    InvoicePageWithKpisOut,
    InvoiceQuery,
    InvoiceStatus,
    ReceivablesActionResponse,
    RecordPromiseRequest,
    SendReminderRequest,
)
from app.services.invoice_service import (
    get_invoice,
    get_receivables_kpis,
    list_invoices,
    mark_resolved,
    record_promise,
    send_reminder,
)
from app.services.auth_service import AuthContext, require_role
from app.services.merchant_service import get_demo_merchant
from app.services.rate_limiter import enforce_rate_limit

router = APIRouter(prefix="/api", tags=["Receivables"])


@router.get("/invoices", response_model=InvoicePageWithKpisOut,
            response_model_by_alias=True, summary="List invoices")
def list_invs(
    search: str = Query(default=""),
    status_: InvoiceStatus | None = Query(default=None, alias="status"),
    aging: AgingBucket | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100, alias="pageSize"),
    sort_by: str = Query(default="dueDate", alias="sortBy"),
    sort_dir: str = Query(default="asc", alias="sortDir", pattern=r"^(asc|desc)$"),
    _auth: AuthContext = Depends(require_role("viewer")),
    db: Session = Depends(get_db),
) -> InvoicePageWithKpisOut:
    merchant = get_demo_merchant(db)
    q = InvoiceQuery(search=search, status=status_, aging=aging,
                     page=page, page_size=page_size, sort_by=sort_by, sort_dir=sort_dir)
    kpis = get_receivables_kpis(db, merchant.id)
    page_data = list_invoices(db, merchant.id, q)
    return InvoicePageWithKpisOut(kpis=kpis, page=page_data)


@router.get("/invoices/{inv_id}", response_model=InvoiceOut,
            response_model_by_alias=True, summary="Invoice detail",
            responses={404: {"model": ErrorResponse}})
def get_inv(
    inv_id: str,
    _auth: AuthContext = Depends(require_role("viewer")),
    db: Session = Depends(get_db),
) -> InvoiceOut:
    merchant = get_demo_merchant(db)
    inv = get_invoice(db, merchant.id, inv_id)
    if not inv:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND,
                            detail={"error": {"code": "NOT_FOUND", "message": f"Invoice {inv_id} not found."}})
    return inv


@router.post("/invoices/{inv_id}/remind", response_model=ReceivablesActionResponse,
             response_model_by_alias=True, summary="Send invoice reminder",
             responses={404: {"model": ErrorResponse}, 422: {"model": ErrorResponse}})
def remind(
    inv_id: str, req: SendReminderRequest,
    dry_run: bool = Query(default=True, alias="dryRun"),
    _auth: AuthContext = Depends(require_role("operator")),
    _rl: None = Depends(enforce_rate_limit("invoice_action", limit=15, window_seconds=60)),
    db: Session = Depends(get_db),
) -> ReceivablesActionResponse:
    merchant = get_demo_merchant(db)
    return send_reminder(db, merchant.id, inv_id, req, dry_run=dry_run)


@router.post("/invoices/{inv_id}/promise", response_model=ReceivablesActionResponse,
             response_model_by_alias=True, summary="Record promise to pay",
             responses={404: {"model": ErrorResponse}, 422: {"model": ErrorResponse}})
def promise(
    inv_id: str, req: RecordPromiseRequest,
    dry_run: bool = Query(default=True, alias="dryRun"),
    _auth: AuthContext = Depends(require_role("operator")),
    _rl: None = Depends(enforce_rate_limit("invoice_action", limit=15, window_seconds=60)),
    db: Session = Depends(get_db),
) -> ReceivablesActionResponse:
    merchant = get_demo_merchant(db)
    return record_promise(db, merchant.id, inv_id, req, dry_run=dry_run)


@router.post("/invoices/{inv_id}/resolve", response_model=ReceivablesActionResponse,
             response_model_by_alias=True, summary="Mark invoice as resolved",
             responses={404: {"model": ErrorResponse}, 422: {"model": ErrorResponse}})
def resolve(
    inv_id: str,
    dry_run: bool = Query(default=True, alias="dryRun"),
    _auth: AuthContext = Depends(require_role("operator")),
    _rl: None = Depends(enforce_rate_limit("invoice_action", limit=15, window_seconds=60)),
    db: Session = Depends(get_db),
) -> ReceivablesActionResponse:
    merchant = get_demo_merchant(db)
    return mark_resolved(db, merchant.id, inv_id, dry_run=dry_run)
