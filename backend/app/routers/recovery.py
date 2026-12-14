"""
GET  /api/recovery-cases          — paginated list with filters
GET  /api/recovery-cases/{id}     — full case detail
POST /api/recovery-cases/{id}/action — execute a recovery action (dry-run default)
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.schemas.common import ErrorResponse
from app.schemas.recovery import (
    ActionRequest,
    ActionResponse,
    BatchRecoveryRequest,
    BatchRecoveryResponse,
    RecoveryCaseOut,
    RecoveryCasePageOut,
    RecoveryCaseQuery,
    RecoveryCaseStatus,
    RiskCategory,
)
from app.services.auth_service import AuthContext, require_role
from app.services.merchant_service import get_demo_merchant
from app.services.rate_limiter import enforce_rate_limit
from app.services.recovery_service import (
    execute_recovery_action,
    get_recovery_case,
    list_recovery_cases,
    run_batch_recovery,
)

router = APIRouter(prefix="/api", tags=["Recovery Cases"])


@router.get(
    "/recovery-cases",
    response_model=RecoveryCasePageOut,
    response_model_by_alias=True,
    summary="List recovery cases",
    responses={503: {"model": ErrorResponse}},
)
def list_cases(
    search: str = Query(default=""),
    status_: RecoveryCaseStatus | None = Query(default=None, alias="status"),
    risk: RiskCategory | None = Query(default=None),
    min_probability: int = Query(default=0, ge=0, le=100, alias="minProbability"),
    min_amount_paise: int = Query(default=0, ge=0, alias="minAmountPaise"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=15, ge=1, le=100, alias="pageSize"),
    sort_by: str = Query(default="createdAt", alias="sortBy"),
    sort_dir: str = Query(default="desc", alias="sortDir", pattern=r"^(asc|desc)$"),
    _auth: AuthContext = Depends(require_role("viewer")),
    db: Session = Depends(get_db),
) -> RecoveryCasePageOut:
    merchant = get_demo_merchant(db)
    q = RecoveryCaseQuery(
        search=search,
        status=status_,
        risk=risk,
        min_probability=min_probability,
        min_amount_paise=min_amount_paise,
        page=page,
        page_size=page_size,
        sort_by=sort_by,
        sort_dir=sort_dir,
    )
    return list_recovery_cases(db, merchant.id, q)


@router.post(
    "/recovery-cases/batch",
    response_model=BatchRecoveryResponse,
    response_model_by_alias=True,
    summary="Execute bounded batch recovery with stopping rules and audit trail",
    responses={503: {"model": ErrorResponse}},
)
def batch_recovery(
    req: BatchRecoveryRequest,
    dry_run: bool = Query(default=False, alias="dryRun"),
    _auth: AuthContext = Depends(require_role("operator")),
    _rl: None = Depends(enforce_rate_limit("batch_recovery", limit=4, window_seconds=60)),
    db: Session = Depends(get_db),
) -> BatchRecoveryResponse:
    merchant = get_demo_merchant(db)
    return run_batch_recovery(db, merchant.id, req, dry_run=dry_run)


@router.get(
    "/recovery-cases/{case_id}",
    response_model=RecoveryCaseOut,
    response_model_by_alias=True,
    summary="Recovery case detail",
    responses={404: {"model": ErrorResponse}, 503: {"model": ErrorResponse}},
)
def get_case(
    case_id: str,
    _auth: AuthContext = Depends(require_role("viewer")),
    db: Session = Depends(get_db),
) -> RecoveryCaseOut:
    merchant = get_demo_merchant(db)
    case = get_recovery_case(db, merchant.id, case_id)
    if not case:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "NOT_FOUND", "message": f"Recovery case {case_id} not found."}},
        )
    return case


@router.post(
    "/recovery-cases/{case_id}/action",
    response_model=ActionResponse,
    response_model_by_alias=True,
    summary="Execute a recovery action",
    description=(
        "Validates and records a recovery action. "
        "dry_run=true (default) means no real payment gateway call is made. "
        "Financial execution never happens directly from this endpoint in demo/phase-5 mode."
    ),
    responses={
        404: {"model": ErrorResponse},
        422: {"model": ErrorResponse},
        503: {"model": ErrorResponse},
    },
)
def action(
    case_id: str,
    req: ActionRequest,
    dry_run: bool = Query(default=True, alias="dryRun"),
    _auth: AuthContext = Depends(require_role("operator")),
    _rl: None = Depends(enforce_rate_limit("recovery_action", limit=12, window_seconds=60)),
    db: Session = Depends(get_db),
) -> ActionResponse:
    merchant = get_demo_merchant(db)
    return execute_recovery_action(db, merchant.id, case_id, req, dry_run=dry_run)
