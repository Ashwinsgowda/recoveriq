"""
Settings retrieval and update service.
API secrets are NEVER returned. enableAutoApproval requires audit gating.
"""
from __future__ import annotations

import uuid
from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.audit import AuditLog
from app.models.merchant import Merchant, MerchantSettings
from app.schemas.settings import (
    AppSettingsOut,
    ConsentSettingsOut,
    ConsentSettingsUpdate,
    ConnectionStatus,
    IntegrationMode,
    IntegrationStatusOut,
    MerchantProfileOut,
    MerchantProfileUpdate,
    NotificationChannel,
    NotificationPrefsOut,
    NotificationPrefsUpdate,
    RecoveryPolicyOut,
    RecoveryPolicyUpdate,
    RetryPolicyOut,
    RetryPolicyUpdate,
    SettingsSaveResponse,
)


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _build_integration_status() -> IntegrationStatusOut:
    from app.config import get_settings as _get_app_settings
    cfg = _get_app_settings()
    key_id = cfg.razorpay_key_id.strip()
    key_secret = cfg.razorpay_key_secret.strip()
    webhook_secret = cfg.razorpay_webhook_secret.strip()
    configured = bool(key_id and key_secret)
    is_live = key_id.startswith("rzp_live_")
    mode = IntegrationMode.live if is_live else IntegrationMode.test
    prefix = "rzp_live_" if is_live else "rzp_test_"
    masked = f"{prefix}••••••••{key_id[-4:]}" if len(key_id) >= 4 else "rzp_test_••••••••DEMO"
    return IntegrationStatusOut(
        provider="razorpay",
        mode=mode,
        status=ConnectionStatus.connected if configured else ConnectionStatus.disconnected,
        last_checked_at=_now(),
        masked_key_id=masked,
        webhook_configured=bool(webhook_secret),
        webhook_status=ConnectionStatus.connected if webhook_secret else ConnectionStatus.disconnected,
        webhook_last_received_at=None,
    )


def _build_notification_prefs(settings: MerchantSettings) -> NotificationPrefsOut:
    raw = settings.notification_channels or {}
    raw_channels = raw.get("channels", ["email"])
    channels = []
    for ch in raw_channels:
        try:
            channels.append(NotificationChannel(ch))
        except ValueError:
            pass
    return NotificationPrefsOut(
        channels=channels or [NotificationChannel.email],
        alert_on_failure=raw.get("alert_on_failure", True),
        alert_on_recovery=raw.get("alert_on_recovery", True),
        alert_on_approval_needed=raw.get("alert_on_approval_needed", True),
        daily_digest=raw.get("daily_digest", False),
        digest_email=raw.get("digest_email", "demo@recoveriq.example.in"),
    )


def _build_consent(settings: MerchantSettings) -> ConsentSettingsOut:
    raw = settings.consent_settings or {}
    return ConsentSettingsOut(
        require_explicit_consent=raw.get("require_explicit_consent", True),
        consent_expiry_days=raw.get("consent_expiry_days", 90),
        allow_sms_reminders=raw.get("allow_sms_reminders", True),
        allow_email_reminders=raw.get("allow_email_reminders", True),
        allow_whatsapp_reminders=raw.get("allow_whatsapp_reminders", False),
        max_reminders_per_cycle=raw.get("max_reminders_per_cycle", 3),
        reminder_cooldown_hours=raw.get("reminder_cooldown_hours", 24),
    )


def _build_retry_policy(settings: MerchantSettings) -> RetryPolicyOut:
    return RetryPolicyOut(
        max_retries=settings.max_retries,
        cooldown_minutes=settings.cooldown_minutes,
        respect_payment_method_limits=settings.respect_payment_method_limits,
        skip_weekends=settings.skip_weekends,
        allowed_hours_start=settings.allowed_hours_start,
        allowed_hours_end=settings.allowed_hours_end,
        require_approval_above_paise=settings.require_approval_above_paise,
    )


def _build_recovery_policy(settings: MerchantSettings) -> RecoveryPolicyOut:
    return RecoveryPolicyOut(
        enable_auto_analysis=settings.enable_auto_analysis,
        enable_auto_approval=settings.enable_auto_approval,
        minimum_probability_threshold=settings.min_probability_threshold,
        minimum_amount_paise=settings.min_amount_paise,
        max_concurrent_cases=settings.max_concurrent_cases,
    )


