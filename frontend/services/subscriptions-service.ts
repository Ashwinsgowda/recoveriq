// Subscriptions — filter, sort, paginate, KPIs, and backend action stubs.
// Financial execution belongs to the backend. The UI submits intent; the
// backend validates retry limits, cooldowns, consent and idempotency.

import type {
  SubActionKind,
  SubActionResult,
  Subscription,
  SubscriptionFilters,
  SubscriptionKpis,
  SubscriptionSort,
  SubscriptionSortKey,
} from "@/types/subscriptions";

// ---- KPIs ----

export function computeSubscriptionKpis(subs: Subscription[]): SubscriptionKpis {
  const activeCount = subs.filter((s) => s.status === "active").length;
  const failedRenewals = subs.filter(
    (s) => s.status === "past_due" || s.status === "unpaid"
  );
  const failedRenewalsCount = failedRenewals.length;
  const revenueAtRiskPaise = failedRenewals.reduce(
    (sum, s) => sum + s.amountPaise, 0
  );
  const recoveredSubs = subs.filter((s) => s.recoveryStatus === "recovered");
  const recoveredRenewalsCount = recoveredSubs.length;
  const recoveredRevenuePaise = recoveredSubs.reduce(
    (sum, s) => sum + s.amountPaise, 0
  );
  return {
    activeCount,
    failedRenewalsCount,
    revenueAtRiskPaise,
    recoveredRenewalsCount,
    recoveredRevenuePaise,
  };
}

// ---- Filter ----

export function filterSubscriptions(
  subs: Subscription[],
  f: SubscriptionFilters
): Subscription[] {
  const q = f.search.trim().toLowerCase();
  return subs.filter((s) => {
    if (q) {
      const hay = `${s.id} ${s.customerName} ${s.customerEmail} ${s.planName}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (f.status !== "all" && s.status !== f.status) return false;
    if (f.recoveryStatus !== "all" && s.recoveryStatus !== f.recoveryStatus) return false;
    if (f.interval !== "all" && s.interval !== f.interval) return false;
    return true;
  });
}

// ---- Sort ----

export function sortSubscriptions(
  subs: Subscription[],
  sort: SubscriptionSort
): Subscription[] {
  const { key, dir } = sort;
  const mul = dir === "asc" ? 1 : -1;
  return [...subs].sort((a, b) => {
    let cmp = 0;
    switch (key as SubscriptionSortKey) {
      case "id":          cmp = (a.id ?? "").localeCompare(b.id ?? ""); break;
      case "customer":    cmp = (a.customerName ?? "").localeCompare(b.customerName ?? ""); break;
      case "amount":      cmp = a.amountPaise - b.amountPaise; break;
      case "nextBilling": cmp = (a.nextBillingDate ?? "").localeCompare(b.nextBillingDate ?? ""); break;
      case "retryCount":  cmp = a.retryCount - b.retryCount; break;
      case "status":      cmp = (a.status ?? "").localeCompare(b.status ?? ""); break;
      default:            cmp = 0;
    }
    return cmp * mul;
  });
}

// ---- Paginate ----

export interface PageResult<T> {
  items: T[];
  total: number;
  page: number;
  totalPages: number;
}

export function paginateSubscriptions(
  subs: Subscription[],
  page: number,
  pageSize: number
): PageResult<Subscription> {
  const total = subs.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize;
  return {
    items: subs.slice(start, start + pageSize),
    total,
    page: safePage,
    totalPages,
  };
}

// ---- Backend action stubs ----
// Replace each with a real fetch() to your backend.
// The backend owns retry budget, cooldown, consent checks and idempotency keys.

export async function submitSubscriptionAction(
  subscriptionId: string,
  action: SubActionKind,
  demoMode: boolean
): Promise<SubActionResult> {
  await new Promise((r) => setTimeout(r, 500));

  if (demoMode) {
    const msgs: Record<SubActionKind, string> = {
      analyse_renewal:  "Dry run: AI renewal analysis would be queued. No real API call made.",
      schedule_retry:   "Dry run: Retry would be scheduled after cooldown validation. No real API call made.",
      send_reminder:    "Dry run: Approved payment reminder would be dispatched. No real API call made.",
      stop_recovery:    "Dry run: Recovery would be halted. No real API call made.",
    };
    return { outcome: "dry_run", message: msgs[action] };
  }

  // --- PRODUCTION: replace with real fetch ---
  // const res = await fetch(`/api/subscriptions/${subscriptionId}/action`, {
  //   method: "POST",
  //   headers: { "Content-Type": "application/json" },
  //   body: JSON.stringify({ action }),
  // });
  // if (!res.ok) {
  //   const err = await res.json().catch(() => ({}));
  //   return { outcome: "error", message: err.message ?? "Backend error", errorCode: String(res.status) };
  // }
  // return res.json();

  return {
    outcome: "error",
    message: "Backend not connected. Enable demo mode or connect a backend.",
    errorCode: "NO_BACKEND",
  };
}
