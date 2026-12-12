// Recovery Center — filter, sort, paginate (pure functions, no side effects).
// Action calls are stubs that return dry-run results in demo mode.
// In production, replace the stubs with real fetch() calls to the backend.
// The UI NEVER approves or executes financial operations independently.

import type {
  ActionResult,
  RecoveryAction,
  RecoveryCase,
  RecoveryCaseFilters,
  RecoveryCaseSort,
  RecoveryCaseSortKey,
} from "@/types/recovery";

// ---- Filter ----

export function filterCases(
  cases: RecoveryCase[],
  f: RecoveryCaseFilters
): RecoveryCase[] {
  const q = f.search.trim().toLowerCase();
  return cases.filter((c) => {
    if (q) {
      const haystack = `${c.id} ${c.transactionId} ${c.customerName} ${c.customerEmail}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    if (f.status !== "all" && c.status !== f.status) return false;
    if (f.risk !== "all" && c.riskCategory !== f.risk) return false;
    if (c.mlProbability < f.minProbability) return false;
    if (c.amountPaise < f.minAmountPaise) return false;
    return true;
  });
}

// ---- Sort ----

const PRIORITY_ORDER: Record<RecoveryCase["priority"], number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
};

export function sortCases(
  cases: RecoveryCase[],
  sort: RecoveryCaseSort
): RecoveryCase[] {
  const { key, dir } = sort;
  const mul = dir === "asc" ? 1 : -1;
  return [...cases].sort((a, b) => {
    let cmp = 0;
    switch (key as RecoveryCaseSortKey) {
      case "id":               cmp = a.id.localeCompare(b.id); break;
      case "amount":           cmp = a.amountPaise - b.amountPaise; break;
      case "probability":      cmp = a.mlProbability - b.mlProbability; break;
      case "expectedRecovery": cmp = a.expectedRecoveryPaise - b.expectedRecoveryPaise; break;
      case "createdAt":        cmp = a.createdAt.localeCompare(b.createdAt); break;
      case "priority":         cmp = PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority]; break;
      default:                 cmp = 0;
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

export function paginateCases(
  cases: RecoveryCase[],
  page: number,
  pageSize: number
): PageResult<RecoveryCase> {
  const total = cases.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize;
  return {
    items: cases.slice(start, start + pageSize),
    total,
    page: safePage,
    totalPages,
  };
}

// ---- Backend action stubs ----
// Replace each with a real fetch() call to your backend.
// The backend owns retry limits, cooldowns, idempotency and consent checks.

/** Sends an action request to the backend (or returns a dry-run result). */
export async function submitAction(
  caseId: string,
  action: RecoveryAction,
  demoMode: boolean
): Promise<ActionResult> {
  // Simulate network latency
  await new Promise((r) => setTimeout(r, 600));

  if (demoMode) {
    const dryRunMessages: Record<RecoveryAction, string> = {
      analyse:           "Dry run: AI analysis would be queued. No real API call made.",
      approve:           "Dry run: Policy approval would be recorded. No real API call made.",
      execute:           "Dry run: Recovery execution would be submitted to the payment gateway. No real API call made.",
      stop:              "Dry run: Recovery would be halted. No real API call made.",
      hinglish_outreach: "Dry run: Hinglish WhatsApp/Voice outreach would be queued. No real API call made.",
      mandate_retry:     "Dry run: Mandate retry window would be queued. No real API call made.",
      checkout_nudge:    "Dry run: Checkout drop-off UPI nudge would be queued. No real API call made.",
    };
    return { outcome: "dry_run", message: dryRunMessages[action] };
  }

  // --- PRODUCTION: replace below with real fetch ---
  // const res = await fetch(`/api/recovery/${caseId}/action`, {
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