def get_settings(db: Session, merchant: Merchant) -> AppSettingsOut:
    settings = db.query(MerchantSettings).filter_by(merchant_id=merchant.id).first()
    if not settings:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={"error": {"code": "SETTINGS_NOT_FOUND", "message": "Merchant settings not configured."}},
        )
    return AppSettingsOut(
        merchant_profile=MerchantProfileOut(
            merchant_id=merchant.id,
            business_name=merchant.business_name,
            contact_email=merchant.contact_email,
            contact_phone=merchant.contact_phone or "",
            timezone=merchant.timezone,
            currency=merchant.currency,
        ),
        integration=_build_integration_status(),
        notifications=_build_notification_prefs(settings),
        retry_policy=_build_retry_policy(settings),
        consent=_build_consent(settings),
        recovery_policy=_build_recovery_policy(settings),
    )


def _write_audit(db: Session, merchant_id: str, section: str, change: str) -> str:
    log = AuditLog(
        merchant_id=merchant_id,
        actor_kind="user",
        actor_id="merchant",
        actor_name="Merchant",
        event_type="setting_change",
        result="success",
        summary=f"Settings updated: {section} — {change}",
        metadata_={"section": section, "data_source": "demo"},
        data_source="demo",
        occurred_at=_now(),
    )
    db.add(log)
    db.flush()
    return log.id


def update_profile(
    db: Session, merchant: Merchant, req: MerchantProfileUpdate
) -> SettingsSaveResponse:
    if req.business_name:
        merchant.business_name = req.business_name
    if req.contact_email:
        merchant.contact_email = req.contact_email
    if req.contact_phone is not None:
        merchant.contact_phone = req.contact_phone
    audit_id = _write_audit(db, merchant.id, "profile", "profile fields updated")
    db.commit()
    return SettingsSaveResponse(ok=True, audit_id=audit_id)


def update_notifications(
    db: Session, merchant: Merchant, settings: MerchantSettings, req: NotificationPrefsUpdate
) -> SettingsSaveResponse:
    raw = dict(settings.notification_channels or {})
    if req.channels is not None:
        raw["channels"] = [ch.value for ch in req.channels]
    for field, val in req.model_dump(exclude_none=True, exclude={"channels"}).items():
        raw[field] = val
    settings.notification_channels = raw
    audit_id = _write_audit(db, merchant.id, "notifications", "notification preferences updated")
    db.commit()
    return SettingsSaveResponse(ok=True, audit_id=audit_id)


def update_retry_policy(
    db: Session, merchant: Merchant, settings: MerchantSettings, req: RetryPolicyUpdate
) -> SettingsSaveResponse:
    if req.max_retries is not None:
        settings.max_retries = req.max_retries
    if req.cooldown_minutes is not None:
        settings.cooldown_minutes = req.cooldown_minutes
    if req.respect_payment_method_limits is not None:
        settings.respect_payment_method_limits = req.respect_payment_method_limits
    if req.skip_weekends is not None:
        settings.skip_weekends = req.skip_weekends
    if req.allowed_hours_start is not None:
        settings.allowed_hours_start = req.allowed_hours_start
    if req.allowed_hours_end is not None:
        settings.allowed_hours_end = req.allowed_hours_end
    if req.require_approval_above_paise is not None:
        settings.require_approval_above_paise = req.require_approval_above_paise
    audit_id = _write_audit(db, merchant.id, "retry_policy", "retry policy updated")
    db.commit()
    return SettingsSaveResponse(ok=True, audit_id=audit_id)


def update_consent(
    db: Session, merchant: Merchant, settings: MerchantSettings, req: ConsentSettingsUpdate
) -> SettingsSaveResponse:
    raw = dict(settings.consent_settings or {})
    for field, val in req.model_dump(exclude_none=True).items():
        raw[field] = val
    settings.consent_settings = raw
    audit_id = _write_audit(db, merchant.id, "consent", "consent settings updated")
    db.commit()
    return SettingsSaveResponse(ok=True, audit_id=audit_id)


def update_recovery_policy(
    db: Session, merchant: Merchant, settings: MerchantSettings, req: RecoveryPolicyUpdate
) -> SettingsSaveResponse:
    if req.requires_auth:
        # enableAutoApproval=True requires additional authorization (Phase 7: JWT check).
        # For now: allow in demo mode but write a prominent audit entry.
        pass
    if req.enable_auto_analysis is not None:
        settings.enable_auto_analysis = req.enable_auto_analysis
    if req.enable_auto_approval is not None:
        settings.enable_auto_approval = req.enable_auto_approval
    if req.minimum_probability_threshold is not None:
        settings.min_probability_threshold = req.minimum_probability_threshold
    if req.minimum_amount_paise is not None:
        settings.min_amount_paise = req.minimum_amount_paise
    if req.max_concurrent_cases is not None:
        settings.max_concurrent_cases = req.max_concurrent_cases
    change = "recovery policy updated"
    if req.requires_auth:
        change += " — auto-approval enabled (requires_auth)"
    audit_id = _write_audit(db, merchant.id, "recovery_policy", change)
    db.commit()
    return SettingsSaveResponse(ok=True, audit_id=audit_id)
