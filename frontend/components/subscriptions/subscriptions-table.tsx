"use client";

import { motion } from "framer-motion";
import { ChevronUp, ChevronsUpDown, Eye } from "lucide-react";
import { EASE_OUT_EXPO } from "@/components/motion/primitives";
import { SectionState } from "@/components/dashboard/section-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { SubscriptionStatusBadge } from "@/components/subscriptions/subscription-status-badge";
import { SubscriptionRecoveryBadge } from "@/components/subscriptions/subscription-recovery-badge";
import { formatINR, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type {
  Subscription,
  SubscriptionSort,
  SubscriptionSortKey,
} from "@/types/subscriptions";

const INTERVAL_LABELS: Record<string, string> = {
  monthly:     "Monthly",
  quarterly:   "Quarterly",
  half_yearly: "Half-yearly",
  yearly:      "Yearly",
};

interface Props {
  items: Subscription[];
  total: number;
  loading: boolean;
  error: Error | null;
  sort: SubscriptionSort;
  onSort: (k: SubscriptionSortKey) => void;
  page: number;
  totalPages: number;
  setPage: (p: number) => void;
  pageSize: number;
  onRowClick: (s: Subscription) => void;
  onRetry: () => void;
}

function pageWindow(current: number, total: number): (number | "…")[] {
  const out: (number | "…")[] = [];
  if (total <= 7) { for (let i = 1; i <= total; i++) out.push(i); return out; }
  out.push(1);
  const start = Math.max(2, current - 1), end = Math.min(total - 1, current + 1);
  if (start > 2) out.push("…");
  for (let i = start; i <= end; i++) out.push(i);
  if (end < total - 1) out.push("…");
  out.push(total);
  return out;
}

function SortTh({
  label, k, sort, onSort, className,
}: {
  label: string; k: SubscriptionSortKey; sort: SubscriptionSort;
  onSort: (k: SubscriptionSortKey) => void; className?: string;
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

function RetryPips({ used, max }: { used: number; max: number }) {
  return (
    <div className="flex items-center gap-1.5">
      <div className="flex gap-0.5">
        {Array.from({ length: max }).map((_, i) => (
          <span
            key={i}
            className={cn(
              "size-2 rounded-full",
              i < used ? "bg-status-failed" : "bg-muted"
            )}
          />
        ))}
      </div>
      <span className="text-xs text-muted-foreground tabular-nums">{used}/{max}</span>
    </div>
  );
}

export function SubscriptionsTable({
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
        emptyTitle="No subscriptions found"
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
                <SortTh label="Sub ID"          k="id"          sort={sort} onSort={onSort} />
                <SortTh label="Customer"        k="customer"    sort={sort} onSort={onSort} />
                <th className="py-2 pr-4 text-xs font-medium uppercase tracking-wide text-muted-foreground">Plan</th>
                <SortTh label="Amount"          k="amount"      sort={sort} onSort={onSort} />
                <SortTh label="Next billing"    k="nextBilling" sort={sort} onSort={onSort} />
                <SortTh label="Status"          k="status"      sort={sort} onSort={onSort} />
                <SortTh label="Retries"         k="retryCount"  sort={sort} onSort={onSort} />
                <th className="py-2 pr-4 text-xs font-medium uppercase tracking-wide text-muted-foreground">Recovery</th>
                <th className="py-2 pr-4 text-right text-xs font-medium uppercase tracking-wide text-muted-foreground">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {items.map((s, idx) => (
                <motion.tr
                  key={s.id}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2, delay: Math.min(idx * 0.02, 0.2), ease: EASE_OUT_EXPO }}
                  className="cursor-pointer transition-colors hover:bg-muted/40"
                  onClick={() => onRowClick(s)}
                >
                  <td className="py-3 pr-4 font-mono text-xs font-medium">{s.id}</td>
                  <td className="py-3 pr-4">
                    <div className="font-medium">{s.customerName}</div>
                    <div className="text-xs text-muted-foreground">{s.customerEmail}</div>
                  </td>
                  <td className="py-3 pr-4">
                    <div className="font-medium">{s.planName}</div>
                    <div className="text-xs text-muted-foreground">{INTERVAL_LABELS[s.interval]}</div>
                  </td>
                  <td className="py-3 pr-4 font-medium tabular-nums">{formatINR(s.amountPaise)}</td>
                  <td className="whitespace-nowrap py-3 pr-4 text-muted-foreground">
                    {s.nextBillingDate ? formatDate(s.nextBillingDate) : "—"}
                  </td>
                  <td className="py-3 pr-4"><SubscriptionStatusBadge status={s.status} /></td>
                  <td className="py-3 pr-4">
                    {s.retryCount > 0
                      ? <RetryPips used={s.retryCount} max={s.maxRetries} />
                      : <span className="text-xs text-muted-foreground">—</span>}
                  </td>
                  <td className="py-3 pr-4"><SubscriptionRecoveryBadge status={s.recoveryStatus} /></td>
                  <td className="py-3 pr-4 text-right">
                    <Button variant="ghost" size="icon" className="size-8"
                      aria-label="Open subscription details"
                      onClick={(e) => { e.stopPropagation(); onRowClick(s); }}>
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
      ) : null}
    </div>
  );
}
