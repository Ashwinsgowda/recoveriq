"use client";

import { motion } from "framer-motion";
import { ChevronUp, ChevronsUpDown, Eye } from "lucide-react";
import { EASE_OUT_EXPO } from "@/components/motion/primitives";
import { SectionState } from "@/components/dashboard/section-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { TransactionStatusBadge } from "@/components/transactions/transaction-status-badge";
import { failureCategoryLabel } from "@/services/transactions-demo-data";
import { formatDate, formatINR } from "@/lib/format";
import { cn } from "@/lib/utils";
import type {
  Transaction,
  TransactionSort,
  TransactionSortKey,
} from "@/types/transactions";

interface Props {
  items: Transaction[];
  total: number;
  loading: boolean;
  error: Error | null;
  sort: TransactionSort;
  onSort: (key: TransactionSortKey) => void;
  page: number;
  totalPages: number;
  setPage: (p: number) => void;
  pageSize: number;
  setPageSize: (n: number) => void;
  onRowClick: (t: Transaction) => void;
  onRetry: () => void;
}

const METHOD_LABELS: Record<string, string> = {
  card: "Card",
  upi: "UPI",
  netbanking: "Net banking",
  wallet: "Wallet",
  emandate: "eMandate",
};

function pageWindow(current: number, total: number): (number | "…")[] {
  const out: (number | "…")[] = [];
  if (total <= 7) {
    for (let i = 1; i <= total; i++) out.push(i);
    return out;
  }
  out.push(1);
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  if (start > 2) out.push("…");
  for (let i = start; i <= end; i++) out.push(i);
  if (end < total - 1) out.push("…");
  out.push(total);
  return out;
}

function SortHeader({
  label,
  k,
  sort,
  onSort,
  className,
}: {
  label: string;
  k: TransactionSortKey;
  sort: TransactionSort;
  onSort: (k: TransactionSortKey) => void;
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
          <ChevronUp
            className={cn("size-3.5", sort.dir === "desc" && "rotate-180")}
          />
        ) : (
          <ChevronsUpDown className="size-3.5 opacity-40" />
        )}
      </button>
    </th>
  );
}

export function TransactionsTable({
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
  setPageSize,
  onRowClick,
  onRetry,
}: Props) {
  const empty = !loading && !error && items.length === 0;
  const fromIndex = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const toIndex = Math.min(total, page * pageSize);

  return (
    <div>
      <SectionState
        loading={loading}
        error={error}
        empty={empty}
        onRetry={onRetry}
        emptyTitle="No transactions found"
        emptyDescription="Try adjusting your filters or date range."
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
                <SortHeader label="Transaction ID" k="id" sort={sort} onSort={onSort} />
                <SortHeader label="Customer" k="customer" sort={sort} onSort={onSort} />
                <SortHeader label="Amount" k="amount" sort={sort} onSort={onSort} className="text-right" />
                <th className="py-2 pr-4 text-xs font-medium uppercase tracking-wide text-muted-foreground">Method</th>
                <SortHeader label="Status" k="status" sort={sort} onSort={onSort} />
                <th className="py-2 pr-4 text-xs font-medium uppercase tracking-wide text-muted-foreground">Failure reason</th>
                <SortHeader label="Created at" k="createdAt" sort={sort} onSort={onSort} />
                <th className="py-2 pr-4 text-right text-xs font-medium uppercase tracking-wide text-muted-foreground">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {items.map((t, idx) => (
                <motion.tr
                  key={t.id}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2, delay: Math.min(idx * 0.02, 0.2), ease: EASE_OUT_EXPO }}
                  className="cursor-pointer transition-colors hover:bg-muted/40"
                  onClick={() => onRowClick(t)}
                >
                  <td className="py-3 pr-4 font-mono text-xs">{t.id}</td>
                  <td className="py-3 pr-4">
                    <div className="font-medium">{t.customerName}</div>
                    <div className="text-xs text-muted-foreground">
                      {t.customerEmail}
                    </div>
                  </td>
                  <td className="py-3 pr-4 text-right font-medium tabular-nums">
                    {formatINR(t.amountPaise)}
                  </td>
                  <td className="py-3 pr-4 text-muted-foreground">
                    {METHOD_LABELS[t.paymentMethod]}
                  </td>
                  <td className="py-3 pr-4">
                    <TransactionStatusBadge status={t.status} />
                  </td>
                  <td className="py-3 pr-4 text-muted-foreground">
                    {t.failureReason ? failureCategoryLabel(t.failureReason) : "—"}
                  </td>
                  <td className="whitespace-nowrap py-3 pr-4 text-muted-foreground">
                    {formatDate(t.createdAt)}
                  </td>
                  <td className="py-3 pr-4 text-right">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-8"
                      aria-label="View details"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRowClick(t);
                      }}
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
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            <span>
              Showing{" "}
              <span className="font-medium text-foreground">{fromIndex}</span>–
              <span className="font-medium text-foreground">{toIndex}</span> of{" "}
              <span className="font-medium text-foreground">{total}</span>
            </span>
            <span className="hidden sm:inline">·</span>
            <label className="flex items-center gap-1.5">
              <span className="hidden sm:inline">Rows</span>
              <Select
                className="w-auto"
                value={String(pageSize)}
                onChange={(e) => setPageSize(Number(e.target.value))}
              >
                <option value="10">10</option>
                <option value="20">20</option>
                <option value="50">50</option>
              </Select>
            </label>
          </div>
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
            >
              Previous
            </Button>
            {pageWindow(page, totalPages).map((p, i) =>
              p === "…" ? (
                <span key={`e-${i}`} className="px-2 text-muted-foreground">
                  …
                </span>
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
            <Button
              variant="outline"
              size="sm"
              disabled={page >= totalPages}
              onClick={() => setPage(page + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
