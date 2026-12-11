"use client";

import { useCallback, useEffect, useState } from "react";
import { DEMO_MODE } from "@/lib/api-client";
import { fetchDashboard } from "@/lib/api-services/dashboard-api";
import { getDashboardData } from "@/services/demo-data";
import type { DashboardData } from "@/types/dashboard";

interface State {
  data: DashboardData | null;
  loading: boolean;
  error: Error | null;
}

export function useDashboardData(from: string, to: string) {
  const [state, setState] = useState<State>({
    data: null,
    loading: true,
    error: null,
  });
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setState((prev) => ({ ...prev, loading: true, error: null }));

    const fetch = DEMO_MODE
      ? getDashboardData({ from, to })
      : fetchDashboard(from, to);

    fetch
      .then((data) => {
        if (!cancelled) setState({ data, loading: false, error: null });
      })
      .catch((err: unknown) => {
        if (!cancelled)
          setState({ data: null, loading: false, error: err as Error });
      });
    return () => {
      cancelled = true;
    };
  }, [from, to, nonce]);

  const refetch = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    const handler = () => refetch();
    window.addEventListener("recoveriq:payment-captured", handler);
    return () => window.removeEventListener("recoveriq:payment-captured", handler);
  }, [refetch]);

  return { ...state, refetch };
}
