"""GET /api/agents — full agents page (definitions, states, activity)"""
from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.schemas.agent import AgentActivityQuery, AgentId, AgentsPageOut, ActivityOutcome
from app.services.agent_service import get_agents_page
from app.services.auth_service import AuthContext, require_role
from app.services.merchant_service import get_demo_merchant

router = APIRouter(prefix="/api", tags=["AI Agents"])


@router.get("/agents", response_model=AgentsPageOut,
            response_model_by_alias=True, summary="AI Agents status and activity")
def agents(
    agent_id: AgentId | None = Query(default=None, alias="agentId"),
    outcome: ActivityOutcome | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100, alias="pageSize"),
    _auth: AuthContext = Depends(require_role("viewer")),
    db: Session = Depends(get_db),
) -> AgentsPageOut:
    merchant = get_demo_merchant(db)
    q = AgentActivityQuery(agent_id=agent_id, outcome=outcome,
                           page=page, page_size=page_size)
    return get_agents_page(db, merchant.id, q)
