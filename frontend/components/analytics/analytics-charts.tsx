"use client";

import {
  BarChart, Bar, LineChart, Line,
  XAxis, YAxis, CartesianGrid, Tooltip,
  Legend, ResponsiveContainer, Cell,
} from "recharts";

type RV = number | string | (number | string)[];
import { DataCard } from "@/components/ui/data-card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatINRCompact, formatPercent } from "@/lib/format";
import type { AnalyticsData } from "@/types/analytics";

const COLORS = {
  baseline:  "#71717a",
  recoveriq: "#10b981",
  method: ["#10b981", "#0ea5e9", "#f59e0b", "#6366f1", "#ec4899"],
};

const tooltipStyle = {
  background: "var(--color-popover)",
  border: "1px solid var(--color-border)",
  borderRadius: "0.5rem",
  fontSize: "0.75rem",
  color: "var(--color-foreground)",
};

interface Props {
  data: AnalyticsData;
  loading: boolean;
}

function ChartSkeleton() {
  return <Skeleton className="h-56 w-full" />;
}

export function RecoveryRateChart({ data, loading }: Props) {
  if (loading) return <ChartSkeleton />;
  return (
    <ResponsiveContainer width="100%" height={220}>
      <LineChart data={data.recoveryRateTimeline} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
        <XAxis dataKey="period" tick={{ fontSize: 11 }} stroke="var(--color-border)" />
        <YAxis tickFormatter={(v) => `${v}%`} tick={{ fontSize: 11 }} stroke="var(--color-border)" width={42} />
        <Tooltip
          contentStyle={tooltipStyle}
          formatter={((v: RV) => [`${Number(v).toFixed(1)}%`]) as never}
        />
        <Legend wrapperStyle={{ fontSize: "0.75rem" }} />
        <Line type="monotone" dataKey="baselineRate"  name="Baseline"   stroke={COLORS.baseline}  strokeWidth={2} dot={false} />
        <Line type="monotone" dataKey="recoveriqRate" name="RecoverIQ"  stroke={COLORS.recoveriq} strokeWidth={2} dot={{ r: 3 }} />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function CategoryChart({ data, loading }: Props) {
  if (loading) return <ChartSkeleton />;
  const chartData = data.categoryBreakdown.map((c) => ({
    name:      c.category,
    Baseline:  c.baselinePaise  / 100,
    RecoverIQ: c.recoveriqPaise / 100,
  }));
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={chartData} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
        <XAxis dataKey="name" tick={{ fontSize: 10 }} stroke="var(--color-border)" />
        <YAxis tickFormatter={(v) => formatINRCompact(v * 100)} tick={{ fontSize: 11 }} stroke="var(--color-border)" width={56} />
        <Tooltip
          contentStyle={tooltipStyle}
          formatter={((v: RV) => [formatINRCompact(Number(v) * 100)]) as never}
        />
        <Legend wrapperStyle={{ fontSize: "0.75rem" }} />
        <Bar dataKey="Baseline"  fill={COLORS.baseline}  radius={[3, 3, 0, 0]} />
        <Bar dataKey="RecoverIQ" fill={COLORS.recoveriq} radius={[3, 3, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function MethodChart({ data, loading }: Props) {
  if (loading) return <ChartSkeleton />;
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={data.methodBreakdown} margin={{ top: 4, right: 8, bottom: 0, left: 0 }} layout="vertical">
        <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" horizontal={false} />
        <XAxis type="number" tickFormatter={(v) => `${v}%`} tick={{ fontSize: 11 }} stroke="var(--color-border)" domain={[0, 50]} />
        <YAxis type="category" dataKey="method" tick={{ fontSize: 11 }} stroke="var(--color-border)" width={72} />
        <Tooltip
          contentStyle={tooltipStyle}
          formatter={((v: RV, _name: RV, entry: { payload?: { sampleSize?: number } }) => [
            `${Number(v).toFixed(1)}% (n=${entry.payload?.sampleSize ?? "?"})`,
            "Recovery rate",
          ]) as never}
        />
        <Bar dataKey="recoveriqRate" name="RecoverIQ recovery rate" radius={[0, 3, 3, 0]}>
          {data.methodBreakdown.map((_, i) => (
            <Cell key={i} fill={COLORS.method[i % COLORS.method.length]} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function BaselineComparisonChart({ data, loading }: Props) {
  if (loading) return <ChartSkeleton />;
  const { baseline: b, recoveriq: r } = data.comparison;
  const chartData = [
    { name: "Recovery rate",        Baseline: b.grossRecoveryRate,       RecoverIQ: r.grossRecoveryRate,       unit: "%" },
    { name: "False retry rate",     Baseline: b.falseRetryRate,           RecoverIQ: r.falseRetryRate,           unit: "%" },
    { name: "Time to recovery (h)", Baseline: b.avgTimeToRecoveryHours,  RecoverIQ: r.avgTimeToRecoveryHours,  unit: "h" },
  ];
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={chartData} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
        <XAxis dataKey="name" tick={{ fontSize: 10 }} stroke="var(--color-border)" />
        <YAxis tick={{ fontSize: 11 }} stroke="var(--color-border)" width={36} />
        <Tooltip
          contentStyle={tooltipStyle}
          formatter={((v: RV, name: RV, entry: { payload?: { unit?: string } }) =>
            [`${Number(v).toFixed(1)}${entry.payload?.unit ?? ""}`, String(name)]) as never}
        />
        <Legend wrapperStyle={{ fontSize: "0.75rem" }} />
        <Bar dataKey="Baseline"  fill={COLORS.baseline}  radius={[3, 3, 0, 0]} />
        <Bar dataKey="RecoverIQ" fill={COLORS.recoveriq} radius={[3, 3, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}
