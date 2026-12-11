"use client";

import * as React from "react";
import { DEMO_MODE } from "@/lib/api-client";
import { fetchAuditLogs } from "@/lib/api-services/audit-api";
import { getAuditRecords } from "@/services/audit-demo-data";
import { filterAuditRecords, sortAuditRecords, paginateAuditRecords } from "@/services/audit-service";
import type { AuditFilters, AuditPage, AuditRecord, AuditSort } from "@/types/audit";

const DEFAULT_FILTERS: AuditFilters = {
  search:    "",
  eventType: "all",
  result:    "all",
  actorKind: "all",
  dateFrom:  "",
  dateTo:    "",
};

const DEFAULT_SORT: AuditSort = { key: "timestamp", dir: "desc" };
const PAGE_SIZE = 20;

export function useAudit() {
  const [all,       setAll]      = React.useState<AuditRecord[]>([]);
  const [livePage,  setLivePage] = React.useState<AuditPage | null>(null);
  const [loading,   setLoading]  = React.useState(true);
  const [error,     setError]    = React.useState<Error | null>(null);
  const [filters,   setFilters]  = React.useState<AuditFilters>(DEFAULT_FILTERS);
  const [sort,      setSort]     = React.useState<AuditSort>(DEFAULT_SORT);
  const [page,      setPage]     = React.useState(1);

  const load = React.useCallback(() => {
    setLoading(true);
    setError(null);

    if (DEMO_MODE) {
      getAuditRecords()
        .then(setAll)
        .catch(setError)
        .finally(() => setLoading(false));
    } else {
      fetchAuditLogs(filters, sort, page, PAGE_SIZE)
        .then(setLivePage)
        .catch(setError)
        .finally(() => setLoading(false));
    }
  }, [filters, sort, page]);

  React.useEffect(() => { load(); }, [load]);

  // Demo mode: client-side filter/sort/paginate
  const filtered = React.useMemo(
    () => (DEMO_MODE ? filterAuditRecords(all, filters) : all),
    [all, filters],
  );
  const sorted = React.useMemo(
    () => (DEMO_MODE ? sortAuditRecords(filtered, sort) : filtered),
    [filtered, sort],
  );
  const demoPaged: AuditPage = React.useMemo(
    () => (DEMO_MODE ? paginateAuditRecords(sorted, page, PAGE_SIZE) : { records: [], total: 0, page, pageSize: PAGE_SIZE, totalPages: 1 }),
    [sorted, page],
  );

  const updateFilter = React.useCallback(<K extends keyof AuditFilters>(key: K, val: AuditFilters[K]) => {
    setFilters((f) => ({ ...f, [key]: val }));
    setPage(1);
  }, []);

  const toggleSort = React.useCallback((key: AuditSort["key"]) => {
    setSort((s) => s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: "desc" });
    setPage(1);
  }, []);

  return {
    paged:   DEMO_MODE ? demoPaged : (livePage ?? demoPaged),
    loading,
    error,
    filters,
    sort,
    page,
    setPage,
    updateFilter,
    toggleSort,
    refetch: load,
  };
}
