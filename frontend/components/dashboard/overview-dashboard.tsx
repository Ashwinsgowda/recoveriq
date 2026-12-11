"use client";

import * as React from "react";
import { PageHeader } from "@/components/ui/page-header";
import { DateRangeFilter } from "@/components/ui/date-range-filter";
import { KpiCards } from "@/components/dashboard/kpi-cards";
import { RecoveryTrendChart } from "@/components/dashboard/recovery-trend-chart";
import { FailureDistributionChart } from "@/components/dashboard/failure-distribution-chart";
import { RecoveryOutcomeChart } from "@/components/dashboard/recovery-outcome-chart";
import { RecoveryOpportunitiesTable } from "@/components/dashboard/recovery-opportunities-table";
import { RecentActivity } from "@/components/dashboard/recent-activity";
import { useDashboardData } from "@/hooks/use-dashboard-data";
import { DEMO_MODE } from "@/lib/api-client";
import { DEMO_RANGE } from "@/services/demo-data";

function DemoModeBadge() {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-status-pending/30 bg-status-pending/10 px-3 py-1.5 text-xs font-medium text-status-pending">
      <span className="size-1.5 rounded-full bg-status-pending" />
      TEST MODE · Demo data
    </span>
  );
}

export function OverviewDashboard() {
  const defaultFrom = DEMO_MODE ? DEMO_RANGE.from : "";
  const defaultTo = DEMO_MODE ? DEMO_RANGE.to : "";
  const [from, setFrom] = React.useState<string>(defaultFrom);
  const [to, setTo] = React.useState<string>(defaultTo);
  const { data, loading, error, refetch } = useDashboardData(from, to);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Revenue Overview"
        description="Recovered revenue, recovery health and live activity across your merchants."
        actions={
          <div className="flex flex-wrap items-center gap-3">
            {DEMO_MODE && <DemoModeBadge />}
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

      <KpiCards data={data} loading={loading} error={error} onRetry={refetch} />

      <p className="text-xs text-muted-foreground">
        Recovered revenue = verified payment captures only. Retries and dunning
        messages are tracked separately and never counted as recovered.
      </p>

      <div className="grid gap-6 lg:grid-cols-3">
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
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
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
      </div>

      <RecentActivity
        data={data}
        loading={loading}
        error={error}
        onRetry={refetch}
      />
    </div>
  );
}
