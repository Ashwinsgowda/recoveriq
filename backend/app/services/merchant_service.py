"""
Merchant resolver — returns the demo merchant for Phase 5.
Phase 7 will swap this for JWT/session-based merchant resolution.
"""
from __future__ import annotations

from fastapi import HTTPException, status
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
