"""
Generate agent activity records for each AI agent.
No chain-of-thought is stored — only concise summaries and evidence.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.models.agent import AgentActivity
from app.models.recovery import RecoveryCase
from seed.prng import PRNG
from seed.reference import (
    AGENT_DEFINITIONS,
    EVIDENCE,
    RECOMMENDED_ACTIONS,
    ROOT_CAUSES,
)

_OUTCOMES = ["success", "success", "success", "partial", "failed"]


def seed_agents(
    db: Session, rng: PRNG, merchant_id: str, cases: list[RecoveryCase]
) -> list[AgentActivity]:
    # Idempotency.
    if db.query(AgentActivity).filter_by(merchant_id=merchant_id).count() > 0:
        return db.query(AgentActivity).filter_by(merchant_id=merchant_id).all()

    activities: list[AgentActivity] = []

    # Only create activities for a subset of cases (keeps count ~400).
    analysed_cases = rng.sample(cases, min(len(cases), 120))

    for case in analysed_cases:
        t = case.created_at

        for agent_id, agent_name, decision_kind in AGENT_DEFINITIONS:
            outcome = rng.pick(_OUTCOMES)
            duration_ms = rng.int(80, 3500)
            fc = case.failure_category

            if decision_kind == "llm_reasoning":
                input_sum = {
                    "case_id": case.id,
                    "failure_category": fc,
                    "amount_paise": case.amount_paise,
                    "data_source": "demo",
                }
                output_sum = {
                    "root_cause": ROOT_CAUSES.get(fc, "Unknown."),
                    "confidence": case.ml_probability,
                    "evidence_points": EVIDENCE.get(fc, [])[:2],
                    "chain_of_thought_exposed": False,
                    "data_source": "demo",
                }
                model_meta = {
                    "model": "gpt-4o-mini",
                    "provider": "openai",
                    "tokens_in": rng.int(400, 800),
                    "tokens_out": rng.int(100, 300),
                    "latency_ms": duration_ms,
                }
            elif decision_kind == "ml_prediction":
                input_sum = {
                    "case_id": case.id,
                    "features": ["payment_method", "failure_category", "amount_bucket", "customer_history"],
                    "data_source": "demo",
                }
                output_sum = {
                    "ml_probability": case.ml_probability,
                    "recommended_action": RECOMMENDED_ACTIONS.get(fc, "retry_charge"),
                    "model_version": "v1.2.0",
                    "data_source": "demo",
                }
                model_meta = {
                    "model": "gradient_boost_v1",
                    "provider": "internal",
                    "latency_ms": duration_ms,
                }
            else:  # deterministic
                input_sum = {
                    "case_id": case.id,
                    "policy_version": "2024-Q4",
                    "data_source": "demo",
                }
                output_sum = {
                    "decision": "approved" if case.ml_probability >= 60 else "rejected",
                    "rule_applied": "policy_v2024q4_auto_approve",
                    "data_source": "demo",
                }
                model_meta = None

            activity = AgentActivity(
                merchant_id=merchant_id,
                agent_id=agent_id,
                agent_name=agent_name,
                case_id=case.id,
                transaction_id=case.transaction_id,
                task=_task_label(agent_id, fc),
                outcome=outcome,
                duration_ms=duration_ms,
                started_at=t,
                input_summary=input_sum,
                output_summary=output_sum,
                model_metadata=model_meta,
                data_source="demo",
            )
            db.add(activity)
            activities.append(activity)

            t += timedelta(seconds=rng.int(2, 20))

    db.flush()
    return activities


def _task_label(agent_id: str, failure_category: str) -> str:
    labels: dict[str, str] = {
        "revenue_detective": f"Detect and flag recovery opportunity — {failure_category}",
        "root_cause_analyst": f"Analyse root cause of {failure_category} failure",
        "recovery_strategist": f"Select recovery strategy for {failure_category}",
        "recovery_executor": "Execute approved recovery action",
        "recovery_auditor": "Audit recovery action and outcome",
    }
    return labels.get(agent_id, "Process recovery case")
