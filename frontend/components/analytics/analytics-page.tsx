"use client";

import * as React from "react";
import { RefreshCw } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { DataCard } from "@/components/ui/data-card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/error-state";
import { ExperimentConfigBar } from "@/components/analytics/experiment-config";
import { SimulationBanner } from "@/components/analytics/simulation-banner";
import { ComparisonTable } from "@/components/analytics/comparison-table";
import {
  RecoveryRateChart,
  CategoryChart,
  MethodChart,
  BaselineComparisonChart,
} from "@/components/analytics/analytics-charts";
import { useAnalytics } from "@/hooks/use-analytics";
import { DEMO_MODE } from "@/lib/api-client";
import { formatINRCompact, formatPercent } from "@/lib/format";
import { AnimatedNumber, MotionSection } from "@/components/motion/primitives";
import { cn } from "@/lib/utils";

function HeroMetric({
  label, value, sub, highlight,
}: {
  label: string; value: React.ReactNode; sub?: string; highlight?: boolean;
}) {
  return (
    <div className={cn(
      "rounded-xl border p-4 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-sm",
      highlight && "border-status-recovered/30 bg-status-recovered/5"
    )}>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn(
        "mt-1 text-2xl font-semibold tabular-nums",
        highlight && "text-status-recovered"
      )}>{value}</p>
      {sub && <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>}
    </div>
  );
}

export function AnalyticsPage() {
  const { data, loading, error, config, setConfig, refetch } = useAnalytics();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Analytics"
        description="Baseline versus RecoverIQ comparison. All calculations are backend-owned."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {DEMO_MODE && (
              <Badge className="border-status-pending/30 bg-status-pending/10 text-status-pending">
                <span className="size-1.5 rounded-full bg-status-pending" />
                Demo simulation
              </Badge>
            )}
            <Button variant="outline" size="sm" onClick={refetch} disabled={loading}>
              <RefreshCw className="size-4" /> Refresh
            </Button>
          </div>
        }
      />

      {/* Experiment config */}
      <ExperimentConfigBar config={config} setConfig={setConfig} loading={loading} />

      {/* Error state */}
      {error && !loading && (
        <ErrorState
          title="Failed to load analytics"
          description={error.message}
          action={
            <button
              type="button"
              onClick={refetch}
              className="text-sm font-medium text-primary hover:underline"
            >
              Retry
            </button>
          }
        />
      )}

      {/* Simulation banner */}
      {data && !loading && (
        <SimulationBanner
          status={data.comparison.status}
          sampleSize={data.comparison.sampleSize}
          computedAt={data.comparison.computedAt}
          assumptions={data.comparison.assumptions}
        />
      )}

      {/* Hero metrics — incremental lift */}
      {loading ? (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
      ) : data ? (
        <MotionSection className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <HeroMetric
            label="Incremental verified recovered"
            value={<AnimatedNumber value={data.comparison.incremental.incrementalRecoveredPaise} formatter={formatINRCompact} />}
            sub="RecoverIQ minus Baseline — verified captures only"
            highlight
          />
          <HeroMetric
            label="Recovery rate lift"
            value={<AnimatedNumber value={data.comparison.incremental.recoveryRateLift} formatter={(n) => `+${n.toFixed(1)} pp`} />}
            sub={`${formatPercent(data.comparison.baseline.grossRecoveryRate)} → ${formatPercent(data.comparison.recoveriq.grossRecoveryRate)}`}
          />
          <HeroMetric
            label="Time to recovery delta"
            value={<AnimatedNumber value={data.comparison.incremental.timeToRecoveryDelta} formatter={(n) => `${n.toFixed(1)} h`} />}
            sub={`${data.comparison.recoveriq.avgTimeToRecoveryHours.toFixed(1)} h vs ${data.comparison.baseline.avgTimeToRecoveryHours.toFixed(1)} h baseline`}
          />
          <HeroMetric
            label="Duplicate charges"
            value={<AnimatedNumber value={data.comparison.recoveriq.duplicateChargeCount} formatter={(n) => String(Math.round(n))} />}
            sub="Must always be zero"
            highlight={data.comparison.recoveriq.duplicateChargeCount === 0}
          />
        </MotionSection>
      ) : null}

      {/* Comparison table */}
      <DataCard
        title="Metric comparison"
        description="Baseline versus RecoverIQ across all eight tracked metrics."
      >
        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}
          </div>
        ) : data ? (
          <ComparisonTable result={data.comparison} />
        ) : null}
      </DataCard>

      {/* Charts grid */}
      <MotionSection delay={0.08} className="grid gap-6 lg:grid-cols-2">
        <DataCard title="Recovery rate over time" description="Monthly recovery rate — Baseline vs RecoverIQ">
          {data ? <RecoveryRateChart data={data} loading={loading} /> : <Skeleton className="h-56 w-full" />}
        </DataCard>

        <DataCard title="Baseline vs RecoverIQ" description="Recovery rate, false retry rate and time to recovery">
          {data ? <BaselineComparisonChart data={data} loading={loading} /> : <Skeleton className="h-56 w-full" />}
        </DataCard>

        <DataCard title="Revenue recovered by failure category" description="Verified captured revenue per failure type">
          {data ? <CategoryChart data={data} loading={loading} /> : <Skeleton className="h-56 w-full" />}
        </DataCard>

        <DataCard title="RecoverIQ performance by payment method" description="Recovery rate by method (sample size in tooltip)">
          {data ? <MethodChart data={data} loading={loading} /> : <Skeleton className="h-56 w-full" />}
        </DataCard>
      </MotionSection>
    </div>
  );
}
