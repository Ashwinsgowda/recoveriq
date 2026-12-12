"use client";

import * as React from "react";
import { RefreshCw } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { DataCard } from "@/components/ui/data-card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AgentCards } from "@/components/ai-agents/agent-cards";
import { MlBenchmarkPanel } from "@/components/ai-agents/ml-benchmark-panel";
import { ActivityTimeline } from "@/components/ai-agents/activity-timeline";
import { ActivityDetailPanel } from "@/components/ai-agents/activity-detail-panel";
import { useAiAgents } from "@/hooks/use-ai-agents";
import { DEMO_MODE } from "@/lib/api-client";
import type { AgentActivity } from "@/types/ai-agents";

export function AiAgentsPage() {
  const {
    states, filtered, loading, error,
    filters, setFilters, refetch,
  } = useAiAgents();

  const [selected, setSelected] = React.useState<AgentActivity | null>(null);

  return (
    <div className="space-y-8">
      <PageHeader
        title="AI Agents"
        description="Monitor the five RecoverIQ agents and their activity."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {DEMO_MODE && (
              <Badge className="border-status-pending/30 bg-status-pending/10 text-status-pending">
                <span className="size-1.5 rounded-full bg-status-pending" />
                Demo data
              </Badge>
            )}
            <Button variant="outline" size="sm" onClick={refetch}>
              <RefreshCw className="size-4" /> Refresh
            </Button>
          </div>
        }
      />

      {/* Agent status cards */}
      <section>
        <h2 className="mb-4 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          Agent status
        </h2>
        <AgentCards states={states} loading={loading} />
      </section>

      {/* ML Engineering Lab: Multi-model benchmark, Cost Curve, SHAP & Failure Analysis */}
      <MlBenchmarkPanel />

      {/* Activity timeline */}
      <DataCard
        title="Activity timeline"
        description="Recent agent events — click any row to inspect input, output and evidence."
      >
        <ActivityTimeline
          activities={filtered}
          loading={loading}
          error={error}
          filters={filters}
          setFilters={setFilters}
          onSelect={setSelected}
        />
      </DataCard>

      <ActivityDetailPanel
        activity={selected}
        open={selected !== null}
        onOpenChange={(o) => { if (!o) setSelected(null); }}
      />
    </div>
  );
}
