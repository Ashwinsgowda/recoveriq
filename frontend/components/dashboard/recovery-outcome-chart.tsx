"use client";

import {
  Bar,
  BarChart,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { DataCard } from "@/components/ui/data-card";
import { SectionState } from "@/components/dashboard/section-state";
import { Skeleton } from "@/components/ui/skeleton";
import { formatINRCompact } from "@/lib/format";
import type { DashboardData, RecoveryOutcome } from "@/types/dashboard";

interface ChartSectionProps {
  data: DashboardData | null;
  loading: boolean;
  error: Error | null;
  onRetry: () => void;
  className?: string;
}

const outcomeColors: Record<RecoveryOutcome, string> = {
  recovered: "var(--color-status-recovered)",
  in_progress: "var(--color-status-pending)",
  failed_final: "var(--color-status-failed)",
  written_off: "var(--color-muted-foreground)",
};

const tooltipStyle = {
  background: "var(--color-popover)",
  border: "1px solid var(--color-border)",
  borderRadius: "0.5rem",
  fontSize: "0.75rem",
  color: "var(--color-popover-foreground)",
} as const;

export function RecoveryOutcomeChart({
  data,
  loading,
  error,
  onRetry,
  className,
}: ChartSectionProps) {
  const outcomes = data?.recoveryOutcome ?? [];
  const empty = !loading && !error && outcomes.length === 0;

  return (
    <DataCard
      title="Recovery outcome breakdown"
      description="Where failed payments ended up."
      className={className}
    >
      <SectionState
        loading={loading}
        error={error}
        empty={empty}
        onRetry={onRetry}
        emptyTitle="No failed payments in range"
        emptyDescription="Pick a wider date range."
        skeleton={
          <div className="h-56 w-full">
            <Skeleton className="h-full w-full" />
          </div>
        }
      >
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={outcomes}
              layout="vertical"
              margin={{ top: 0, right: 12, bottom: 0, left: 8 }}
            >
              <XAxis
                type="number"
                tickLine={false}
                axisLine={false}
                tick={{ fill: "var(--color-muted-foreground)", fontSize: 12 }}
                tickFormatter={(v) => formatINRCompact(Number(v))}
              />
              <YAxis
                type="category"
                dataKey="label"
                tickLine={false}
                axisLine={false}
                width={108}
                tick={{ fill: "var(--color-muted-foreground)", fontSize: 12 }}
              />
              <Tooltip
                formatter={(value, name) => [formatINRCompact(Number(value)), name]}
                contentStyle={tooltipStyle}
                cursor={{ fill: "var(--color-muted)", opacity: 0.4 }}
              />
              <Bar dataKey="valuePaise" radius={4} barSize={22}>
                {outcomes.map((o) => (
                  <Cell key={o.outcome} fill={outcomeColors[o.outcome]} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </SectionState>
    </DataCard>
  );
}
