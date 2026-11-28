"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type SetStateAction,
} from "react";
import { DEMO_MODE } from "@/lib/api-client";
import { fetchTransactions, fetchTransaction } from "@/lib/api-services/transactions-api";
import {
  generateDemoTransactions,
  getTransactions,
} from "@/services/transactions-demo-data";
import {
  filterTransactions,
  paginate,
  sortTransactions,
} from "@/services/transactions-service";
import type {
  Transaction,
  TransactionFilters,
  TransactionSort,
  TransactionSortKey,
} from "@/types/transactions";

const DEFAULT_FILTERS: TransactionFilters = {
  search: "",
  status: "all",
  method: "all",
  failure: "all",
  from: "",
  to: "",
};

export function useTransactions() {
  // In live mode these hold the full backend page; in demo mode the full demo array.
  const [all, setAll] = useState<Transaction[]>([]);
  // Live-mode pagination state
  const [liveTotal, setLiveTotal] = useState(0);
  const [liveTotalPages, setLiveTotalPages] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [filters, setFiltersState] = useState<TransactionFilters>(DEFAULT_FILTERS);
  const [sort, setSort] = useState<TransactionSort>({
    key: "createdAt",
    dir: "desc",
  });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const load = useCallback(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    if (DEMO_MODE) {
      getTransactions()
        .then((data) => {
          if (!cancelled) { setAll(data); setLoading(false); }
        })
        .catch((e: unknown) => {
          if (!cancelled) { setError(e as Error); setLoading(false); }
        });
    } else {
      fetchTransactions({ filters, sort, page, pageSize })
        .then((res) => {
          if (!cancelled) {
            setAll(res.items as Transaction[]);
            setLiveTotal(res.total);
            setLiveTotalPages(res.totalPages);
            setLoading(false);
          }
        })
        .catch((e: unknown) => {
          if (!cancelled) { setError(e as Error); setLoading(false); }
        });
    }
    return () => { cancelled = true; };
  }, [filters, sort, page, pageSize]);

  useEffect(() => load(), [load]);

  // Demo mode: client-side filter/sort/paginate
  const filtered = useMemo(
    () => DEMO_MODE ? sortTransactions(filterTransactions(all, filters), sort) : all,
    [all, filters, sort],
  );
  const pageInfo = DEMO_MODE ? paginate(filtered.length, page, pageSize) : null;
  const items = useMemo(
    () => DEMO_MODE && pageInfo ? filtered.slice(pageInfo.from, pageInfo.to) : all,
    [filtered, pageInfo, all],
  );

  const setFilters = useCallback((updater: SetStateAction<TransactionFilters>) => {
    setFiltersState(updater);
    setPage(1);
  }, []);

  const onSort = useCallback((key: TransactionSortKey) => {
    setSort((s) =>
      s.key === key
        ? { key, dir: s.dir === "asc" ? "desc" : "asc" }
        : { key, dir: "desc" },
    );
    setPage(1);
  }, []);

  const updatePageSize = useCallback((n: number) => {
    setPageSize(n);
    setPage(1);
  }, []);

  const refetch = useCallback(() => { load(); }, [load]);

  const generateDemo = useCallback(() => {
    if (DEMO_MODE) setAll((prev) => [...generateDemoTransactions(5), ...prev]);
  }, []);

  return {
    items,
    total:      DEMO_MODE ? filtered.length : liveTotal,
    loading,
    error,
    filters,
    setFilters,
    sort,
    onSort,
    page:       DEMO_MODE ? (pageInfo?.page ?? 1) : page,
    totalPages: DEMO_MODE ? (pageInfo?.totalPages ?? 1) : liveTotalPages,
    setPage,
    pageSize,
    setPageSize: updatePageSize,
    refetch,
    generateDemo,
    fetchDetail: DEMO_MODE ? undefined : fetchTransaction,
  };
}
