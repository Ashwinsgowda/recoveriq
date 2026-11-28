// Pure filter / sort / paginate functions for transactions. No JSX here.

import type {
  Transaction,
  TransactionFilters,
  TransactionSort,
} from "@/types/transactions";

export function filterTransactions(
  txns: Transaction[],
  f: TransactionFilters
): Transaction[] {
  const q = f.search.trim().toLowerCase();
  const fromMs = f.from ? new Date(f.from).getTime() : null;
  const toMs = f.to ? new Date(f.to).getTime() + 86_400_000 : null;

  return txns.filter((t) => {
    if (q) {
      const haystack = `${t.id} ${t.customerName} ${t.customerEmail}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    if (f.status !== "all" && t.status !== f.status) return false;
    if (f.method !== "all" && t.paymentMethod !== f.method) return false;
    if (f.failure !== "all" && t.failureReason !== f.failure) return false;
    const ts = new Date(t.createdAt).getTime();
    if (fromMs !== null && ts < fromMs) return false;
    if (toMs !== null && ts > toMs) return false;
    return true;
  });
}

export function sortTransactions(
  txns: Transaction[],
  sort: TransactionSort
): Transaction[] {
  const dir = sort.dir === "asc" ? 1 : -1;
  const cmp = (a: Transaction, b: Transaction): number => {
    switch (sort.key) {
      case "id":
        return a.id.localeCompare(b.id);
      case "customer":
        return a.customerName.localeCompare(b.customerName);
      case "amount":
        return a.amountPaise - b.amountPaise;
      case "status":
        return a.status.localeCompare(b.status);
      case "createdAt":
        return a.createdAt.localeCompare(b.createdAt);
      default:
        return 0;
    }
  };
  return [...txns].sort((a, b) => cmp(a, b) * dir);
}

export function paginate(total: number, page: number, pageSize: number) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(Math.max(1, page), totalPages);
  return {
    page: current,
    totalPages,
    from: (current - 1) * pageSize,
    to: Math.min(total, current * pageSize),
  };
}
