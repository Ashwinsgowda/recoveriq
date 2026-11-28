"""
AI Agents monitoring schemas.
Maps to frontend: types/ai-agents.ts → /api/agents, /api/agents/activity
"""
from __future__ import annotations

from datetime import datetime
from enum import Enum
from typing import Optional

from pydantic import Field

from app.schemas.common import CamelModel, Paginated, Paise


# ── Enums ─────────────────────────────────────────────────────────────────────

class AgentId(str, Enum):
    revenue_detective    = "revenue_detective"
    root_cause_analyst   = "root_cause_analyst"
    recovery_strategist  = "recovery_strategist"
    recovery_executor    = "recovery_executor"
    recovery_auditor     = "recovery_auditor"


class AgentStatus(str, Enum):
    idle     = "idle"
    running  = "running"
    paused   = "paused"
    error    = "error"
    disabled = "disabled"


class DecisionKind(str, Enum):
    llm_reasoning  = "llm_reasoning"
    ml_prediction  = "ml_prediction"
    deterministic  = "deterministic"


class ActivityOutcome(str, Enum):
    success = "success"
    partial = "partial"
    skipped = "skipped"
    failed  = "failed"
    pending = "pending"


class ValidationStatus(str, Enum):
    passed      = "passed"
    flagged     = "flagged"
    unvalidated = "unvalidated"


# ── Static agent definitions (not from DB) ───────────────────────────────────

class AgentDefinitionOut(CamelModel):
    """
    Matches frontend AgentDefinition.
    Static — describes an agent's role; not stored in the database.
    """
    id: AgentId
    name: str
    role: str
    description: str
    # Only present for LLM agents — not shown for policy/ML agents.
    model: Optional[str] = None
    provider: Optional[str] = None
    decision_kind: DecisionKind


# ── Runtime state ─────────────────────────────────────────────────────────────

class AgentStateOut(CamelModel):
    """
    Matches frontend AgentState.
    Per-agent live metrics.
    """
    id: AgentId
    status: AgentStatus
    last_run_at: Optional[datetime] = None
    processed_cases: int = Field(ge=0)
    success_count: int = Field(ge=0)
    failure_count: int = Field(ge=0)
    avg_duration_ms: int = Field(ge=0)


# ── Activity event ────────────────────────────────────────────────────────────

class ActivityInputSummaryOut(CamelModel):
    """
    Matches frontend ActivityInputSummary.
    Concise structured input — no raw prompt text.
    """
    case_id: str
    transaction_id: str
    amount_paise: Optional[Paise] = None
    failure_category: Optional[str] = None
    context_fields: list[dict] = []   # [{label, value}]


class ModelMetadataOut(CamelModel):
    """LLM model metadata — only for llm_reasoning agents."""
    model: str
    provider: str
    prompt_tokens: Optional[int] = None
    completion_tokens: Optional[int] = None
    latency_ms: Optional[int] = None


class ActivityOutputSummaryOut(CamelModel):
    """
    Matches frontend ActivityOutputSummary.
    Concise output — private chain-of-thought is NEVER stored or returned.
    """
    decision_label: str
    decision_kind: DecisionKind
    # 0–100; only for ML predictions.
    confidence: Optional[int] = Field(default=None, ge=0, le=100)
    # Concise factual evidence points — no raw chain-of-thought.
    evidence_points: list[str] = []
    validation_status: ValidationStatus
    validation_detail: Optional[str] = None


class AgentActivityOut(CamelModel):
    """
    Matches frontend AgentActivity.
    Private chain-of-thought is NEVER included.
    """
    id: str
    agent_id: AgentId
    agent_name: str
    case_id: str
    transaction_id: str
    task: str
    outcome: ActivityOutcome
    duration_ms: int = Field(ge=0)
    started_at: datetime
    input_summary: ActivityInputSummaryOut
    output_summary: ActivityOutputSummaryOut
    # Only present for LLM agents.
    model_metadata: Optional[ModelMetadataOut] = None
    data_source: str = "demo"


AgentActivityPageOut = Paginated[AgentActivityOut]


# ── Page response ─────────────────────────────────────────────────────────────

class AgentsPageOut(CamelModel):
    """Full AI Agents page response."""
    definitions: list[AgentDefinitionOut]
    states: list[AgentStateOut]
    activity: AgentActivityPageOut


# ── Query params ─────────────────────────────────────────────────────────────

class AgentActivityQuery(CamelModel):
    """GET /api/agents/activity query parameters."""
    agent_id: Optional[AgentId] = Field(default=None, alias="agentId")
    outcome: Optional[ActivityOutcome] = None
    page: int = Field(default=1, ge=1)
    page_size: int = Field(default=20, ge=1, le=100, alias="pageSize")
