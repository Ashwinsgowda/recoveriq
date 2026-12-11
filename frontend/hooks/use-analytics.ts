"use client";

import * as React from "react";
import { DEMO_MODE } from "@/lib/api-client";
import { fetchAnalytics } from "@/lib/api-services/analytics-api";
import { getAnalyticsData } from "@/services/analytics-demo-data";
import type { AnalyticsData, ExperimentConfig } from "@/types/analytics";

const DEFAULT_CONFIG: ExperimentConfig = {
  cohort:      "all",
  from:        DEMO_MODE ? "2026-06-01" : "",
  to:          DEMO_MODE ? "2026-11-30" : "",
  includeDemo: true,
};

export function useAnalytics() {
  const [config,  setConfig]  = React.useState<ExperimentConfig>(DEFAULT_CONFIG);
  const [data,    setData]    = React.useState<AnalyticsData | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error,   setError]   = React.useState<Error | null>(null);

  const load = React.useCallback(async (cfg: ExperimentConfig) => {
    setLoading(true);
    setError(null);
    try {
      const result = DEMO_MODE
        ? await getAnalyticsData(cfg)
        : await fetchAnalytics(cfg);
      setData(result);
    } catch (e) {
      setError(e instanceof Error ? e : new Error("Failed to load analytics"));
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => { load(config); }, [config, load]);

  return { data, loading, error, config, setConfig, refetch: () => load(config) };
}
