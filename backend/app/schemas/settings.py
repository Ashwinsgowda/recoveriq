"""
Settings schemas.
Maps to frontend: types/settings.ts → GET/PATCH /api/settings

Security invariants:
- API secrets and full credentials are NEVER included in any response schema.
- maskedKeyId shows only the last 4 characters of the key (e.g. "rzp_test_••••••••XY7Z").
- enableAutoApproval changes must be flagged (requires_auth=True) so the router
  can enforce additional backend authorization before persisting.
"""
from __future__ import annotations

from datetime import datetime
from enum import Enum
from typing import Optional

from pydantic import EmailStr, Field, model_validator

from app.schemas.common import CamelModel, Paise


# ── Enums ─────────────────────────────────────────────────────────────────────

class ConnectionStatus(str, Enum):
    connected    = "connected"
    disconnected = "disconnected"
    error        = "error"
    pending      = "pending"


class NotificationChannel(str, Enum):
    email   = "email"
    sms     = "sms"
    webhook = "webhook"


class IntegrationMode(str, Enum):
    test = "test"
    live = "live"


# ── Merchant profile ──────────────────────────────────────────────────────────

class MerchantProfileOut(CamelModel):
    """Matches frontend MerchantProfile."""
    merchant_id: str
    business_name: str
    contact_email: str
    contact_phone: str
    timezone: str
    currency: str = "INR"


class MerchantProfileUpdate(CamelModel):
    """PATCH /api/settings/profile request body."""
    business_name: Optional[str] = Field(default=None, min_length=1, max_length=255)
    contact_email: Optional[str] = None
    contact_phone: Optional[str] = Field(default=None, max_length=32)


# ── Integration status ────────────────────────────────────────────────────────

class IntegrationStatusOut(CamelModel):
    """
    Matches frontend IntegrationStatus.
    Full API key is NEVER returned — only the masked form.
    """
    provider: str = "razorpay"
    mode: IntegrationMode
    status: ConnectionStatus
    last_checked_at: datetime
    # Only last 4 chars unmasked, e.g. "rzp_test_••••••••XY7Z"
    masked_key_id: str
    webhook_configured: bool
    webhook_status: ConnectionStatus
    webhook_last_received_at: Optional[datetime] = None


# ── Notification preferences ──────────────────────────────────────────────────

class NotificationPrefsOut(CamelModel):
    """Matches frontend NotificationPreferences."""
    channels: list[NotificationChannel]
    alert_on_failure: bool
    alert_on_recovery: bool
    alert_on_approval_needed: bool
    daily_digest: bool
    digest_email: str


class NotificationPrefsUpdate(CamelModel):
    """PATCH /api/settings/notifications request body."""
    channels: Optional[list[NotificationChannel]] = None
    alert_on_failure: Optional[bool] = None
    alert_on_recovery: Optional[bool] = None
    alert_on_approval_needed: Optional[bool] = None
    daily_digest: Optional[bool] = None
    digest_email: Optional[str] = None


# ── Retry policy ──────────────────────────────────────────────────────────────

class RetryPolicyOut(CamelModel):
    """Matches frontend RetryPolicy."""
    max_retries: int = Field(ge=1, le=5)
    cooldown_minutes: int = Field(ge=15, le=1440)
    respect_payment_method_limits: bool
    skip_weekends: bool
    allowed_hours_start: int = Field(ge=0, le=23)
    allowed_hours_end: int = Field(ge=0, le=23)
    require_approval_above_paise: Paise


class RetryPolicyUpdate(CamelModel):
    """PATCH /api/settings/retry-policy request body."""
    max_retries: Optional[int] = Field(default=None, ge=1, le=5)
    cooldown_minutes: Optional[int] = Field(default=None, ge=15, le=1440)
    respect_payment_method_limits: Optional[bool] = None
    skip_weekends: Optional[bool] = None
    allowed_hours_start: Optional[int] = Field(default=None, ge=0, le=23)
    allowed_hours_end: Optional[int] = Field(default=None, ge=0, le=23)
    require_approval_above_paise: Optional[Paise] = None

    @model_validator(mode="after")
    def hours_order(self) -> "RetryPolicyUpdate":
        s, e = self.allowed_hours_start, self.allowed_hours_end
        if s is not None and e is not None and s >= e:
            raise ValueError("allowed_hours_start must be less than allowed_hours_end")
        return self


# ── Consent settings ──────────────────────────────────────────────────────────

class ConsentSettingsOut(CamelModel):
    """Matches frontend ConsentSettings."""
    require_explicit_consent: bool
    consent_expiry_days: int = Field(ge=1, le=365)
    allow_sms_reminders: bool
    allow_email_reminders: bool
    allow_whatsapp_reminders: bool
    max_reminders_per_cycle: int = Field(ge=1, le=5)
    reminder_cooldown_hours: int = Field(ge=1, le=168)


class ConsentSettingsUpdate(CamelModel):
    """PATCH /api/settings/consent request body."""
    require_explicit_consent: Optional[bool] = None
    consent_expiry_days: Optional[int] = Field(default=None, ge=1, le=365)
    allow_sms_reminders: Optional[bool] = None
    allow_email_reminders: Optional[bool] = None
    allow_whatsapp_reminders: Optional[bool] = None
    max_reminders_per_cycle: Optional[int] = Field(default=None, ge=1, le=5)
    reminder_cooldown_hours: Optional[int] = Field(default=None, ge=1, le=168)


# ── Recovery policy ───────────────────────────────────────────────────────────

class RecoveryPolicyOut(CamelModel):
    """Matches frontend RecoveryPolicyConfig."""
    enable_auto_analysis: bool
    # Requires backend authorization to change — audited.
    enable_auto_approval: bool
    minimum_probability_threshold: int = Field(ge=0, le=100)
    minimum_amount_paise: Paise
    max_concurrent_cases: int = Field(ge=1, le=200)


class RecoveryPolicyUpdate(CamelModel):
    """
    PATCH /api/settings/recovery-policy request body.
    If enable_auto_approval is set to True, the router MUST require additional
    backend authorization before persisting, and write an audit record.
    """
    enable_auto_analysis: Optional[bool] = None
    enable_auto_approval: Optional[bool] = None
    minimum_probability_threshold: Optional[int] = Field(default=None, ge=0, le=100)
    minimum_amount_paise: Optional[Paise] = None
    max_concurrent_cases: Optional[int] = Field(default=None, ge=1, le=200)

    @property
    def requires_auth(self) -> bool:
        """True when this update would enable auto-approval."""
        return self.enable_auto_approval is True


# ── Top-level settings response ───────────────────────────────────────────────

class AppSettingsOut(CamelModel):
    """
    Matches frontend AppSettings.
    API secrets are NEVER included.
    """
    merchant_profile: MerchantProfileOut
    integration: IntegrationStatusOut
    notifications: NotificationPrefsOut
    retry_policy: RetryPolicyOut
    consent: ConsentSettingsOut
    recovery_policy: RecoveryPolicyOut


# ── Save result ───────────────────────────────────────────────────────────────

class SettingsSaveResponse(CamelModel):
    """Matches frontend SettingsSaveResult (ok path)."""
    ok: bool
    audit_id: str
