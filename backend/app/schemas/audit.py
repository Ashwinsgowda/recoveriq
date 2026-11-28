"""
Audit Log schemas.
Maps to frontend: types/audit.ts → GET /api/audit-logs

Audit records are immutable — no Create/Update/Delete operations are defined.
"""
from __future__ import annotations

from datetime import datetime
from enum import Enum
from typing import Optional

from pydantic import Field

from app.schemas.common import CamelModel, DataSource, Paginated


# ── Enums ─────────────────────────────────────────────────────────────────────

class AuditEventType(str, Enum):
    payment_state_change = "payment_state_change"
    ai_analysis          = "ai_analysis"
    policy_decision      = "policy_decision"
    approval             = "approval"
    recovery_execution   = "recovery_execution"
    webhook_processing   = "webhook_processing"
    reconciliation       = "reconciliation"
    setting_change       = "setting_change"
    user_action          = "user_action"


class AuditResult(str, Enum):
    success = "success"
    failure = "failure"
    pending = "pending"
    skipped = "skipped"
    error   = "error"


class AuditActorKind(str, Enum):
    user    = "user"
    agent   = "agent"
    system  = "system"
    webhook = "webhook"


# ── Sub-schemas ───────────────────────────────────────────────────────────────

class AuditActorOut(CamelModel):
    """Matches frontend AuditActor."""
    kind: AuditActorKind
    id: str
    display_name: str


# ── Response schema ───────────────────────────────────────────────────────────

class AuditRecordOut(CamelModel):
    """
    Matches frontend AuditRecord.
    Read-only — no mutation operations exist.
    """
    id: str
    timestamp: datetime
    actor: AuditActorOut
    event_type: AuditEventType
    case_id: Optional[str] = None
    transaction_id: Optional[str] = None
    action_id: Optional[str] = None
    result: AuditResult
    summary: str
    metadata: dict[str, str | int | float | bool | None] = {}
    duration_ms: Optional[int] = Field(default=None, ge=0)
    data_source: DataSource


AuditPageOut = Paginated[AuditRecordOut]


# ── Query params ─────────────────────────────────────────────────────────────

class AuditQuery(CamelModel):
    """
    GET /api/audit-logs query parameters.
    Matches frontend AuditFilters.
    """
    search: str = ""
    event_type: Optional[AuditEventType] = Field(default=None, alias="eventType")
    result: Optional[AuditResult] = None
    actor_kind: Optional[AuditActorKind] = Field(default=None, alias="actorKind")
    date_from: str = Field(default="", alias="dateFrom")
    date_to: str = Field(default="", alias="dateTo")
    page: int = Field(default=1, ge=1)
    page_size: int = Field(default=20, ge=1, le=100, alias="pageSize")
    sort_by: str = Field(default="timestamp", alias="sortBy")
    sort_dir: str = Field(default="desc", alias="sortDir", pattern=r"^(asc|desc)$")
