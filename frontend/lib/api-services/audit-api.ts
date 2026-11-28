import { apiGet, type PaginatedResponse } from "@/lib/api-client";
import type { AuditFilters, AuditPage, AuditRecord, AuditSort } from "@/types/audit";

/** The backend returns `items` (not `records`) — we normalise here. */
async function fetchAuditLogsRaw(
  filters: AuditFilters,
  sort: AuditSort,
  page: number,
  pageSize: number,
): Promise<PaginatedResponse<AuditRecord>> {
  return apiGet<PaginatedResponse<AuditRecord>>("/api/audit-logs", {
    search: filters.search || undefined,
    eventType: filters.eventType !== "all" ? filters.eventType : undefined,
    result: filters.result !== "all" ? filters.result : undefined,
    actorKind: filters.actorKind !== "all" ? filters.actorKind : undefined,
    dateFrom: filters.dateFrom || undefined,
    dateTo: filters.dateTo || undefined,
    page,
    pageSize,
    sortBy: sort.key === "timestamp" ? "timestamp" : "timestamp",
    sortDir: sort.dir,
  });
}

/** Returns an AuditPage matching the frontend's AuditPage shape. */
export async function fetchAuditLogs(
  filters: AuditFilters,
  sort: AuditSort,
  page: number,
  pageSize: number,
): Promise<AuditPage> {
  const res = await fetchAuditLogsRaw(filters, sort, page, pageSize);
  return {
    records: res.items,
    total: res.total,
    page: res.page,
    pageSize: res.pageSize,
    totalPages: res.totalPages,
  };
}
