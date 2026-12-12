"use client";

import * as React from "react";
import Link from "next/link";
import { Sparkles, ArrowRight } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { DateRangeFilter } from "@/components/ui/date-range-filter";
import { Button } from "@/components/ui/button";
import { KpiCards } from "@/components/dashboard/kpi-cards";
import { RecoveryTrendChart } from "@/components/dashboard/recovery-trend-chart";
import { FailureDistributionChart } from "@/components/dashboard/failure-distribution-chart";
import { RecoveryOutcomeChart } from "@/components/dashboard/recovery-outcome-chart";
import { RecoveryOpportunitiesTable } from "@/components/dashboard/recovery-opportunities-table";
import { RecentActivity } from "@/components/dashboard/recent-activity";
import { BatchRecoveryDialog } from "@/components/recovery/batch-recovery-dialog";
import { MotionSection } from "@/components/motion/primitives";
import { useDashboardData } from "@/hooks/use-dashboard-data";
import { DEMO_MODE } from "@/lib/api-client";
import { DEMO_RANGE } from "@/services/demo-data";

function DemoModeBadge() {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-status-pending/30 bg-status-pending/10 px-3 py-1.5 text-xs font-medium text-status-pending">
      <span className="size-1.5 rounded-full bg-status-pending" />
      DEMO MODE
    </span>
  );
}

export function OverviewDashboard() {
  const defaultFrom = DEMO_MODE ? DEMO_RANGE.from : "";
  const defaultTo = DEMO_MODE ? DEMO_RANGE.to : "";
  const [from, setFrom] = React.useState<string>(defaultFrom);
  const [to, setTo] = React.useState<string>(defaultTo);
  const [batchOpen, setBatchOpen] = React.useState(false);
  const { data, loading, error, refetch } = useDashboardData(from, to);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Revenue Overview"
        description="Recovered revenue, recovery health and live activity across your merchants."
        actions={
          <div className="flex flex-wrap items-center gap-3">
            {DEMO_MODE && <DemoModeBadge />}
            {!DEMO_MODE && (
              <Button size="sm" onClick={() => setBatchOpen(true)}>
                <Sparkles className="size-4" />
                Run Batch Recovery
              </Button>
            )}
            <DateRangeFilter
              from={from}
              to={to}
              onFromChange={setFrom}
              onToChange={setTo}
              onClear={() => {
                setFrom(defaultFrom);
                setTo(defaultTo);
              }}
            />
          </div>
        }
      />

      {!DEMO_MODE && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-primary/25 bg-gradient-to-r from-primary/10 via-primary/5 to-transparent px-4 py-3">
          <div className="space-y-0.5">
            <p className="text-sm font-semibold">
              AI Revenue Recovery Engine · Closed-loop batch execution
            </p>
            <p className="text-xs text-muted-foreground">
              Detect revenue at risk, enforce compliant stopping rules, dispatch Hinglish/UPI/mandate interventions, and measure verified captures.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" asChild>
              <Link href="/recovery-center">
                Open Recovery Center <ArrowRight className="size-3.5" />
              </Link>
            </Button>
            <Button size="sm" onClick={() => setBatchOpen(true)}>
              <Sparkles className="size-3.5" />
              Execute Bounded Batch
            </Button>
          </div>
        </div>
      )}

      <KpiCards data={data} loading={loading} error={error} onRetry={refetch} />

      <p className="text-xs text-muted-foreground">
        Recovered revenue = verified payment captures only. Retries and dunning
        messages are tracked separately and never counted as recovered.
      </p>

      <MotionSection delay={0.05} className="grid gap-6 lg:grid-cols-3">
        <RecoveryTrendChart
          data={data}
          loading={loading}
          error={error}
          onRetry={refetch}
          className="lg:col-span-2"
        />
        <FailureDistributionChart
          data={data}
          loading={loading}
          error={error}
          onRetry={refetch}
        />
      </MotionSection>

      <MotionSection delay={0.1} className="grid gap-6 lg:grid-cols-3">
        <RecoveryOutcomeChart
          data={data}
          loading={loading}
          error={error}
          onRetry={refetch}
        />
        <RecoveryOpportunitiesTable
          data={data}
          loading={loading}
          error={error}
          onRetry={refetch}
          className="lg:col-span-2"
        />
      </MotionSection>

      <MotionSection delay={0.14}>
        <RecentActivity
          data={data}
          loading={loading}
          error={error}
          onRetry={refetch}
        />
      </MotionSection>

      <BatchRecoveryDialog
        open={batchOpen}
        onOpenChange={setBatchOpen}
        onBatchComplete={() => refetch()}
      />
    </div>
  );
}
