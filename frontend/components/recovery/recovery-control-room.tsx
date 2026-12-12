"use client";

import * as React from "react";
import { RefreshCw, Sparkles } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { DataCard } from "@/components/ui/data-card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { RecoveryFilters } from "@/components/recovery/recovery-filters";
import { RecoveryCasesTable } from "@/components/recovery/recovery-cases-table";
import { CaseWorkspace } from "@/components/recovery/case-workspace";
import { BatchRecoveryDialog } from "@/components/recovery/batch-recovery-dialog";
import { useRecoveryCases } from "@/hooks/use-recovery-cases";
import { DEMO_MODE } from "@/lib/api-client";
import type { RecoveryCase, RecoveryCaseStatus } from "@/types/recovery";

export function RecoveryControlRoom() {
  const {
    items,
    total,
    totalPages,
    loading,
    error,
    filters,
    setFilters,
    sort,
    onSort,
    page,
    setPage,
    pageSize,
    refetch,
    fetchDetail,
  } = useRecoveryCases();

  const [selectedCase, setSelectedCase] = React.useState<RecoveryCase | null>(null);
  const [batchOpen, setBatchOpen] = React.useState(false);

  const quickStatuses: Array<{ label: string; value: RecoveryCaseStatus | "all" }> = [
    { label: "All cases", value: "all" },
    { label: "Open", value: "open" },
    { label: "Approved", value: "approved" },
    { label: "Recovered", value: "recovered" },
    { label: "Stopped", value: "stopped" },
    { label: "Ineligible", value: "ineligible" },
  ];

  const handleRowClick = React.useCallback(
    (rc: RecoveryCase) => {
      setSelectedCase(rc);
      if (fetchDetail) {
        fetchDetail(rc.id)
          .then((detail) => {
            setSelectedCase((curr) => (curr?.id === rc.id ? detail : curr));
          })
          .catch(() => {});
      }
    },
    [fetchDetail],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Recovery Center"
        description="AI-powered recovery control room. Every execution is validated server-side."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {DEMO_MODE ? (
              <Badge className="border-status-pending/30 bg-status-pending/10 text-status-pending">
                <span className="size-1.5 rounded-full bg-status-pending" />
                Demo mode — dry run
              </Badge>
            ) : (
              <Button size="sm" onClick={() => setBatchOpen(true)}>
                <Sparkles className="size-4" />
                Run Batch Recovery
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={refetch}>
              <RefreshCw className="size-4" />
              Refresh
            </Button>
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-1.5">
        {quickStatuses.map((pill) => (
          <Button
            key={pill.value}
            size="sm"
            variant={filters.status === pill.value ? "default" : "outline"}
            className="h-7 rounded-full px-3 text-xs"
            onClick={() => setFilters((f) => ({ ...f, status: pill.value }))}
          >
            {pill.label}
          </Button>
        ))}
      </div>

      <RecoveryFilters filters={filters} setFilters={setFilters} />

      <DataCard
        title="Recovery cases"
        description={`${total} ${total === 1 ? "case" : "cases"} found`}
      >
        <RecoveryCasesTable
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

      <CaseWorkspace
        recoveryCase={selectedCase}
        open={selectedCase !== null}
        onOpenChange={(o) => { if (!o) setSelectedCase(null); }}
        onActionComplete={(caseId) => {
          refetch();
          if (caseId && fetchDetail) {
            fetchDetail(caseId)
              .then((detail) => {
                setSelectedCase((curr) => (curr?.id === caseId ? detail : curr));
              })
              .catch(() => {});
          }
        }}
      />

      <BatchRecoveryDialog
        open={batchOpen}
        onOpenChange={setBatchOpen}
        onBatchComplete={() => refetch()}
      />
    </div>
  );
}
