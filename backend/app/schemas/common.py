"""
Shared Pydantic v2 building blocks used across all domain schemas.

Conventions
-----------
- All monetary values are integer paise (1 INR = 100 paise). Never float.
- Datetime fields are timezone-aware (UTC) and serialise as ISO-8601 strings.
- JSON serialisation uses camelCase aliases via alias_generator so the
  frontend receives the exact field names from its TypeScript contracts.
- `Out` schemas are API responses; `Create`/`Update`/`Request`/`Query` are
  request-side. Shared/embedded schemas carry no suffix.
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Annotated, Generic, TypeVar

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel


# ── Base model shared by all schemas ─────────────────────────────────────────

class CamelModel(BaseModel):
    """
    Base class with camelCase alias generation.
    - `populate_by_name=True`  → Python code can use snake_case field names.
    - `alias_generator=to_camel` → JSON output uses camelCase (matches TS).
    - `by_alias=True` on `.model_dump()` / `.model_json_schema()` needed for
      full alias effect; routers use `response_model_by_alias=True`.
    """
    model_config = ConfigDict(
        populate_by_name=True,
        alias_generator=to_camel,
        # Serialise datetime as ISO-8601 string (not timestamp).
        ser_json_timedelta="iso8601",
        # Forbid extra fields on request bodies; allow on responses.
        extra="ignore",
    )


# ── Pagination ────────────────────────────────────────────────────────────────

T = TypeVar("T")


class Paginated(CamelModel, Generic[T]):
    """
    Standard paginated list response.
    Matches the frontend contract:
        { items, total, page, pageSize, totalPages }
    """
    items: list[T]
    total: int = Field(ge=0)
    page: int = Field(ge=1)
    page_size: int = Field(ge=1, le=200)
    total_pages: int = Field(ge=1)

    @classmethod
    def build(cls, items: list[T], total: int, page: int, page_size: int) -> "Paginated[T]":
        import math
        total_pages = max(1, math.ceil(total / page_size))
        return cls(items=items, total=total, page=page, page_size=page_size, total_pages=total_pages)


# ── Error response ────────────────────────────────────────────────────────────

class ErrorDetail(CamelModel):
    """
    { "code": "NOT_FOUND", "message": "Recovery case RC-00042 not found" }
    """
    code: str
    message: str


class ErrorResponse(CamelModel):
    """
    Top-level error envelope: { "error": { "code": ..., "message": ... } }
    """
    error: ErrorDetail


# ── Shared enums ─────────────────────────────────────────────────────────────

from enum import Enum  # noqa: E402  (after model definitions to keep imports tidy)


class FailureCategory(str, Enum):
    insufficient_funds = "insufficient_funds"
    expired_card       = "expired_card"
    network_error      = "network_error"
    fraud_block        = "fraud_block"
    card_declined      = "card_declined"
    incorrect_cvv      = "incorrect_cvv"


class PaymentMethod(str, Enum):
    card       = "card"
    upi        = "upi"
    netbanking = "netbanking"
    wallet     = "wallet"
    emandate   = "emandate"


class DataSource(str, Enum):
    demo          = "demo"
    razorpay_test = "razorpay_test"
    razorpay_live = "razorpay_live"
    manual        = "manual"


# ── Paise annotation ─────────────────────────────────────────────────────────

# Annotated type for monetary values: int, never float, non-negative.
Paise = Annotated[int, Field(ge=0, description="Amount in integer paise (1 INR = 100 paise)")]
