import { apiGet } from "@/lib/api-client";
import type { DashboardData } from "@/types/dashboard";

export function fetchDashboard(from: string, to: string): Promise<DashboardData> {
  return apiGet<DashboardData>("/api/dashboard", {
    from: from || undefined,
    to: to || undefined,
  });
}
