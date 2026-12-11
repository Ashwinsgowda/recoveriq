"use client";

import * as React from "react";
import { ShieldCheck } from "lucide-react";
import { useAudit } from "@/hooks/use-audit";
import { DEMO_MODE } from "@/lib/api-client";
import { PageHeader } from "@/components/ui/page-header";
import { DataCard } from "@/components/ui/data-card";
import { LoadingState } from "@/components/ui/loading-state";
import { ErrorState } from "@/components/ui/error-state";
import { EmptyState } from "@/components/ui/empty-state";
import { AuditFiltersBar } from "./audit-filters";
import { AuditRecordRow } from "./audit-record-row";

export function AuditLogsPage() {
  const { paged, loading, error, filters, sort, page, setPage, updateFilter, toggleSort, refetch } = useAudit();

  const SortIndicator = ({ col }: { col: typeof sort.key }) =>
    sort.key === col
      ? <span className="ml-1 text-[var(--color-muted-foreground)]">{sort.dir === "asc" ? "↑" : "↓"}</span>
      : null;

  return (
    <div className="p-4 md:p-6 space-y-4">
      <PageHeader
        title="Audit Logs"
        description="Immutable record of all system events, agent decisions and user actions."
        actions={
          DEMO_MODE ? (
            <span className="px-2 py-0.5 rounded text-xs font-medium bg-amber-100 text-amber-800 border border-amber-200">
              DEMO DATA
            </span>
          ) : undefined
        }
      />

      <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-muted)]/10 px-3 py-2 text-xs text-[var(--color-muted-foreground)]">
        🔒 Audit records are <strong>read-only</strong>. No editing or deletion is permitted from this interface or the backend API.
      </div>

      <AuditFiltersBar filters={filters} update={updateFilter} />

      {loading && <LoadingState label="Loading audit records…" />}
      {!loading && error && (
        <ErrorState
          description={error.message}
          action={<button onClick={refetch} className="text-sm underline">Retry</button>}
        />
      )}
      {!loading && !error && paged.total === 0 && (
        <EmptyState
          icon={ShieldCheck}
          title="No records found"
          description="Try adjusting your filters or date range."
        />
      )}

      {!loading && !error && paged.total > 0 && (
        <DataCard>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--color-border)] text-xs text-[var(--color-muted-foreground)] bg-[var(--color-muted)]/30">
                  <th className="px-3 py-2 w-5" />
                  <th
                    className="px-3 py-2 text-left font-medium cursor-pointer select-none whitespace-nowrap"
                    onClick={() => toggleSort("timestamp")}
                  >
                    Timestamp <SortIndicator col="timestamp" />
                  </th>
                  <th className="px-3 py-2 text-left font-medium">Actor</th>
                  <th
                    className="px-3 py-2 text-left font-medium cursor-pointer select-none"
                    onClick={() => toggleSort("eventType")}
                  >
                    Event Type <SortIndicator col="eventType" />
                  </th>
                  <th className="px-3 py-2 text-left font-medium">Case / Tx ID</th>
                  <th
                    className="px-3 py-2 text-left font-medium cursor-pointer select-none"
                    onClick={() => toggleSort("result")}
                  >
                    Result <SortIndicator col="result" />
                  </th>
                  <th className="px-3 py-2 text-left font-medium hidden lg:table-cell">Summary</th>
                </tr>
              </thead>
              <tbody>
                {paged.records.map((r) => (
                  <AuditRecordRow key={r.id} record={r} />
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between px-4 py-3 border-t border-[var(--color-border)] text-xs text-[var(--color-muted-foreground)]">
            <span>
              {paged.total === 0
                ? "No records"
                : `${((page - 1) * paged.pageSize) + 1}–${Math.min(page * paged.pageSize, paged.total)} of ${paged.total}`}
            </span>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setPage(p => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="px-2 py-1 rounded border border-[var(--color-border)] disabled:opacity-40 hover:bg-[var(--color-muted)] transition-colors"
              >
                ‹ Prev
              </button>
              <span className="px-2">
                {page} / {paged.totalPages}
              </span>
              <button
                onClick={() => setPage(p => Math.min(paged.totalPages, p + 1))}
                disabled={page >= paged.totalPages}
                className="px-2 py-1 rounded border border-[var(--color-border)] disabled:opacity-40 hover:bg-[var(--color-muted)] transition-colors"
              >
                Next ›
              </button>
            </div>
          </div>
        </DataCard>
      )}
    </div>
  );
}
