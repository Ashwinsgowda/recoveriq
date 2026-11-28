// Audit log service — filter, sort, paginate.
// Records are immutable: no edit or delete operations are exposed.

import type { AuditFilters, AuditPage, AuditRecord, AuditSort } from "@/types/audit";

export function filterAuditRecords(records: AuditRecord[], filters: AuditFilters): AuditRecord[] {
  const q = filters.search.toLowerCase().trim();
  return records.filter((r) => {
    if (filters.eventType !== "all" && r.eventType !== filters.eventType) return false;
    if (filters.result !== "all" && r.result !== filters.result) return false;
    if (filters.actorKind !== "all" && r.actor.kind !== filters.actorKind) return false;
    if (filters.dateFrom && r.timestamp < filters.dateFrom) return false;
    if (filters.dateTo) {
      const end = filters.dateTo + "T23:59:59.999Z";
      if (r.timestamp > end) return false;
    }
    if (q) {
      const hay = [
        r.id, r.actor.displayName, r.summary,
        r.caseId ?? "", r.transactionId ?? "", r.actionId ?? "",
      ].join(" ").toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function sortAuditRecords(records: AuditRecord[], sort: AuditSort): AuditRecord[] {
  return [...records].sort((a, b) => {
    let cmp = 0;
    if (sort.key === "timestamp") cmp = a.timestamp.localeCompare(b.timestamp);
    else if (sort.key === "eventType") cmp = a.eventType.localeCompare(b.eventType);
    else if (sort.key === "result") cmp = a.result.localeCompare(b.result);
    return sort.dir === "asc" ? cmp : -cmp;
  });
}

export function paginateAuditRecords(records: AuditRecord[], page: number, pageSize: number): AuditPage {
  const total = records.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize;
  return {
    records: records.slice(start, start + pageSize),
    total,
    page: safePage,
    pageSize,
    totalPages,
  };
}
