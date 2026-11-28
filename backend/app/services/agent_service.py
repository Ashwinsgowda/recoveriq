"""AI Agents monitoring service. No fabricated activity."""
from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.agent import AgentActivity
from app.schemas.agent import (
    ActivityInputSummaryOut,
    ActivityOutcome,
    ActivityOutputSummaryOut,
    AgentActivityOut,
    AgentActivityQuery,
    AgentDefinitionOut,
    AgentId,
    AgentStateOut,
    AgentStatus,
    AgentsPageOut,
    DecisionKind,
    ModelMetadataOut,
    ValidationStatus,
)
from app.schemas.common import Paginated
from seed.reference import AGENT_DEFINITIONS

# Static agent definitions — not from DB.
_AGENT_META: dict[str, dict] = {
    "revenue_detective": {
        "role": "Revenue Detective",
        "description": "Scans failed transactions and flags recovery opportunities.",
        "model": "gpt-4o-mini",
        "provider": "openai",
        "decision_kind": DecisionKind.llm_reasoning,
    },
    "root_cause_analyst": {
        "role": "Root Cause Analyst",
        "description": "Analyses the specific failure reason and builds a diagnosis.",
        "model": "gpt-4o-mini",
        "provider": "openai",
        "decision_kind": DecisionKind.llm_reasoning,
    },
    "recovery_strategist": {
        "role": "Recovery Strategist",
        "description": "Selects the optimal recovery action using an ML model.",
        "model": None,
        "provider": "internal",
        "decision_kind": DecisionKind.ml_prediction,
    },
    "recovery_executor": {
        "role": "Recovery Executor",
        "description": "Executes approved recovery actions against the payment gateway.",
        "model": None,
        "provider": None,
        "decision_kind": DecisionKind.deterministic,
    },
    "recovery_auditor": {
        "role": "Recovery Auditor",
        "description": "Validates action outcomes and writes the audit trail.",
        "model": None,
        "provider": None,
        "decision_kind": DecisionKind.deterministic,
    },
}


def _ensure_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt


def _build_activity(act: AgentActivity) -> AgentActivityOut:
    try:
        agent_id = AgentId(act.agent_id)
    except ValueError:
        agent_id = AgentId.revenue_detective
    try:
        outcome = ActivityOutcome(act.outcome)
    except ValueError:
        outcome = ActivityOutcome.pending

    inp = act.input_summary or {}
    out = act.output_summary or {}
    meta = act.model_metadata

    input_summary = ActivityInputSummaryOut(
        case_id=act.case_id or "",
        transaction_id=act.transaction_id or "",
        failure_category=inp.get("failure_category"),
        amount_paise=inp.get("amount_paise"),
        context_fields=[],
    )
    dk = _AGENT_META.get(act.agent_id, {}).get("decision_kind", DecisionKind.deterministic)
    output_summary = ActivityOutputSummaryOut(
        decision_label=out.get("root_cause") or out.get("decision") or "Processed",
        decision_kind=dk,
        confidence=out.get("ml_probability") or out.get("confidence"),
        evidence_points=out.get("evidence_points", []),
        validation_status=ValidationStatus.passed if outcome == ActivityOutcome.success else ValidationStatus.unvalidated,
        validation_detail=None,
    )
    model_metadata = None
    if meta:
        model_metadata = ModelMetadataOut(
            model=meta.get("model", ""),
            provider=meta.get("provider", ""),
            prompt_tokens=meta.get("tokens_in"),
            completion_tokens=meta.get("tokens_out"),
            latency_ms=meta.get("latency_ms"),
        )
    return AgentActivityOut(
        id=act.id,
        agent_id=agent_id,
        agent_name=act.agent_name,
        case_id=act.case_id or "",
        transaction_id=act.transaction_id or "",
        task=act.task,
        outcome=outcome,
        duration_ms=act.duration_ms,
        started_at=_ensure_utc(act.started_at),
        input_summary=input_summary,
        output_summary=output_summary,
        model_metadata=model_metadata,
        data_source=act.data_source,
    )


def get_agents_page(
    db: Session, merchant_id: str, q: AgentActivityQuery
) -> AgentsPageOut:
    # Static definitions.
    definitions = [
        AgentDefinitionOut(
            id=AgentId(agent_id),
            name=name,
            role=_AGENT_META[agent_id]["role"],
            description=_AGENT_META[agent_id]["description"],
            model=_AGENT_META[agent_id].get("model"),
            provider=_AGENT_META[agent_id].get("provider"),
            decision_kind=_AGENT_META[agent_id]["decision_kind"],
        )
        for agent_id, name, _ in AGENT_DEFINITIONS
    ]

    # Per-agent states from DB.
    states: list[AgentStateOut] = []
    for agent_id, name, _ in AGENT_DEFINITIONS:
        rows = db.query(AgentActivity).filter_by(
            merchant_id=merchant_id, agent_id=agent_id
        ).all()
        processed = len(rows)
        successes = sum(1 for r in rows if r.outcome == "success")
        failures = sum(1 for r in rows if r.outcome == "failed")
        avg_ms = int(sum(r.duration_ms for r in rows) / processed) if processed else 0
        last_run = max((_ensure_utc(r.started_at) for r in rows), default=None)
        states.append(AgentStateOut(
            id=AgentId(agent_id),
            status=AgentStatus.idle,
            last_run_at=last_run,
            processed_cases=processed,
            success_count=successes,
            failure_count=failures,
            avg_duration_ms=avg_ms,
        ))

    # Activity list.
    act_query = db.query(AgentActivity).filter(AgentActivity.merchant_id == merchant_id)
    if q.agent_id:
        act_query = act_query.filter(AgentActivity.agent_id == q.agent_id.value)
    if q.outcome:
        act_query = act_query.filter(AgentActivity.outcome == q.outcome.value)
    act_query = act_query.order_by(AgentActivity.started_at.desc())
    total = act_query.count()
    rows = act_query.offset((q.page - 1) * q.page_size).limit(q.page_size).all()
    items = [_build_activity(a) for a in rows]
    page = Paginated.build(items=items, total=total, page=q.page, page_size=q.page_size)

    return AgentsPageOut(definitions=definitions, states=states, activity=page)
