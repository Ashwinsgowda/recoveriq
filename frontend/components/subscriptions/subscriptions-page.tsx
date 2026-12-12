"use client";

import * as React from "react";
import {
  RefreshCw, Users, AlertCircle, TrendingUp, CheckCircle2,
} from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { DataCard } from "@/components/ui/data-card";
import { MetricCard } from "@/components/ui/metric-card";
import { AnimatedNumber, MotionSection } from "@/components/motion/primitives";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { SubscriptionFiltersBar } from "@/components/subscriptions/subscription-filters";
import { SubscriptionsTable } from "@/components/subscriptions/subscriptions-table";
import { SubscriptionDrawer } from "@/components/subscriptions/subscription-drawer";
import { useSubscriptions } from "@/hooks/use-subscriptions";
import { formatINRCompact, formatNumber } from "@/lib/format";
import { DEMO_MODE } from "@/lib/api-client";
import type { Subscription } from "@/types/subscriptions";

export function SubscriptionsPage() {
  const {
    items, total, totalPages, kpis, loading, error,
    filters, setFilters, sort, onSort,
    page, setPage, pageSize, refetch, fetchDetail,
  } = useSubscriptions();

  const [selected, setSelected] = React.useState<Subscription | null>(null);

  const handleRowClick = React.useCallback(
    (sub: Subscription) => {
      setSelected(sub);
      if (fetchDetail) {
        fetchDetail(sub.id)
          .then((detail) => {
            setSelected((curr) => (curr?.id === sub.id ? detail : curr));
          })
          .catch(() => {});
      }
    },
    [fetchDetail],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Subscriptions"
        description="Monitor recurring billing, failed renewals and recovery status."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {DEMO_MODE && (
              <Badge className="border-status-pending/30 bg-status-pending/10 text-status-pending">
                <span className="size-1.5 rounded-full bg-status-pending" />
                Demo data — dry run
              </Badge>
            )}
            <Button variant="outline" size="sm" onClick={refetch}>
              <RefreshCw className="size-4" /> Refresh
            </Button>
          </div>
        }
      />

      {/* KPI cards */}
      <MotionSection className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <MetricCard
          title="Active subscriptions"
          value={loading || !kpis ? "—" : <AnimatedNumber value={kpis.activeCount} formatter={(n) => formatNumber(Math.round(n))} />}
          icon={Users}
        />
        <MetricCard
          title="Failed renewals"
          value={loading || !kpis ? "—" : <AnimatedNumber value={kpis.failedRenewalsCount} formatter={(n) => formatNumber(Math.round(n))} />}
          icon={AlertCircle}
          trend={kpis && kpis.failedRenewalsCount > 0
            ? { value: `${kpis.failedRenewalsCount} need attention`, direction: "down" }
            : undefined}
        />
        <MetricCard
          title="Revenue at risk"
          value={loading || !kpis ? "—" : <AnimatedNumber value={kpis.revenueAtRiskPaise} formatter={formatINRCompact} />}
          icon={TrendingUp}
          description="Failed renewal amounts"
        />
        <MetricCard
          title="Recovered renewals"
          value={loading || !kpis ? "—" : <AnimatedNumber value={kpis.recoveredRenewalsCount} formatter={(n) => formatNumber(Math.round(n))} />}
          icon={CheckCircle2}
          trend={kpis && kpis.recoveredRenewalsCount > 0
            ? { value: formatINRCompact(kpis.recoveredRevenuePaise), direction: "up", label: "recovered" }
            : undefined}
        />
      </MotionSection>

      {/* Filters */}
      <SubscriptionFiltersBar filters={filters} setFilters={setFilters} />

      {/* Table */}
      <DataCard
        title="All subscriptions"
        description={`${total} ${total === 1 ? "subscription" : "subscriptions"} found`}
      >
        <SubscriptionsTable
          items={items}
          total={total}
          loading={loading}
          error={error}
          sort={sort}
          onSort={onSort}
          page={page}
          totalPages={totalPages}
          setPage={setPage}
          pageSize={pageSize}
          onRowClick={handleRowClick}
          onRetry={refetch}
        />
      </DataCard>

      {/* Detail drawer */}
      <SubscriptionDrawer
        subscription={selected}
        open={selected !== null}
        onOpenChange={(o) => { if (!o) setSelected(null); }}
        onActionComplete={(subId) => {
          refetch();
          if (fetchDetail) {
            fetchDetail(subId)
              .then((detail) => setSelected((curr) => (curr?.id === subId ? detail : curr)))
              .catch(() => {});
          }
        }}
      />
    </div>
  );
}
