"use client";

import {
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
} from "recharts";
import { DataCard } from "@/components/ui/data-card";
import { SectionState } from "@/components/dashboard/section-state";
import { Skeleton } from "@/components/ui/skeleton";
import { formatINRCompact, formatNumber } from "@/lib/format";
import type { DashboardData } from "@/types/dashboard";

interface ChartSectionProps {
  data: DashboardData | null;
  loading: boolean;
  error: Error | null;
  onRetry: () => void;
  className?: string;
}

const COLORS = [
  "var(--color-status-failed)",
  "var(--color-status-pending)",
  "var(--color-chart-2)",
  "var(--color-chart-4)",
  "var(--color-chart-5)",
  "var(--color-muted-foreground)",
];

const tooltipStyle = {
  background: "var(--color-popover)",
  border: "1px solid var(--color-border)",
  borderRadius: "0.5rem",
  fontSize: "0.75rem",
  color: "var(--color-popover-foreground)",
} as const;

export function FailureDistributionChart({
  data,
  loading,
  error,
  onRetry,
  className,
}: ChartSectionProps) {
  const dist = data?.failureDistribution ?? [];
  const empty = !loading && !error && dist.length === 0;
  const total = dist.reduce((sum, d) => sum + d.valuePaise, 0);

  return (
    <DataCard
      title="Payment failure distribution"
      description="Failed payment value by reason."
      className={className}
    >
      <SectionState
        loading={loading}
        error={error}
        empty={empty}
        onRetry={onRetry}
        emptyTitle="No failures in range"
        emptyDescription="Pick a wider date range."
        skeleton={
          <div className="h-64 w-full">
            <Skeleton className="h-full w-full" />
          </div>
        }
      >
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={dist}
                dataKey="valuePaise"
                nameKey="label"
                innerRadius={55}
                outerRadius={85}
                paddingAngle={2}
                stroke="var(--color-background)"
                strokeWidth={2}
              >
                {dist.map((d, i) => (
                  <Cell key={d.reason} fill={COLORS[i % COLORS.length]} />
                ))}
              </Pie>
              <Tooltip
                formatter={(value, name) => [formatINRCompact(Number(value)), name]}
                contentStyle={tooltipStyle}
              />
              <Legend wrapperStyle={{ fontSize: "0.7rem" }} />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <p className="mt-3 text-center text-xs text-muted-foreground">
          Total failed value{" "}
          <span className="font-medium text-foreground">
            {formatINRCompact(total)}
          </span>{" "}
          across {formatNumber(dist.length)} reasons
        </p>
      </SectionState>
    </DataCard>
  );
}
