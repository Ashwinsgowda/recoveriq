import { apiGet, apiPost, type PaginatedResponse } from "@/lib/api-client";
import type {
  SubActionKind,
  SubActionResult,
  Subscription,
  SubscriptionFilters,
  SubscriptionKpis,
  SubscriptionSort,
} from "@/types/subscriptions";

export interface SubscriptionsPageResponse {
  kpis: SubscriptionKpis;
  page: PaginatedResponse<Subscription>;
}

export function fetchSubscriptions(
  filters: SubscriptionFilters,
  sort: SubscriptionSort,
  page: number,
  pageSize: number,
): Promise<SubscriptionsPageResponse> {
  return apiGet<SubscriptionsPageResponse>("/api/subscriptions", {
    search: filters.search || undefined,
    status: filters.status !== "all" ? filters.status : undefined,
    recoveryStatus: filters.recoveryStatus !== "all" ? filters.recoveryStatus : undefined,
    interval: filters.interval !== "all" ? filters.interval : undefined,
    page,
    pageSize,
    sortBy: sort.key === "nextBilling" ? "nextBilling"
          : sort.key === "amount" ? "amount"
          : sort.key === "status" ? "status"
          : "nextBilling",
    sortDir: sort.dir,
  });
}

export function fetchSubscription(id: string): Promise<Subscription> {
  return apiGet<Subscription>(`/api/subscriptions/${id}`);
}

export function submitSubscriptionActionApi(
  id: string,
  action: SubActionKind,
  dryRun: boolean,
): Promise<SubActionResult> {
  return apiPost<SubActionResult>(
    `/api/subscriptions/${id}/action`,
    { action },
    { dryRun },
  );
}
