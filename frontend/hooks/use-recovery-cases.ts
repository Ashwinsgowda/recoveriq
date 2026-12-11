"use client";

import * as React from "react";
import { DEMO_MODE } from "@/lib/api-client";
import {
  fetchRecoveryCases,
  fetchRecoveryCase,
  submitRecoveryAction,
} from "@/lib/api-services/recovery-api";
import { getRecoveryCases } from "@/services/recovery-demo-data";
import {
  filterCases,
  sortCases,
  paginateCases,
} from "@/services/recovery-service";
import type {
  RecoveryCase,
  RecoveryCaseFilters,
  RecoveryCaseSort,
  RecoveryCaseSortKey,
} from "@/types/recovery";

const DEFAULT_FILTERS: RecoveryCaseFilters = {
  search: "",
  status: "all",
  risk: "all",
  minProbability: 0,
  minAmountPaise: 0,
};

const DEFAULT_SORT: RecoveryCaseSort = { key: "createdAt", dir: "desc" };
const PAGE_SIZE = 15;

export function useRecoveryCases() {
  const [all, setAll] = React.useState<RecoveryCase[]>([]);
  // Live-mode pagination
  const [liveTotal, setLiveTotal] = React.useState(0);
  const [liveTotalPages, setLiveTotalPages] = React.useState(1);

  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<Error | null>(null);
  const [filters, setFilters] = React.useState<RecoveryCaseFilters>(DEFAULT_FILTERS);
  const [sort, setSort] = React.useState<RecoveryCaseSort>(DEFAULT_SORT);
  const [page, setPage] = React.useState(1);
  const [pageSize] = React.useState(PAGE_SIZE);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (DEMO_MODE) {
        const data = await getRecoveryCases();
        setAll(data);
      } else {
        const res = await fetchRecoveryCases({ filters, sort, page, pageSize });
        setAll(res.items as RecoveryCase[]);
        setLiveTotal(res.total);
        setLiveTotalPages(res.totalPages);
      }
    } catch (e) {
      setError(e instanceof Error ? e : new Error("Failed to load cases"));
    } finally {
      setLoading(false);
    }
  }, [filters, sort, page, pageSize]);

  React.useEffect(() => { load(); }, [load]);
  React.useEffect(() => { setPage(1); }, [filters, sort]);

  // Demo mode: client-side filter/sort/paginate
  const filtered = React.useMemo(
    () => (DEMO_MODE ? filterCases(all, filters) : all),
    [all, filters],
  );
  const sorted = React.useMemo(
    () => (DEMO_MODE ? sortCases(filtered, sort) : filtered),
    [filtered, sort],
  );
  const paged = React.useMemo(
    () => (DEMO_MODE ? paginateCases(sorted, page, pageSize) : { items: all, total: liveTotal, page, totalPages: liveTotalPages }),
    [sorted, page, pageSize, all, liveTotal, liveTotalPages],
  );

  const onSort = React.useCallback((key: RecoveryCaseSortKey) => {
    setSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === "asc" ? "desc" : "asc" }
        : { key, dir: "desc" },
    );
  }, []);

  return {
    items:      DEMO_MODE ? paged.items : all,
    total:      DEMO_MODE ? paged.total : liveTotal,
    totalPages: DEMO_MODE ? paged.totalPages : liveTotalPages,
    loading,
    error,
    filters,
    setFilters,
    sort,
    onSort,
    page,
    setPage,
    pageSize,
    refetch: load,
    // Live-mode helpers exposed for the case workspace
    fetchDetail:   DEMO_MODE ? undefined : fetchRecoveryCase,
    submitAction:  DEMO_MODE ? undefined : submitRecoveryAction,
  };
}
