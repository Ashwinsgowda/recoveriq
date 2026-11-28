import { apiGet, type PaginatedResponse } from "@/lib/api-client";
import type {
  AgentActivity,
  AgentActivityFilters,
  AgentDefinition,
  AgentState,
} from "@/types/ai-agents";

export interface AgentsPageResponse {
  definitions: AgentDefinition[];
  states: AgentState[];
  activity: PaginatedResponse<AgentActivity>;
}

export function fetchAgents(
  filters: AgentActivityFilters,
  page: number,
  pageSize: number,
): Promise<AgentsPageResponse> {
  return apiGet<AgentsPageResponse>("/api/agents", {
    agentId: filters.agentId !== "all" ? filters.agentId : undefined,
    outcome: filters.outcome !== "all" ? filters.outcome : undefined,
    page,
    pageSize,
  });
}
