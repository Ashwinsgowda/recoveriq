"""GET /api/analytics — baseline vs RecoverIQ comparison"""
from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.schemas.analytics import AnalyticsResponse, CohortId, ExperimentConfigRequest
from app.services.analytics_service import get_analytics
from app.services.auth_service import AuthContext, require_role
from app.services.merchant_service import get_demo_merchant

router = APIRouter(prefix="/api", tags=["Analytics"])


@router.get("/analytics", response_model=AnalyticsResponse,
            response_model_by_alias=True, summary="Recovery analytics comparison")
def analytics(
    cohort: CohortId = Query(default=CohortId.all),
    from_date: str = Query(default="", alias="from"),
    to_date: str = Query(default="", alias="to"),
    include_demo: bool = Query(default=True, alias="includeDemo"),
    _auth: AuthContext = Depends(require_role("viewer")),
    db: Session = Depends(get_db),
) -> AnalyticsResponse:
    merchant = get_demo_merchant(db)
    cfg = ExperimentConfigRequest(cohort=cohort, from_date=from_date,
                                  to_date=to_date, include_demo=include_demo)
    return get_analytics(db, merchant.id, cfg)
