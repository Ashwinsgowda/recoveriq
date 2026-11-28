"""Create the single demo merchant and its settings."""
from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy.orm import Session

from app.models.merchant import Merchant, MerchantSettings

DEMO_MERCHANT_CODE = "MID-DEMO-001"


def get_or_create_merchant(db: Session) -> Merchant:
    merchant = db.query(Merchant).filter_by(merchant_code=DEMO_MERCHANT_CODE).first()
    if merchant:
        return merchant

    merchant = Merchant(
        merchant_code=DEMO_MERCHANT_CODE,
        business_name="RecoverIQ Demo Merchant",
        contact_email="demo@recoveriq.example.in",
        contact_phone="+91 22 4000 9999",
        timezone="Asia/Kolkata",
        currency="INR",
        is_active=True,
    )
    db.add(merchant)
    db.flush()

    settings = MerchantSettings(
        merchant_id=merchant.id,
        max_retries=3,
        cooldown_minutes=60,
        respect_payment_method_limits=True,
        skip_weekends=False,
        allowed_hours_start=8,
        allowed_hours_end=22,
        require_approval_above_paise=50_000_00,
        enable_auto_analysis=True,
        enable_auto_approval=False,
        min_probability_threshold=60,
        min_amount_paise=1_000_00,
        max_concurrent_cases=50,
        notification_channels={"channels": ["email"]},
        consent_settings={"require_explicit_consent": True, "consent_expiry_days": 90},
    )
    db.add(settings)
    db.flush()
    return merchant
