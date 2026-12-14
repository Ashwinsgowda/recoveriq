"""
GET /api/transactions        — paginated list with filters
GET /api/transactions/{id}  — full detail with events
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.schemas.common import ErrorResponse
from app.schemas.transaction import (
    TransactionOut,
    TransactionPageOut,
    TransactionQuery,
    TransactionStatus,
)
from app.schemas.common import FailureCategory, PaymentMethod
from app.services.auth_service import AuthContext, require_role
from app.services.merchant_service import get_demo_merchant
from app.services.transaction_service import get_transaction, list_transactions

router = APIRouter(prefix="/api", tags=["Transactions"])


@router.get(
    "/transactions",
    response_model=TransactionPageOut,
    response_model_by_alias=True,
    summary="List transactions",
    responses={503: {"model": ErrorResponse}},
)
def list_txs(
    search: str = Query(default=""),
    status_: TransactionStatus | None = Query(default=None, alias="status"),
    method: PaymentMethod | None = Query(default=None),
    failure: FailureCategory | None = Query(default=None),
    from_date: str = Query(default="", alias="from"),
    to_date: str = Query(default="", alias="to"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100, alias="pageSize"),
    sort_by: str = Query(default="createdAt", alias="sortBy"),
    sort_dir: str = Query(default="desc", alias="sortDir", pattern=r"^(asc|desc)$"),
    _auth: AuthContext = Depends(require_role("viewer")),
    db: Session = Depends(get_db),
) -> TransactionPageOut:
    merchant = get_demo_merchant(db)
    q = TransactionQuery(
        search=search,
        status=status_,
        method=method,
        failure=failure,
        from_date=from_date,
        to_date=to_date,
        page=page,
        page_size=page_size,
        sort_by=sort_by,
        sort_dir=sort_dir,
    )
    return list_transactions(db, merchant.id, q)


@router.get(
    "/transactions/{tx_id}",
    response_model=TransactionOut,
    response_model_by_alias=True,
    summary="Transaction detail",
    responses={404: {"model": ErrorResponse}, 503: {"model": ErrorResponse}},
)
def get_tx(
    tx_id: str,
    _auth: AuthContext = Depends(require_role("viewer")),
    db: Session = Depends(get_db),
) -> TransactionOut:
    merchant = get_demo_merchant(db)
    tx = get_transaction(db, merchant.id, tx_id)
    if not tx:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "NOT_FOUND", "message": f"Transaction {tx_id} not found."}},
        )
    return tx
