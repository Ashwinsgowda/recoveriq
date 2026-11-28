import { apiGet, type PaginatedResponse } from "@/lib/api-client";
import type { Transaction, TransactionFilters, TransactionSort } from "@/types/transactions";

export type TransactionListItem = Omit<Transaction, "events" | "retryHistory">;

export interface TransactionsApiParams {
  filters: TransactionFilters;
  sort: TransactionSort;
  page: number;
  pageSize: number;
}

export function fetchTransactions(
  p: TransactionsApiParams,
): Promise<PaginatedResponse<TransactionListItem>> {
  const { filters: f, sort, page, pageSize } = p;
  return apiGet<PaginatedResponse<TransactionListItem>>("/api/transactions", {
    search: f.search || undefined,
    status: f.status !== "all" ? f.status : undefined,
    method: f.method !== "all" ? f.method : undefined,
    failure: f.failure !== "all" ? f.failure : undefined,
    from: f.from || undefined,
    to: f.to || undefined,
    page,
    pageSize,
    sortBy: sort.key === "createdAt" ? "createdAt"
          : sort.key === "amount" ? "amount"
          : sort.key === "status" ? "status"
          : "createdAt",
    sortDir: sort.dir,
  });
}

export function fetchTransaction(id: string): Promise<Transaction> {
  return apiGet<Transaction>(`/api/transactions/${id}`);
}
