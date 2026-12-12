"use client";

import * as React from "react";
import {
  RefreshCw, DollarSign, AlertOctagon, CalendarClock, TrendingUp,
} from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { DataCard } from "@/components/ui/data-card";
import { MetricCard } from "@/components/ui/metric-card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { InvoiceFiltersBar } from "@/components/receivables/invoice-filters";
import { InvoicesTable } from "@/components/receivables/invoices-table";
import { InvoiceDrawer } from "@/components/receivables/invoice-drawer";
import { useReceivables } from "@/hooks/use-receivables";
import { formatINRCompact } from "@/lib/format";
import { AnimatedNumber, MotionSection } from "@/components/motion/primitives";
import { DEMO_MODE } from "@/lib/api-client";
import type { Invoice } from "@/types/receivables";

export function ReceivablesPage() {
  const {
    items, total, totalPages, kpis, loading, error,
    filters, setFilters, sort, onSort,
    page, setPage, pageSize, refetch, fetchDetail,
  } = useReceivables();

  const [selected, setSelected] = React.useState<Invoice | null>(null);

  const handleRowClick = React.useCallback(
    (inv: Invoice) => {
      setSelected(inv);
      if (fetchDetail) {
        fetchDetail(inv.id)
          .then((detail) => {
            setSelected((curr) => (curr?.id === inv.id ? detail : curr));
          })
          .catch(() => {});
      }
    },
    [fetchDetail],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Receivables"
        description="Track outstanding invoices, overdue accounts and collection actions."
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
          title="Total outstanding"
          value={loading || !kpis ? "—" : <AnimatedNumber value={kpis.totalOutstandingPaise} formatter={formatINRCompact} />}
          icon={DollarSign}
          description={loading || !kpis ? undefined : `${kpis.invoiceCount} invoices`}
        />
        <MetricCard
          title="Overdue amount"
          value={loading || !kpis ? "—" : <AnimatedNumber value={kpis.overdueAmountPaise} formatter={formatINRCompact} />}
          icon={AlertOctagon}
          trend={kpis && kpis.overdueCount > 0
            ? { value: `${kpis.overdueCount} invoices`, direction: "down" }
            : undefined}
        />
        <MetricCard
          title="Due this week"
          value={loading || !kpis ? "—" : <AnimatedNumber value={kpis.dueThisWeekPaise} formatter={formatINRCompact} />}
          icon={CalendarClock}
          description="Needs attention"
        />
        <MetricCard
          title="Collected this month"
          value={loading || !kpis ? "—" : <AnimatedNumber value={kpis.collectedPaise} formatter={formatINRCompact} />}
          icon={TrendingUp}
          description="Verified payment records"
        />
      </MotionSection>

      {/* Filters */}
      <InvoiceFiltersBar filters={filters} setFilters={setFilters} />

      {/* Table */}
      <DataCard
        title="Invoices"
        description={`${total} ${total === 1 ? "invoice" : "invoices"} found`}
      >
        <InvoicesTable
          items={items} total={total} loading={loading} error={error}
          sort={sort} onSort={onSort}
          page={page} totalPages={totalPages} setPage={setPage}
          pageSize={pageSize} onRowClick={handleRowClick} onRetry={refetch}
        />
      </DataCard>

      <InvoiceDrawer
        invoice={selected}
        open={selected !== null}
        onOpenChange={(o) => { if (!o) setSelected(null); }}
        onActionComplete={(invId) => {
          refetch();
          if (fetchDetail) {
            fetchDetail(invId)
              .then((detail) => setSelected((curr) => (curr?.id === invId ? detail : curr)))
              .catch(() => {});
          }
        }}
      />
    </div>
  );
}
