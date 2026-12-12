"use client";

import { motion } from "framer-motion";
import { X } from "lucide-react";
import { EASE_OUT_EXPO } from "@/components/motion/primitives";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { OutcomeBadge } from "@/components/ai-agents/outcome-badge";
import { DecisionKindChip } from "@/components/ai-agents/decision-kind-chip";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { AGENT_DEFINITIONS } from "@/services/ai-agents-demo-data";
import type {
  AgentActivity,
  AgentActivityFilters,
  ActivityOutcome,
} from "@/types/ai-agents";

const OUTCOMES: { value: ActivityOutcome | "all"; label: string }[] = [
  { value: "all",     label: "All outcomes" },
  { value: "success", label: "Success" },
  { value: "partial", label: "Partial" },
  { value: "skipped", label: "Skipped" },
  { value: "failed",  label: "Failed" },
  { value: "pending", label: "Pending" },
];

function durationLabel(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

interface Props {
  activities: AgentActivity[];
  loading: boolean;
  error: Error | null;
  filters: AgentActivityFilters;
  setFilters: (f: AgentActivityFilters) => void;
  onSelect: (a: AgentActivity) => void;
}

const DEFAULTS: AgentActivityFilters = { agentId: "all", outcome: "all" };
const isDirty = (f: AgentActivityFilters) => f.agentId !== "all" || f.outcome !== "all";

export function ActivityTimeline({
  activities, loading, error, filters, setFilters, onSelect,
}: Props) {
  const set = <K extends keyof AgentActivityFilters>(k: K, v: AgentActivityFilters[K]) =>
    setFilters({ ...filters, [k]: v });

  return (
    <div className="space-y-4">
      {/* Filter bar */}
      <div className="flex flex-wrap items-center gap-2">
        <Select
          value={filters.agentId}
          onChange={(e) => set("agentId", e.target.value as AgentActivityFilters["agentId"])}
        >
          <option value="all">All agents</option>
          {AGENT_DEFINITIONS.map((d) => (
            <option key={d.id} value={d.id}>{d.name}</option>
          ))}
        </Select>

        <Select
          value={filters.outcome}
          onChange={(e) => set("outcome", e.target.value as AgentActivityFilters["outcome"])}
        >
          {OUTCOMES.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </Select>

        {isDirty(filters) && (
          <Button variant="ghost" size="sm" onClick={() => setFilters(DEFAULTS)}>
            <X className="size-3.5" /> Clear
          </Button>
        )}

        <span className="ml-auto text-xs text-muted-foreground">
          {activities.length} event{activities.length !== 1 ? "s" : ""}
        </span>
      </div>

      {/* Timeline */}
      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-16 w-full rounded-lg" />
          ))}
        </div>
      ) : error ? (
        <p className="text-sm text-status-failed">{error.message}</p>
      ) : activities.length === 0 ? (
        <p className="text-sm text-muted-foreground">No activity events match your filters.</p>
      ) : (
        <ol className="space-y-2">
          {activities.map((act, i) => (
            <motion.li
              key={act.id}
              initial={{ opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, delay: Math.min(i * 0.025, 0.22), ease: EASE_OUT_EXPO }}
            >
              <button
                type="button"
                onClick={() => onSelect(act)}
                className={cn(
                  "w-full rounded-lg border bg-card px-4 py-3 text-left transition-all duration-150",
                  "hover:border-primary/40 hover:bg-muted/40 hover:shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                )}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-sm">{act.agentName}</span>
                      <OutcomeBadge outcome={act.outcome} />
                      <DecisionKindChip kind={act.outputSummary.decisionKind} />
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {act.task}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {act.caseId} · {act.transactionId}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-xs text-muted-foreground">{formatDateTime(act.startedAt)}</p>
                    <p className="text-xs text-muted-foreground tabular-nums">{durationLabel(act.durationMs)}</p>
                  </div>
                </div>
                <p className="mt-1.5 text-xs font-medium">
                  {act.outputSummary.decisionLabel}
                </p>
              </button>
            </motion.li>
          ))}
        </ol>
      )}
    </div>
  );
}
