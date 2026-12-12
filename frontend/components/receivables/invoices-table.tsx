"use client";

import { motion } from "framer-motion";
import { ChevronUp, ChevronsUpDown, Eye } from "lucide-react";
import { EASE_OUT_EXPO } from "@/components/motion/primitives";
import { SectionState } from "@/components/dashboard/section-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { InvoiceStatusBadge } from "@/components/receivables/invoice-status-badge";
import { AgingBadge } from "@/components/receivables/aging-badge";
import { formatINR, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Invoice, InvoiceSort, InvoiceSortKey } from "@/types/receivables";

interface Props {
  items: Invoice[]; total: number; loading: boolean; error: Error | null;
  sort: InvoiceSort; onSort: (k: InvoiceSortKey) => void;
  page: number; totalPages: number; setPage: (p: number) => void;
  pageSize: number; onRowClick: (inv: Invoice) => void; onRetry: () => void;
}

function pageWindow(c: number, t: number): (number | "…")[] {
  const out: (number | "…")[] = [];
  if (t <= 7) { for (let i = 1; i <= t; i++) out.push(i); return out; }
  out.push(1);
  const s = Math.max(2, c - 1), e = Math.min(t - 1, c + 1);
  if (s > 2) out.push("…");
  for (let i = s; i <= e; i++) out.push(i);
  if (e < t - 1) out.push("…");
  out.push(t);
  return out;
}

function SortTh({ label, k, sort, onSort, className }: {
  label: string; k: InvoiceSortKey; sort: InvoiceSort;
  onSort: (k: InvoiceSortKey) => void; className?: string;
}) {
  const active = sort.key === k;
  return (
    <th className={cn("py-2 pr-4", className)}>
      <button type="button" onClick={() => onSort(k)}
        className="inline-flex items-center gap-1 text-xs font-medium uppercase tracking-wide text-muted-foreground transition-colors hover:text-foreground">
        {label}
        {active
          ? <ChevronUp className={cn("size-3.5", sort.dir === "desc" && "rotate-180")} />
          : <ChevronsUpDown className="size-3.5 opacity-40" />}
      </button>
    </th>
  );
}

function BalanceBar({ paid, total }: { paid: number; total: number }) {
  const pct = total > 0 ? Math.round((paid / total) * 100) : 0;
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-14 overflow-hidden rounded-full bg-muted">
        <motion.div
          initial={{ width: 0 }}
          animate={{ width: `${pct}%` }}
          transition={{ duration: 0.55, ease: EASE_OUT_EXPO }}
          className="h-full rounded-full bg-status-recovered"
        />
      </div>
      <span className="text-xs text-muted-foreground tabular-nums">{pct}%</span>
    </div>
  );
}

export function InvoicesTable({
  items, total, loading, error, sort, onSort,
  page, totalPages, setPage, pageSize, onRowClick, onRetry,
}: Props) {
  const empty = !loading && !error && items.length === 0;
  const fromIndex = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const toIndex   = Math.min(total, page * pageSize);

  return (
    <div>
      <SectionState
        loading={loading} error={error} empty={empty} onRetry={onRetry}
        emptyTitle="No invoices found"
        emptyDescription="Try adjusting your filters."
        skeleton={<div className="space-y-2">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}</div>}
      >
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left">
                <SortTh label="Invoice"         k="invoiceNumber" sort={sort} onSort={onSort} />
                <SortTh label="Customer"        k="customer"      sort={sort} onSort={onSort} />
                <SortTh label="Amount"          k="amount"        sort={sort} onSort={onSort} />
                <th className="py-2 pr-4 text-xs font-medium uppercase tracking-wide text-muted-foreground">Paid</th>
                <SortTh label="Due date"        k="dueDate"       sort={sort} onSort={onSort} />
                <SortTh label="Days overdue"    k="daysOverdue"   sort={sort} onSort={onSort} />
                <th className="py-2 pr-4 text-xs font-medium uppercase tracking-wide text-muted-foreground">Aging</th>
                <SortTh label="Status"          k="status"        sort={sort} onSort={onSort} />
                <th className="py-2 pr-4 text-right text-xs font-medium uppercase tracking-wide text-muted-foreground">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {items.map((inv, idx) => (
                <motion.tr
                  key={inv.id}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2, delay: Math.min(idx * 0.02, 0.2), ease: EASE_OUT_EXPO }}
                  className="cursor-pointer transition-colors hover:bg-muted/40"
                  onClick={() => onRowClick(inv)}
                >
                  <td className="py-3 pr-4">
                    <div className="font-mono text-xs font-medium">{inv.invoiceNumber}</div>
                    <div className="text-xs text-muted-foreground">{inv.id}</div>
                  </td>
                  <td className="py-3 pr-4">
                    <div className="font-medium">{inv.customerName}</div>
                    <div className="text-xs text-muted-foreground">{inv.customerEmail}</div>
                  </td>
                  <td className="py-3 pr-4 font-medium tabular-nums">{formatINR(inv.totalAmountPaise)}</td>
                  <td className="py-3 pr-4">
                    <BalanceBar paid={inv.paidAmountPaise} total={inv.totalAmountPaise} />
                  </td>
                  <td className="whitespace-nowrap py-3 pr-4 text-muted-foreground">{formatDate(inv.dueDate)}</td>
                  <td className="py-3 pr-4 tabular-nums">
                    {inv.daysOverdue > 0
                      ? <span className="font-medium text-status-failed">{inv.daysOverdue}d</span>
                      : <span className="text-muted-foreground">—</span>}
                  </td>
                  <td className="py-3 pr-4"><AgingBadge bucket={inv.agingBucket} /></td>
                  <td className="py-3 pr-4"><InvoiceStatusBadge status={inv.status} /></td>
                  <td className="py-3 pr-4 text-right">
                    <Button variant="ghost" size="icon" className="size-8"
                      aria-label="Open invoice details"
                      onClick={(e) => { e.stopPropagation(); onRowClick(inv); }}>
                      <Eye />
                    </Button>
                  </td>
                </motion.tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionState>

      {!loading && !error && !empty && (
        <div className="flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-muted-foreground">
            Showing <span className="font-medium text-foreground">{fromIndex}</span>–
            <span className="font-medium text-foreground">{toIndex}</span> of{" "}
            <span className="font-medium text-foreground">{total}</span>
          </p>
          <div className="flex items-center gap-1">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
            {pageWindow(page, totalPages).map((p, i) =>
              p === "…"
                ? <span key={`e-${i}`} className="px-2 text-muted-foreground">…</span>
                : <Button key={p} variant={p === page ? "default" : "outline"} size="sm"
                    className="min-w-[2rem]" onClick={() => setPage(p)}>{p}</Button>
            )}
            <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>Next</Button>
          </div>
        </div>
      )}
    </div>
  );
}
