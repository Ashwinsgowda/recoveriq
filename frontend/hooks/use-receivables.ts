"use client";

import * as React from "react";
import { DEMO_MODE } from "@/lib/api-client";
import {
  fetchInvoices,
  fetchInvoice,
  sendReminderApi,
  recordPromiseApi,
  markResolvedApi,
} from "@/lib/api-services/receivables-api";
import { getInvoices } from "@/services/receivables-demo-data";
import {
  filterInvoices,
  sortInvoices,
  paginateInvoices,
  computeReceivablesKpis,
} from "@/services/receivables-service";
import type {
  Invoice,
  InvoiceFilters,
  InvoiceSort,
  InvoiceSortKey,
  ReceivablesKpis,
} from "@/types/receivables";

const DEFAULT_FILTERS: InvoiceFilters = { search: "", status: "all", aging: "all" };
const DEFAULT_SORT: InvoiceSort = { key: "dueDate", dir: "asc" };
const PAGE_SIZE = 15;

export function useReceivables() {
  const [all,     setAll]     = React.useState<Invoice[]>([]);
  const [liveTotal, setLiveTotal] = React.useState(0);
  const [liveTotalPages, setLiveTotalPages] = React.useState(1);
  const [liveKpis, setLiveKpis] = React.useState<ReceivablesKpis | null>(null);

  const [loading, setLoading] = React.useState(true);
  const [error,   setError]   = React.useState<Error | null>(null);
  const [filters, setFilters] = React.useState<InvoiceFilters>(DEFAULT_FILTERS);
  const [sort,    setSort]    = React.useState<InvoiceSort>(DEFAULT_SORT);
  const [page,    setPage]    = React.useState(1);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (DEMO_MODE) {
        setAll(await getInvoices());
      } else {
        const res = await fetchInvoices(filters, sort, page, PAGE_SIZE);
        setAll(res.page.items);
        setLiveTotal(res.page.total);
        setLiveTotalPages(res.page.totalPages);
        setLiveKpis(res.kpis);
      }
    } catch (e) {
      setError(e instanceof Error ? e : new Error("Failed to load invoices"));
    } finally {
      setLoading(false);
    }
  }, [filters, sort, page]);

  React.useEffect(() => { load(); }, [load]);
  React.useEffect(() => { setPage(1); }, [filters, sort]);

  const filtered = React.useMemo(
    () => (DEMO_MODE ? filterInvoices(all, filters) : all),
    [all, filters],
  );
  const sorted = React.useMemo(
    () => (DEMO_MODE ? sortInvoices(filtered, sort) : filtered),
    [filtered, sort],
  );
  const paged = React.useMemo(
    () => (DEMO_MODE ? paginateInvoices(sorted, page, PAGE_SIZE) : { items: all, total: liveTotal, page, totalPages: liveTotalPages }),
    [sorted, page, all, liveTotal, liveTotalPages],
  );
  const demoKpis = React.useMemo(
    () => (DEMO_MODE ? computeReceivablesKpis(all) : null),
    [all],
  );

  const onSort = React.useCallback((key: InvoiceSortKey) => {
    setSort((prev) =>
      prev.key === key ? { key, dir: prev.dir === "asc" ? "desc" : "asc" } : { key, dir: "desc" },
    );
  }, []);

  return {
    items:      DEMO_MODE ? paged.items      : all,
    total:      DEMO_MODE ? paged.total      : liveTotal,
    totalPages: DEMO_MODE ? paged.totalPages : liveTotalPages,
    kpis:       (DEMO_MODE ? demoKpis : liveKpis) as ReceivablesKpis,
    loading,
    error,
    filters,
    setFilters,
    sort,
    onSort,
    page,
    setPage,
    pageSize: PAGE_SIZE,
    refetch:  load,
    fetchDetail:   DEMO_MODE ? undefined : fetchInvoice,
    sendReminder:  DEMO_MODE ? undefined : sendReminderApi,
    recordPromise: DEMO_MODE ? undefined : recordPromiseApi,
    markResolved:  DEMO_MODE ? undefined : markResolvedApi,
  };
}
