"use client";

import { motion } from "framer-motion";
import { ChevronUp, ChevronsUpDown, Eye } from "lucide-react";
import { EASE_OUT_EXPO } from "@/components/motion/primitives";
import { SectionState } from "@/components/dashboard/section-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { RecoveryStatusBadge } from "@/components/recovery/recovery-status-badge";
import { PriorityBadge } from "@/components/recovery/priority-badge";
import { formatINR, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type {
  RecoveryCase,
  RecoveryCaseSort,
  RecoveryCaseSortKey,
} from "@/types/recovery";

interface Props {
  items: RecoveryCase[];
  total: number;
  loading: boolean;
  error: Error | null;
  sort: RecoveryCaseSort;
  onSort: (key: RecoveryCaseSortKey) => void;
  page: number;
  totalPages: number;
  setPage: (p: number) => void;
  pageSize: number;
  onRowClick: (c: RecoveryCase) => void;
  onRetry: () => void;
}

function pageWindow(current: number, total: number): (number | "…")[] {
  const out: (number | "…")[] = [];
  if (total <= 7) {
    for (let i = 1; i <= total; i++) out.push(i);
    return out;
  }
  out.push(1);
  const start = Math.max(2, current - 1);
  const end   = Math.min(total - 1, current + 1);
  if (start > 2) out.push("…");
  for (let i = start; i <= end; i++) out.push(i);
  if (end < total - 1) out.push("…");
  out.push(total);
  return out;
}

function SortTh({
  label,
  k,
  sort,
  onSort,
  className,
}: {
  label: string;
  k: RecoveryCaseSortKey;
  sort: RecoveryCaseSort;
  onSort: (k: RecoveryCaseSortKey) => void;
  className?: string;
}) {
  const active = sort.key === k;
  return (
    <th className={cn("py-2 pr-4", className)}>
      <button
        type="button"
        onClick={() => onSort(k)}
        className="inline-flex items-center gap-1 text-xs font-medium uppercase tracking-wide text-muted-foreground transition-colors hover:text-foreground"
      >
        {label}
        {active ? (
          <ChevronUp className={cn("size-3.5", sort.dir === "desc" && "rotate-180")} />
        ) : (
          <ChevronsUpDown className="size-3.5 opacity-40" />
        )}
      </button>
    </th>
  );
}

function ProbBar({ value }: { value: number }) {
  const color =
    value >= 70 ? "bg-status-recovered" :
    value >= 40 ? "bg-status-pending" :
                  "bg-status-failed";
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-muted">
        <motion.div
          initial={{ width: 0 }}
          animate={{ width: `${value}%` }}
          transition={{ duration: 0.55, ease: EASE_OUT_EXPO }}
          className={cn("h-full rounded-full", color)}
        />
      </div>
      <span className="tabular-nums text-xs">{value}%</span>
    </div>
  );
}

export function RecoveryCasesTable({
  items,
  total,
  loading,
  error,
  sort,
  onSort,
  page,
  totalPages,
  setPage,
  pageSize,
  onRowClick,
  onRetry,
}: Props) {
  const empty = !loading && !error && items.length === 0;
  const fromIndex = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const toIndex   = Math.min(total, page * pageSize);

  return (
    <div>
      <SectionState
        loading={loading}
        error={error}
        empty={empty}
        onRetry={onRetry}
        emptyTitle="No recovery cases found"
        emptyDescription="Try adjusting your filters."
        skeleton={
          <div className="space-y-2">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left">
                <SortTh label="Case ID"            k="id"               sort={sort} onSort={onSort} />
                <th className="py-2 pr-4 text-xs font-medium uppercase tracking-wide text-muted-foreground">Transaction</th>
                <th className="py-2 pr-4 text-xs font-medium uppercase tracking-wide text-muted-foreground">Customer</th>
                <SortTh label="Amount at risk"     k="amount"           sort={sort} onSort={onSort} />
                <th className="py-2 pr-4 text-xs font-medium uppercase tracking-wide text-muted-foreground">Failure</th>
                <SortTh label="ML probability"     k="probability"      sort={sort} onSort={onSort} />
                <SortTh label="Expected recovery"  k="expectedRecovery" sort={sort} onSort={onSort} />
                <SortTh label="Priority"           k="priority"         sort={sort} onSort={onSort} />
                <th className="py-2 pr-4 text-xs font-medium uppercase tracking-wide text-muted-foreground">Status</th>
                <SortTh label="Created"            k="createdAt"        sort={sort} onSort={onSort} />
                <th className="py-2 pr-4 text-right text-xs font-medium uppercase tracking-wide text-muted-foreground">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {items.map((c, idx) => (
                <motion.tr
                  key={c.id}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2, delay: Math.min(idx * 0.02, 0.2), ease: EASE_OUT_EXPO }}
                  className="cursor-pointer transition-colors hover:bg-muted/40"
                  onClick={() => onRowClick(c)}
                >
                  <td className="py-3 pr-4 font-mono text-xs font-medium">{c.id}</td>
                  <td className="py-3 pr-4 font-mono text-xs text-muted-foreground">{c.transactionId}</td>
                  <td className="py-3 pr-4">
                    <div className="font-medium">{c.customerName}</div>
                    <div className="text-xs text-muted-foreground">{c.customerEmail}</div>
                  </td>
                  <td className="py-3 pr-4 font-medium tabular-nums">{formatINR(c.amountPaise)}</td>
                  <td className="py-3 pr-4 text-sm text-muted-foreground">{c.failureCategoryLabel}</td>
                  <td className="py-3 pr-4"><ProbBar value={c.mlProbability} /></td>
                  <td className="py-3 pr-4 font-medium tabular-nums text-status-recovered">
                    {formatINR(c.expectedRecoveryPaise)}
                  </td>
                  <td className="py-3 pr-4"><PriorityBadge priority={c.priority} /></td>
                  <td className="py-3 pr-4"><RecoveryStatusBadge status={c.status} /></td>
                  <td className="whitespace-nowrap py-3 pr-4 text-muted-foreground">{formatDate(c.createdAt)}</td>
                  <td className="py-3 pr-4 text-right">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-8"
                      aria-label="Open case workspace"
                      onClick={(e) => { e.stopPropagation(); onRowClick(c); }}
                    >
                      <Eye />
                    </Button>
                  </td>
                </motion.tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionState>

      {!loading && !error && !empty ? (
        <div className="flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-muted-foreground">
            Showing{" "}
            <span className="font-medium text-foreground">{fromIndex}</span>–
            <span className="font-medium text-foreground">{toIndex}</span> of{" "}
            <span className="font-medium text-foreground">{total}</span>
          </p>
          <div className="flex items-center gap-1">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              Previous
            </Button>
            {pageWindow(page, totalPages).map((p, i) =>
              p === "…" ? (
                <span key={`e-${i}`} className="px-2 text-muted-foreground">…</span>
              ) : (
                <Button
                  key={p}
                  variant={p === page ? "default" : "outline"}
                  size="sm"
                  className="min-w-[2rem]"
                  onClick={() => setPage(p)}
                >
                  {p}
                </Button>
              )
            )}
            <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>
              Next
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
