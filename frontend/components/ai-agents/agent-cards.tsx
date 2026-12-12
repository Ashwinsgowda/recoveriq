"use client";

import { motion } from "framer-motion";
import { Bot, BarChart2, ShieldCheck } from "lucide-react";
import { AnimatedNumber, EASE_OUT_EXPO } from "@/components/motion/primitives";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AgentStatusBadge } from "@/components/ai-agents/agent-status-badge";
import { DecisionKindChip } from "@/components/ai-agents/decision-kind-chip";
import { Skeleton } from "@/components/ui/skeleton";
import { formatRelative, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { AGENT_DEFINITIONS } from "@/services/ai-agents-demo-data";
import type { AgentState } from "@/types/ai-agents";

function AgentIcon({ kind }: { kind: "llm_reasoning" | "ml_prediction" | "deterministic" }) {
  const MAP = {
    llm_reasoning: Bot,
    ml_prediction: BarChart2,
    deterministic: ShieldCheck,
  };
  const Icon = MAP[kind];
  return (
    <span className={cn(
      "flex size-9 items-center justify-center rounded-lg",
      kind === "llm_reasoning" ? "bg-primary/15 text-primary" :
      kind === "ml_prediction" ? "bg-blue-500/15 text-blue-600" :
      "bg-status-pending/15 text-status-pending"
    )}>
      <Icon className="size-4" />
    </span>
  );
}

function StatCell({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-sm font-semibold tabular-nums">{value}</p>
    </div>
  );
}

function durationLabel(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

interface Props {
  states: AgentState[];
  loading: boolean;
}

export function AgentCards({ states, loading }: Props) {
  if (loading) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-44 w-full rounded-xl" />
        ))}
      </div>
    );
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {AGENT_DEFINITIONS.map((def, idx) => {
        const state = states.find((s) => s.id === def.id);
        if (!state) return null;
        const successRate = state.processedCases > 0
          ? Math.round((state.successCount / state.processedCases) * 100)
          : 0;
        const isRunning = state.status === "running";

        return (
          <motion.div
            key={def.id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: idx * 0.05, ease: EASE_OUT_EXPO }}
          >
            <Card
              className={cn(
                "h-full gap-3 py-0 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md",
                isRunning
                  ? "border-status-recovered/30 hover:border-status-recovered/50"
                  : "hover:border-primary/30"
              )}
            >
              <CardHeader className="flex-row items-start justify-between gap-3 pt-5">
                <div className="flex items-start gap-3">
                  <AgentIcon kind={def.decisionKind} />
                  <div>
                    <CardTitle className="text-base">{def.name}</CardTitle>
                    <p className="text-xs text-muted-foreground">{def.role}</p>
                  </div>
                </div>
                <AgentStatusBadge status={state.status} />
              </CardHeader>

              <CardContent className="pb-5 space-y-4">
                <p className="text-xs text-muted-foreground leading-relaxed">{def.description}</p>

                <div className="flex flex-wrap gap-4">
                  <StatCell
                    label="Processed"
                    value={formatNumber(state.processedCases)}
                  />
                  <div>
                    <p className="text-xs text-muted-foreground">Success rate</p>
                    <p className="text-sm font-semibold tabular-nums">
                      <AnimatedNumber value={successRate} formatter={(n) => `${Math.round(n)}%`} />
                    </p>
                  </div>
                  <StatCell label="Avg duration" value={durationLabel(state.avgDurationMs)} />
                  <StatCell
                    label="Last run"
                    value={state.lastRunAt ? formatRelative(state.lastRunAt) : "Never"}
                  />
                </div>

                <DecisionKindChip kind={def.decisionKind} />

                {def.model && (
                  <p className="text-xs text-muted-foreground">
                    {def.model} · {def.provider}
                  </p>
                )}
              </CardContent>
            </Card>
          </motion.div>
        );
      })}
    </div>
  );
}
