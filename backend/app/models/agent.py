"""
AgentActivity — monitoring record for each AI agent run.
Private chain-of-thought is never stored; only concise summaries and evidence.
"""
from __future__ import annotations

from datetime import datetime

from sqlalchemy import (
    BigInteger, DateTime, ForeignKey,
    Index, Integer, JSON, String,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, _utcnow, new_uuid


class AgentActivity(Base):
    __tablename__ = "agent_activities"
    __table_args__ = (
        Index("ix_agent_activities_merchant_id", "merchant_id"),
        Index("ix_agent_activities_agent_started", "agent_id", "started_at"),
        Index("ix_agent_activities_case_id", "case_id"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    merchant_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("merchants.id", ondelete="CASCADE"), nullable=False
    )
    # revenue_detective | root_cause_analyst | recovery_strategist | recovery_executor | recovery_auditor
    agent_id: Mapped[str] = mapped_column(String(64), nullable=False)
    agent_name: Mapped[str] = mapped_column(String(128), nullable=False)

    # Reference IDs — stored as strings, not FK-constrained (agent may reference
    # cases that do not yet exist in this DB in future phases).
    case_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    transaction_id: Mapped[str | None] = mapped_column(String(36), nullable=True)

    task: Mapped[str] = mapped_column(String(255), nullable=False)
    # success | partial | skipped | failed | pending
    outcome: Mapped[str] = mapped_column(String(32), nullable=False, default="pending")

    duration_ms: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)

    # Concise structured summaries — no raw chain-of-thought stored.
    input_summary: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    output_summary: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)

    # Optional model metadata (model name, token counts, latency).
    # Only present for LLM agents.
    model_metadata: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    # demo | live
    data_source: Mapped[str] = mapped_column(String(32), default="demo", nullable=False)

    merchant: Mapped = relationship("Merchant", back_populates="agent_activities")
