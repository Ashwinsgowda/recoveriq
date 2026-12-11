"""
Merchant resolver — returns the demo merchant for Phase 5.
Phase 7 will swap this for JWT/session-based merchant resolution.
"""
from __future__ import annotations

from fastapi import Header, HTTPException, status
from sqlalchemy.orm import Session

from app.models.merchant import Merchant
from seed.generators.merchant import DEMO_MERCHANT_CODE


def get_demo_merchant(db: Session) -> Merchant:
    """Return the seeded demo merchant. Raises 503 if the seed has not been run."""
    merchant = db.query(Merchant).filter_by(merchant_code=DEMO_MERCHANT_CODE).first()
    if not merchant:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "error": {
                    "code": "SEED_REQUIRED",
                    "message": (
                        "Demo data not found. Run: python -m seed.seed"
                    ),
                }
            },
        )
    return merchant


def get_authorized_merchant(
    db: Session,
    x_merchant_code: str | None = None,
) -> Merchant:
    """
    Resolve the authenticated/active merchant.
    If X-Merchant-Code is explicitly provided, it must resolve to an active merchant
    (or raise 401 UNAUTHORIZED). Defaults to the seeded demo merchant when omitted.
    """
    if x_merchant_code is not None:
        code = x_merchant_code.strip()
        if not code:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={"error": {"code": "UNAUTHORIZED", "message": "Invalid merchant credentials."}},
            )
        merchant = db.query(Merchant).filter_by(merchant_code=code, is_active=True).first()
        if not merchant:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={"error": {"code": "UNAUTHORIZED", "message": "Unauthorized merchant."}},
            )
        return merchant
    return get_demo_merchant(db)
