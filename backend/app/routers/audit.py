"""GET /api/audit-logs — immutable, paginated, filterable"""
from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.schemas.audit import (
    AuditActorKind,
    AuditEventType,
    AuditPageOut,
    AuditQuery,
    AuditResult,
)
from app.services.audit_service import list_audit_logs
from app.services.auth_service import AuthContext, require_role
from app.services.merchant_service import get_demo_merchant

router = APIRouter(prefix="/api", tags=["Audit Logs"])


@router.get("/audit-logs", response_model=AuditPageOut,
            response_model_by_alias=True, summary="Audit log")
def audit_logs(
    search: str = Query(default=""),
    event_type: AuditEventType | None = Query(default=None, alias="eventType"),
    result: AuditResult | None = Query(default=None),
    actor_kind: AuditActorKind | None = Query(default=None, alias="actorKind"),
    date_from: str = Query(default="", alias="dateFrom"),
    date_to: str = Query(default="", alias="dateTo"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100, alias="pageSize"),
    sort_by: str = Query(default="timestamp", alias="sortBy"),
    sort_dir: str = Query(default="desc", alias="sortDir", pattern=r"^(asc|desc)$"),
    _auth: AuthContext = Depends(require_role("viewer")),
    db: Session = Depends(get_db),
) -> AuditPageOut:
    merchant = get_demo_merchant(db)
    q = AuditQuery(
        search=search, event_type=event_type, result=result, actor_kind=actor_kind,
        date_from=date_from, date_to=date_to, page=page, page_size=page_size,
        sort_by=sort_by, sort_dir=sort_dir,
    )
    return list_audit_logs(db, merchant.id, q)
