"use client";

import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { DataCard } from "@/components/ui/data-card";
import { SectionState } from "@/components/dashboard/section-state";
import { Skeleton } from "@/components/ui/skeleton";
import { formatINRCompact } from "@/lib/format";
import type { DashboardData } from "@/types/dashboard";

interface ChartSectionProps {
  data: DashboardData | null;
  loading: boolean;
  error: Error | null;
  onRetry: () => void;
  className?: string;
}

const tooltipStyle = {
  background: "var(--color-popover)",
  border: "1px solid var(--color-border)",
  borderRadius: "0.5rem",
  fontSize: "0.75rem",
  color: "var(--color-popover-foreground)",
} as const;

export function RecoveryTrendChart({
  data,
  loading,
  error,
  onRetry,
  className,
}: ChartSectionProps) {
  const trend = data?.trend ?? [];
  const empty =
    !loading && !error && trend.every((p) => p.atRiskPaise === 0 && p.recoveredPaise === 0);

  return (
    <DataCard
      title="Revenue recovery trend"
      description="Monthly revenue at risk vs verified recovered (captured payments)."
      className={className}
    >
      <SectionState
        loading={loading}
        error={error}
        empty={empty}
        onRetry={onRetry}
        emptyTitle="No recoveries in range"
        emptyDescription="Pick a wider date range."
        skeleton={
          <div className="h-72 w-full">
            <Skeleton className="h-full w-full" />
          </div>
        }
      >
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={trend} margin={{ top: 8, right: 12, bottom: 0, left: 4 }}>
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="var(--color-border)"
                vertical={false}
              />
              <XAxis
                dataKey="period"
                tickLine={false}
                axisLine={false}
                tick={{ fill: "var(--color-muted-foreground)", fontSize: 12 }}
              />
              <YAxis
                tickLine={false}
                axisLine={false}
                width={64}
                tick={{ fill: "var(--color-muted-foreground)", fontSize: 12 }}
                tickFormatter={(v) => formatINRCompact(Number(v))}
              />
              <Tooltip
                formatter={(value, name) => [formatINRCompact(Number(value)), name]}
                contentStyle={tooltipStyle}
                labelStyle={{ color: "var(--color-muted-foreground)", marginBottom: "0.25rem" }}
                itemStyle={{ padding: "0.125rem 0" }}
              />
              <Legend wrapperStyle={{ fontSize: "0.75rem", paddingTop: "0.5rem" }} />
              <Line
                type="monotone"
                dataKey="atRiskPaise"
                name="Revenue at risk"
                stroke="var(--color-status-failed)"
                strokeWidth={2}
                dot={false}
              />
              <Line
                type="monotone"
                dataKey="recoveredPaise"
                name="Verified recovered"
                stroke="var(--color-status-recovered)"
                strokeWidth={2}
                dot={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </SectionState>
    </DataCard>
  );
}
