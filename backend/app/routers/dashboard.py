"""
GET /api/dashboard — Overview KPIs, charts, opportunities and activity feed.
All metrics computed from the database; nothing hardcoded.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.schemas.dashboard import DashboardResponse
from app.services.auth_service import AuthContext, require_role
from app.services.dashboard_service import get_dashboard
from app.services.merchant_service import get_demo_merchant

router = APIRouter(prefix="/api", tags=["Dashboard"])


@router.get(
    "/dashboard",
    response_model=DashboardResponse,
    response_model_by_alias=True,
    summary="Overview dashboard",
)
def dashboard(
    from_date: str = Query(default="", alias="from", description="ISO date — start of range"),
    to_date: str = Query(default="", alias="to", description="ISO date — end of range"),
    _auth: AuthContext = Depends(require_role("viewer")),
    db: Session = Depends(get_db),
) -> DashboardResponse:
    merchant = get_demo_merchant(db)
    return get_dashboard(db, merchant.id, from_date, to_date)
