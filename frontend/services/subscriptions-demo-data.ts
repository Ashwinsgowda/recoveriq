// DEMO DATA — synthetic, deterministic, clearly labelled.
// dataSource = "demo" on every record.
// Razorpay Test Mode data would have dataSource = "razorpay_test" and come
// from the Razorpay Subscriptions API — not from this file.
// Money is integer paise.

import type {
  BillingHistoryEntry,
  BillingInterval,
  CustomerCommunication,
  FailedRenewalEvent,
  FailedRenewalReason,
  RecoveryAction,
  Subscription,
  SubscriptionRecoveryStatus,
  SubscriptionStatus,
} from "@/types/subscriptions";

export const DEMO_MODE = true;

// ---- PRNG ----
function mulberry32(seed: number) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- Reference data ----

const CUSTOMERS = [
  { name: "Aarav Sharma",   email: "aarav.sharma@example.in",    id: "CUS-1001" },
  { name: "Diya Patel",     email: "diya.patel@example.in",      id: "CUS-1002" },
  { name: "Vihaan Reddy",   email: "vihaan.reddy@example.in",    id: "CUS-1003" },
  { name: "Ananya Iyer",    email: "ananya.iyer@example.in",     id: "CUS-1004" },
  { name: "Kabir Nair",     email: "kabir.nair@example.in",      id: "CUS-1005" },
  { name: "Globex Corp",    email: "billing@globex.example.com", id: "CUS-1006" },
  { name: "Initech LLC",    email: "accounts@initech.example.com", id: "CUS-1007" },
  { name: "Saanvi Mehta",   email: "saanvi.mehta@example.in",   id: "CUS-1008" },
  { name: "Reyansh Das",    email: "reyansh.das@example.in",    id: "CUS-1009" },
  { name: "Myra Singh",     email: "myra.singh@example.in",     id: "CUS-1010" },
];

const PLANS: { name: string; description: string; interval: BillingInterval; paise: number }[] = [
  { name: "Starter",    description: "Up to 100 orders/month",     interval: "monthly",     paise:  49900 },
  { name: "Growth",     description: "Up to 1,000 orders/month",   interval: "monthly",     paise: 199900 },
  { name: "Scale",      description: "Up to 10,000 orders/month",  interval: "monthly",     paise: 499900 },
  { name: "Enterprise", description: "Unlimited orders",           interval: "quarterly",   paise: 1499900 },
  { name: "Starter",    description: "Up to 100 orders/month",     interval: "yearly",      paise: 499900 },
  { name: "Growth",     description: "Up to 1,000 orders/month",   interval: "yearly",      paise: 1999900 },
];

const FAILURE_REASONS: { key: FailedRenewalReason; label: string }[] = [
  { key: "insufficient_funds", label: "Insufficient funds" },
  { key: "expired_card",       label: "Expired card" },
  { key: "network_error",      label: "Network error" },
  { key: "card_declined",      label: "Card declined" },
  { key: "emandate_revoked",   label: "eMandate revoked" },
  { key: "bank_blocked",       label: "Bank blocked" },
];

export function failureReasonLabel(key: FailedRenewalReason | string): string {
  return FAILURE_REASONS.find((r) => r.key === key)?.label ?? key;
}

const COMM_SUBJECTS: Record<string, string> = {
  initial:  "Payment failed — please update your details",
  reminder: "Reminder: your subscription renewal failed",
  final:    "Final notice: action required to keep your subscription",
  success:  "Great news — your subscription has been renewed",
};

// ---- Builder ----

