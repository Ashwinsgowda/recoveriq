"use client";

import * as React from "react";
import { Plus, RefreshCw } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { PrimaryButton } from "@/components/ui/primary-button";
import { Button } from "@/components/ui/button";
import { DataCard } from "@/components/ui/data-card";
import { useTransactions } from "@/hooks/use-transactions";
import { TransactionFilters } from "@/components/transactions/transaction-filters";
import { TransactionsTable } from "@/components/transactions/transactions-table";
import { TransactionDrawer } from "@/components/transactions/transaction-drawer";
import { ImportCsvDialog } from "@/components/transactions/import-csv-dialog";
import { DEMO_MODE } from "@/lib/api-client";
import type { Transaction } from "@/types/transactions";

function DemoBadge() {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-status-pending/30 bg-status-pending/10 px-3 py-1.5 text-xs font-medium text-status-pending">
      <span className="size-1.5 rounded-full bg-status-pending" />
      Demo data
    </span>
  );
}

export function TransactionsPage() {
  const {
    items,
    total,
    loading,
    error,
    filters,
    setFilters,
    sort,
    onSort,
    page,
    totalPages,
    setPage,
    pageSize,
    setPageSize,
    refetch,
    generateDemo,
    fetchDetail,
  } = useTransactions();
  const [selected, setSelected] = React.useState<Transaction | null>(null);

  const handleRowClick = React.useCallback(
    (tx: Transaction) => {
      setSelected(tx);
      if (fetchDetail) {
        fetchDetail(tx.id)
          .then((detail) => {
            setSelected((curr) => (curr?.id === tx.id ? detail : curr));
          })
          .catch(() => {});
      }
    },
    [fetchDetail],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Transactions"
        description="Browse, search and inspect every payment transaction."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {DEMO_MODE && <DemoBadge />}
            <ImportCsvDialog />
            <Button variant="outline" size="sm" onClick={refetch}>
              <RefreshCw /> Refresh
            </Button>
            {DEMO_MODE && (
              <PrimaryButton size="sm" icon={Plus} onClick={generateDemo}>
                Generate demo
              </PrimaryButton>
            )}
          </div>
        }
      />

      <TransactionFilters filters={filters} setFilters={setFilters} />

      <DataCard
        title="All transactions"
        description={`${total} ${total === 1 ? "transaction" : "transactions"} found`}
      >
        <TransactionsTable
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
          setPageSize={setPageSize}
          onRowClick={handleRowClick}
          onRetry={refetch}
        />
      </DataCard>

      <TransactionDrawer
        transaction={selected}
        open={selected !== null}
        onOpenChange={(o) => {
          if (!o) setSelected(null);
        }}
        onPaymentSuccess={(txId) => {
          refetch();
          if (fetchDetail) {
            fetchDetail(txId)
              .then((detail) => {
                setSelected((curr) => (curr?.id === txId ? detail : curr));
              })
              .catch(() => {});
          }
        }}
      />
    </div>
  );
}
