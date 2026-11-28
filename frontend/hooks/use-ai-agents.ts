"use client";

import * as React from "react";
import { DEMO_MODE } from "@/lib/api-client";
import { fetchAgents } from "@/lib/api-services/agents-api";
import {
  getAgentStates,
  getAgentActivities,
} from "@/services/ai-agents-demo-data";
import type {
  AgentActivity,
  AgentActivityFilters,
  AgentState,
} from "@/types/ai-agents";

const DEFAULT_FILTERS: AgentActivityFilters = { agentId: "all", outcome: "all" };
const PAGE_SIZE = 50;

export function useAiAgents() {
  const [states,     setStates]     = React.useState<AgentState[]>([]);
  const [activities, setActivities] = React.useState<AgentActivity[]>([]);
  const [loading,    setLoading]    = React.useState(true);
  const [error,      setError]      = React.useState<Error | null>(null);
  const [filters,    setFilters]    = React.useState<AgentActivityFilters>(DEFAULT_FILTERS);
  const [page,       setPage]       = React.useState(1);
  const [liveTotal,  setLiveTotal]  = React.useState(0);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (DEMO_MODE) {
        const [s, a] = await Promise.all([getAgentStates(), getAgentActivities()]);
        setStates(s);
        setActivities(a);
      } else {
        const res = await fetchAgents(filters, page, PAGE_SIZE);
        setStates(res.states);
        setActivities(res.activity.items);
        setLiveTotal(res.activity.total);
      }
    } catch (e) {
      setError(e instanceof Error ? e : new Error("Failed to load agent data"));
    } finally {
      setLoading(false);
    }
  }, [filters, page]);

  React.useEffect(() => { load(); }, [load]);

  // Demo mode: client-side filter
  const filtered = React.useMemo(() => {
    if (!DEMO_MODE) return activities;
    return activities.filter((a) => {
      if (filters.agentId !== "all" && a.agentId !== filters.agentId) return false;
      if (filters.outcome !== "all" && a.outcome !== filters.outcome) return false;
      return true;
    });
  }, [activities, filters]);

  return {
    states,
    filtered,
    total: DEMO_MODE ? filtered.length : liveTotal,
    loading,
    error,
    filters,
    setFilters,
    page,
    setPage,
    refetch: load,
  };
}
