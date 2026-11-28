"""
Analytics schemas.
Maps to frontend: types/analytics.ts → /api/analytics

Key invariant: duplicateChargeCount MUST be 0 in any valid simulation.
Calculations live on the backend — the frontend renders results only.
"""
from __future__ import annotations

from datetime import datetime
from enum import Enum
from typing import Optional

from pydantic import Field, model_validator

from app.schemas.common import CamelModel, Paise


# ── Enums ─────────────────────────────────────────────────────────────────────

class CohortId(str, Enum):
    all        = "all"
    card       = "card"
    upi        = "upi"
    netbanking = "netbanking"
    wallet     = "wallet"
    emandate   = "emandate"


class SimulationStatus(str, Enum):
    demo      = "demo"       # Fully synthetic — no real transactions
    simulated = "simulated"  # Backend simulation over real data
    live      = "live"       # Live backend results from real recovery runs


# ── Experiment config ─────────────────────────────────────────────────────────

class ExperimentConfigRequest(CamelModel):
    """
    GET /api/analytics query parameters.
    Matches frontend ExperimentConfig.
    """
    cohort: CohortId = CohortId.all
    from_date: str = Field(default="", alias="from")
    to_date: str = Field(default="", alias="to")
    include_demo: bool = Field(default=True, alias="includeDemo")


# ── Metric definitions (tooltip metadata) ────────────────────────────────────

class MetricUnit(str, Enum):
    count   = "count"
    paise   = "paise"
    percent = "percent"
    hours   = "hours"


class MetricDef(CamelModel):
    """Matches frontend MetricDef — shown in tooltips."""
    key: str
    label: str
    definition: str
    unit: MetricUnit
    caution: Optional[str] = None


# ── Comparison arms ───────────────────────────────────────────────────────────

class ArmMetrics(CamelModel):
    """
    Matches frontend ArmMetrics.
    duplicateChargeCount MUST be 0 in any valid run.
    """
    label: str   # "Baseline" | "RecoverIQ"
    eligible_count: int = Field(ge=0)
    eligible_value_paise: Paise
    # Verified successful captures ONLY.
    verified_recovered_paise: Paise
    gross_recovery_rate: float = Field(ge=0.0, le=100.0)
    false_retry_rate: float = Field(ge=0.0, le=100.0)
    # Must be 0 in any valid simulation.
    duplicate_charge_count: int = Field(ge=0)
    avg_time_to_recovery_hours: float = Field(ge=0.0)

    @model_validator(mode="after")
    def validate_no_duplicates(self) -> "ArmMetrics":
        if self.duplicate_charge_count != 0:
            raise ValueError(
                f"duplicate_charge_count must be 0 in any valid simulation; "
                f"got {self.duplicate_charge_count}"
            )
        return self


class IncrementalMetrics(CamelModel):
    """Matches frontend IncrementalMetrics."""
    # RecoverIQ verified captures minus Baseline.
    incremental_recovered_paise: int   # may be negative if baseline > recoveriq
    recovery_rate_lift: float          # percentage points
    # Negative means faster.
    time_to_recovery_delta: float


class ComparisonResult(CamelModel):
    """Matches frontend ComparisonResult."""
    baseline: ArmMetrics
    recoveriq: ArmMetrics
    incremental: IncrementalMetrics
    sample_size: int = Field(ge=0)
    assumptions: list[str] = []
    status: SimulationStatus
    computed_at: datetime


# ── Chart data ────────────────────────────────────────────────────────────────

class RecoveryRatePoint(CamelModel):
    """Matches frontend RecoveryRatePoint."""
    period: str
    baseline_rate: float = Field(ge=0.0, le=100.0)
    recoveriq_rate: float = Field(ge=0.0, le=100.0)


class CategoryBreakdown(CamelModel):
    """Matches frontend CategoryBreakdown."""
    category: str
    baseline_paise: Paise
    recoveriq_paise: Paise


class MethodBreakdown(CamelModel):
    """Matches frontend MethodBreakdown."""
    method: str
    recoveriq_rate: float = Field(ge=0.0, le=100.0)
    sample_size: int = Field(ge=0)


# ── Top-level response ────────────────────────────────────────────────────────

class AnalyticsResponse(CamelModel):
    """
    GET /api/analytics response.
    Matches frontend AnalyticsData.
    Calculations are ALWAYS backend-owned.
    Synthetic results are NEVER presented as real-world outcomes.
    """
    comparison: ComparisonResult
    recovery_rate_timeline: list[RecoveryRatePoint]
    category_breakdown: list[CategoryBreakdown]
    method_breakdown: list[MethodBreakdown]
    metric_definitions: list[MetricDef] = []
