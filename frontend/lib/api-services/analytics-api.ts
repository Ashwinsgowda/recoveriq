import { apiGet } from "@/lib/api-client";
import type { AnalyticsData, ExperimentConfig } from "@/types/analytics";

export function fetchAnalytics(cfg: ExperimentConfig): Promise<AnalyticsData> {
  return apiGet<AnalyticsData>("/api/analytics", {
    cohort: cfg.cohort,
    from: cfg.from || undefined,
    to: cfg.to || undefined,
    includeDemo: cfg.includeDemo,
  });
}