function buildSubscription(idx: number, rand: () => number): Subscription {
  const pick = <T>(arr: T[]) => arr[Math.floor(rand() * arr.length)];
  const startMs = new Date("2026-01-01").getTime() + rand() * 300 * 86_400_000;
  const at = (offsetMs: number) => new Date(startMs + offsetMs).toISOString();

  const customer = pick(CUSTOMERS);
  const plan     = pick(PLANS);
  const id       = `SUB-${20001 + idx}`;

  const cycleMs: Record<BillingInterval, number> = {
    monthly:     30 * 86_400_000,
    quarterly:   90 * 86_400_000,
    half_yearly: 180 * 86_400_000,
    yearly:      365 * 86_400_000,
  };

  // Status distribution
  const sv = rand();
  let status: SubscriptionStatus;
  if      (sv < 0.50) status = "active";
  else if (sv < 0.65) status = "past_due";
  else if (sv < 0.73) status = "unpaid";
  else if (sv < 0.82) status = "paused";
  else if (sv < 0.92) status = "cancelled";
  else                status = "trialing";

  const isFailed = status === "past_due" || status === "unpaid";
  const retryCount = isFailed ? Math.floor(rand() * 3) + 1 : 0;
  const maxRetries = 3;

  // Recovery status
  let recoveryStatus: SubscriptionRecoveryStatus = "not_applicable";
  if (isFailed) {
    const rv = rand();
    if      (rv < 0.20) recoveryStatus = "open";
    else if (rv < 0.35) recoveryStatus = "analysing";
    else if (rv < 0.50) recoveryStatus = "retry_scheduled";
    else if (rv < 0.65) recoveryStatus = "reminder_sent";
    else if (rv < 0.80) recoveryStatus = "recovered";
    else if (rv < 0.90) recoveryStatus = "failed";
    else                recoveryStatus = "stopped";
  } else if (status === "unpaid") {
    recoveryStatus = "failed";
  }

  const failureEntry = isFailed ? pick(FAILURE_REASONS) : undefined;

  // Next billing date
  const cycleLen = cycleMs[plan.interval];
  const nextBillingDate = isFailed
    ? at(cycleLen - 5 * 86_400_000)
    : at(cycleLen + rand() * cycleLen);

  // Billing history (3–6 entries)
  const historyCount = 3 + Math.floor(rand() * 4);
  const billingHistory: BillingHistoryEntry[] = [];
  for (let h = 0; h < historyCount; h++) {
    const entryMs = startMs + h * cycleLen;
    const isLast = h === historyCount - 1;
    const hStatus: BillingHistoryEntry["status"] =
      isLast && isFailed ? "failed" :
      rand() < 0.05      ? "refunded" : "paid";
    billingHistory.push({
      id:          `BH-${String(idx * 10 + h).padStart(6, "0")}`,
      date:        new Date(entryMs).toISOString(),
      amountPaise: plan.paise,
      status:      hStatus,
      invoiceId:   `INV-${String(90000 + idx * 10 + h).padStart(7, "0")}`,
      failureReason: hStatus === "failed" ? failureEntry?.key : undefined,
    });
  }

  // Failed renewal events
  const failedRenewalEvents: FailedRenewalEvent[] = [];
  if (isFailed && failureEntry) {
    for (let r = 0; r < retryCount; r++) {
      failedRenewalEvents.push({
        id:          `FRE-${String(idx * 10 + r).padStart(6, "0")}`,
        date:        at(cycleLen + r * 2 * 86_400_000),
        amountPaise: plan.paise,
        reason:      failureEntry.key,
        reasonLabel: failureEntry.label,
        retryNumber: r + 1,
        gatewayCode: `RZPY_${failureEntry.key.toUpperCase().slice(0, 6)}`,
      });
    }
  }

  // Recovery actions
  const recoveryActions: RecoveryAction[] = [];
  if (isFailed) {
    recoveryActions.push({
      id:          `RA-${String(idx * 10).padStart(6, "0")}`,
      kind:        "ai_analysis",
      label:       "AI analysis completed",
      detail:      `Failure root cause: ${failureEntry?.label ?? "unknown"}. Retry recommended.`,
      actorKind:   "ai",
      actor:       "Recovery AI",
      timestamp:   at(cycleLen + 2 * 3600_000),
      isDemoAction: true,
    });
    if (["retry_scheduled", "reminder_sent", "recovered", "failed"].includes(recoveryStatus)) {
      recoveryActions.push({
        id:          `RA-${String(idx * 10 + 1).padStart(6, "0")}`,
        kind:        "retry_scheduled",
        label:       "Retry scheduled",
        detail:      "Charge retry queued after cooldown period.",
        actorKind:   "policy",
        actor:       "Policy Engine",
        timestamp:   at(cycleLen + 4 * 3600_000),
        isDemoAction: true,
      });
    }
    if (["reminder_sent", "recovered"].includes(recoveryStatus)) {
      recoveryActions.push({
        id:          `RA-${String(idx * 10 + 2).padStart(6, "0")}`,
        kind:        "reminder_sent",
        label:       "Payment reminder sent",
        detail:      "Email reminder dispatched via dunning engine.",
        actorKind:   "human",
        actor:       "Dunning Engine",
        timestamp:   at(cycleLen + 24 * 3600_000),
        isDemoAction: true,
      });
    }
    if (recoveryStatus === "recovered") {
      recoveryActions.push({
        id:          `RA-${String(idx * 10 + 3).padStart(6, "0")}`,
        kind:        "recovery_succeeded",
        label:       "Renewal captured",
        detail:      "Payment captured by gateway. Subscription renewed.",
        actorKind:   "gateway",
        actor:       "Payment Gateway",
        timestamp:   at(cycleLen + 30 * 3600_000),
        isDemoAction: true,
      });
    }
    if (recoveryStatus === "stopped") {
      recoveryActions.push({
        id:          `RA-${String(idx * 10 + 4).padStart(6, "0")}`,
        kind:        "recovery_stopped",
        label:       "Recovery stopped",
        detail:      "Manually stopped by analyst.",
        actorKind:   "human",
        actor:       "Analyst",
        timestamp:   at(cycleLen + 48 * 3600_000),
        isDemoAction: true,
      });
    }
  }

  // Customer communications
  const communications: CustomerCommunication[] = [];
  if (isFailed) {
    communications.push({
      id:         `COM-${String(idx * 10).padStart(6, "0")}`,
      channel:    "email",
      subject:    COMM_SUBJECTS.initial,
      sentAt:     at(cycleLen + 1 * 3600_000),
      status:     rand() < 0.7 ? "opened" : "delivered",
      templateId: "dunning_v2_initial",
    });
    if (retryCount > 1) {
      communications.push({
        id:         `COM-${String(idx * 10 + 1).padStart(6, "0")}`,
        channel:    "sms",
        subject:    COMM_SUBJECTS.reminder,
        sentAt:     at(cycleLen + 48 * 3600_000),
        status:     rand() < 0.6 ? "delivered" : "sent",
        templateId: "dunning_v2_reminder_sms",
      });
    }
    if (recoveryStatus === "recovered") {
      communications.push({
        id:         `COM-${String(idx * 10 + 2).padStart(6, "0")}`,
        channel:    "email",
        subject:    COMM_SUBJECTS.success,
        sentAt:     at(cycleLen + 32 * 3600_000),
        status:     "delivered",
        templateId: "renewal_success_v1",
      });
    }
  }

  return {
    id,
    customerId:                customer.id,
    customerName:              customer.name,
    customerEmail:             customer.email,
    planName:                  plan.name,
    planDescription:           plan.description,
    interval:                  plan.interval,
    amountPaise:               plan.paise,
    status,
    recoveryStatus,
    nextBillingDate,
    startedAt:                 at(0),
    retryCount,
    maxRetries,
    failedRenewalReason:       failureEntry?.key,
    failedRenewalReasonLabel:  failureEntry?.label,
    billingHistory,
    failedRenewalEvents,
    recoveryActions,
    communications,
    canAnalyse:       isFailed && recoveryStatus === "open",
    canScheduleRetry: isFailed && ["open", "analysing"].includes(recoveryStatus) && retryCount < maxRetries,
    canSendReminder:  isFailed && !["stopped", "recovered", "failed"].includes(recoveryStatus),
    canStopRecovery:  isFailed && !["stopped", "recovered", "failed", "not_applicable"].includes(recoveryStatus),
    dataSource:       "demo",
  };
}

// ---- Build dataset ----

const DEMO_SUBS = (() => {
  const rand = mulberry32(0xcafebabe);
  return Array.from({ length: 50 }, (_, i) => buildSubscription(i, rand));
})();

// ---- Public API ----

export async function getSubscriptions(): Promise<Subscription[]> {
  await new Promise((r) => setTimeout(r, 300));
  return DEMO_SUBS.map((s) => ({ ...s }));
}

export async function getSubscriptionById(id: string): Promise<Subscription | undefined> {
  await new Promise((r) => setTimeout(r, 150));
  return DEMO_SUBS.find((s) => s.id === id);
}
