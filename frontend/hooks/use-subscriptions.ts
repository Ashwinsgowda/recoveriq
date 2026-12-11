"use client";

import * as React from "react";
import { DEMO_MODE } from "@/lib/api-client";
import {
  fetchSubscriptions,
  fetchSubscription,
  submitSubscriptionActionApi,
} from "@/lib/api-services/subscriptions-api";
import { getSubscriptions } from "@/services/subscriptions-demo-data";
import {
  filterSubscriptions,
  sortSubscriptions,
  paginateSubscriptions,
  computeSubscriptionKpis,
} from "@/services/subscriptions-service";
import type {
  Subscription,
  SubscriptionFilters,
  SubscriptionKpis,
  SubscriptionSort,
  SubscriptionSortKey,
} from "@/types/subscriptions";

const DEFAULT_FILTERS: SubscriptionFilters = {
  search:         "",
  status:         "all",
  recoveryStatus: "all",
  interval:       "all",
};

const DEFAULT_SORT: SubscriptionSort = { key: "nextBilling", dir: "asc" };
const PAGE_SIZE = 15;

export function useSubscriptions() {
  const [all,     setAll]     = React.useState<Subscription[]>([]);
  const [liveTotal, setLiveTotal] = React.useState(0);
  const [liveTotalPages, setLiveTotalPages] = React.useState(1);
  const [liveKpis, setLiveKpis] = React.useState<SubscriptionKpis | null>(null);

  const [loading, setLoading] = React.useState(true);
  const [error,   setError]   = React.useState<Error | null>(null);
  const [filters, setFilters] = React.useState<SubscriptionFilters>(DEFAULT_FILTERS);
  const [sort,    setSort]    = React.useState<SubscriptionSort>(DEFAULT_SORT);
  const [page,    setPage]    = React.useState(1);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (DEMO_MODE) {
        const data = await getSubscriptions();
        setAll(data);
      } else {
        const res = await fetchSubscriptions(filters, sort, page, PAGE_SIZE);
        setAll(res.page.items);
        setLiveTotal(res.page.total);
        setLiveTotalPages(res.page.totalPages);
        setLiveKpis(res.kpis);
      }
    } catch (e) {
      setError(e instanceof Error ? e : new Error("Failed to load subscriptions"));
    } finally {
      setLoading(false);
    }
  }, [filters, sort, page]);

  React.useEffect(() => { load(); }, [load]);
  React.useEffect(() => { setPage(1); }, [filters, sort]);

  const filtered = React.useMemo(
    () => (DEMO_MODE ? filterSubscriptions(all, filters) : all),
    [all, filters],
  );
  const sorted = React.useMemo(
    () => (DEMO_MODE ? sortSubscriptions(filtered, sort) : filtered),
    [filtered, sort],
  );
  const paged = React.useMemo(
    () => (DEMO_MODE ? paginateSubscriptions(sorted, page, PAGE_SIZE) : { items: all, total: liveTotal, page, totalPages: liveTotalPages }),
    [sorted, page, all, liveTotal, liveTotalPages],
  );
  const demoKpis = React.useMemo(
    () => (DEMO_MODE ? computeSubscriptionKpis(all) : null),
    [all],
  );

  const onSort = React.useCallback((key: SubscriptionSortKey) => {
    setSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === "asc" ? "desc" : "asc" }
        : { key, dir: "asc" },
    );
  }, []);

  return {
    items:      DEMO_MODE ? paged.items      : all,
    total:      DEMO_MODE ? paged.total      : liveTotal,
    totalPages: DEMO_MODE ? paged.totalPages : liveTotalPages,
    kpis:       (DEMO_MODE ? demoKpis : liveKpis) as SubscriptionKpis,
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
    fetchDetail: DEMO_MODE ? undefined : fetchSubscription,
    submitAction: DEMO_MODE ? undefined : submitSubscriptionActionApi,
  };
}
