"""GET /api/subscriptions, GET /api/subscriptions/{id}, POST /api/subscriptions/{id}/action"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.schemas.common import ErrorResponse
from app.schemas.subscription import (
    BillingInterval,
    SubActionRequest,
    SubActionResponse,
    SubscriptionOut,
    SubscriptionPageWithKpisOut,
    SubscriptionQuery,
    SubscriptionRecoveryStatus,
    SubscriptionStatus,
)
from app.services.auth_service import AuthContext, require_role
from app.services.merchant_service import get_demo_merchant
from app.services.rate_limiter import enforce_rate_limit
from app.services.subscription_service import (
    execute_subscription_action,
    get_subscription,
    get_subscription_kpis,
    list_subscriptions,
)

router = APIRouter(prefix="/api", tags=["Subscriptions"])


@router.get("/subscriptions", response_model=SubscriptionPageWithKpisOut,
            response_model_by_alias=True, summary="List subscriptions")
def list_subs(
    search: str = Query(default=""),
    status_: SubscriptionStatus | None = Query(default=None, alias="status"),
    recovery_status: SubscriptionRecoveryStatus | None = Query(default=None, alias="recoveryStatus"),
    interval: BillingInterval | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100, alias="pageSize"),
    sort_by: str = Query(default="nextBilling", alias="sortBy"),
    sort_dir: str = Query(default="asc", alias="sortDir", pattern=r"^(asc|desc)$"),
    _auth: AuthContext = Depends(require_role("viewer")),
    db: Session = Depends(get_db),
) -> SubscriptionPageWithKpisOut:
    merchant = get_demo_merchant(db)
    q = SubscriptionQuery(
        search=search, status=status_, recovery_status=recovery_status,
        interval=interval, page=page, page_size=page_size, sort_by=sort_by, sort_dir=sort_dir,
    )
    kpis = get_subscription_kpis(db, merchant.id)
    page_data = list_subscriptions(db, merchant.id, q)
    return SubscriptionPageWithKpisOut(kpis=kpis, page=page_data)


@router.get("/subscriptions/{sub_id}", response_model=SubscriptionOut,
            response_model_by_alias=True, summary="Subscription detail",
            responses={404: {"model": ErrorResponse}})
def get_sub(
    sub_id: str,
    _auth: AuthContext = Depends(require_role("viewer")),
    db: Session = Depends(get_db),
) -> SubscriptionOut:
    merchant = get_demo_merchant(db)
    sub = get_subscription(db, merchant.id, sub_id)
    if not sub:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND,
                            detail={"error": {"code": "NOT_FOUND",
                                              "message": f"Subscription {sub_id} not found."}})
    return sub


@router.post("/subscriptions/{sub_id}/action", response_model=SubActionResponse,
             response_model_by_alias=True, summary="Subscription recovery action",
             responses={404: {"model": ErrorResponse}, 422: {"model": ErrorResponse}})
def sub_action(
    sub_id: str,
    req: SubActionRequest,
    dry_run: bool = Query(default=True, alias="dryRun"),
    _auth: AuthContext = Depends(require_role("operator")),
    _rl: None = Depends(enforce_rate_limit("subscription_action", limit=12, window_seconds=60)),
    db: Session = Depends(get_db),
) -> SubActionResponse:
    merchant = get_demo_merchant(db)
    return execute_subscription_action(db, merchant.id, sub_id, req, dry_run=dry_run)
