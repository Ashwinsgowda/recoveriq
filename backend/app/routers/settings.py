"""GET /api/settings, PATCH /api/settings/* — no secrets in responses"""
from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.merchant import MerchantSettings
from app.schemas.common import ErrorResponse
from app.schemas.settings import (
    AppSettingsOut,
    ConsentSettingsUpdate,
    MerchantProfileUpdate,
    NotificationPrefsUpdate,
    RecoveryPolicyUpdate,
    RetryPolicyUpdate,
    SettingsSaveResponse,
)
from app.services.auth_service import AuthContext, require_role
from app.services.merchant_service import get_demo_merchant
from app.services.settings_service import (
    get_settings,
    update_consent,
    update_notifications,
    update_profile,
    update_recovery_policy,
    update_retry_policy,
)

router = APIRouter(prefix="/api", tags=["Settings"])


def _get_settings_obj(db: Session, merchant_id: str) -> MerchantSettings:
    s = db.query(MerchantSettings).filter_by(merchant_id=merchant_id).first()
    if not s:
        from fastapi import HTTPException, status
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={"error": {"code": "SETTINGS_NOT_FOUND", "message": "Merchant settings not configured."}},
        )
    return s


@router.get("/settings", response_model=AppSettingsOut,
            response_model_by_alias=True, summary="Get all settings")
def get_all(
    _auth: AuthContext = Depends(require_role("viewer")),
    db: Session = Depends(get_db),
) -> AppSettingsOut:
    merchant = get_demo_merchant(db)
    return get_settings(db, merchant)


@router.patch("/settings/profile", response_model=SettingsSaveResponse,
              response_model_by_alias=True, summary="Update merchant profile",
              responses={422: {"model": ErrorResponse}})
def patch_profile(
    req: MerchantProfileUpdate,
    _auth: AuthContext = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> SettingsSaveResponse:
    merchant = get_demo_merchant(db)
    return update_profile(db, merchant, req)


@router.patch("/settings/notifications", response_model=SettingsSaveResponse,
              response_model_by_alias=True, summary="Update notification preferences")
def patch_notifications(
    req: NotificationPrefsUpdate,
    _auth: AuthContext = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> SettingsSaveResponse:
    merchant = get_demo_merchant(db)
    s = _get_settings_obj(db, merchant.id)
    return update_notifications(db, merchant, s, req)


@router.patch("/settings/retry-policy", response_model=SettingsSaveResponse,
              response_model_by_alias=True, summary="Update retry policy")
def patch_retry(
    req: RetryPolicyUpdate,
    _auth: AuthContext = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> SettingsSaveResponse:
    merchant = get_demo_merchant(db)
    s = _get_settings_obj(db, merchant.id)
    return update_retry_policy(db, merchant, s, req)


@router.patch("/settings/consent", response_model=SettingsSaveResponse,
              response_model_by_alias=True, summary="Update consent settings")
def patch_consent(
    req: ConsentSettingsUpdate,
    _auth: AuthContext = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> SettingsSaveResponse:
    merchant = get_demo_merchant(db)
    s = _get_settings_obj(db, merchant.id)
    return update_consent(db, merchant, s, req)


@router.patch("/settings/recovery-policy", response_model=SettingsSaveResponse,
              response_model_by_alias=True, summary="Update recovery policy")
def patch_recovery_policy(
    req: RecoveryPolicyUpdate,
    _auth: AuthContext = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> SettingsSaveResponse:
    merchant = get_demo_merchant(db)
    s = _get_settings_obj(db, merchant.id)
    return update_recovery_policy(db, merchant, s, req)
