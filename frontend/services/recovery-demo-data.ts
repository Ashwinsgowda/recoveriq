// DEMO DATA — synthetic, deterministic (fixed seed).
// Demo responses are only used when demoMode = true.
// In production mode the UI shows no fabricated AI results.
// Money is integer paise.

import type {
  AiDiagnosis,
  PolicyEligibility,
  RecoveryCase,
  RecoveryCaseStatus,
  RiskCategory,
  TimelineEvent,
} from "@/types/recovery";

export const DEMO_MODE = true; // flip to false to disable fabricated AI results

// ---- Deterministic PRNG (mulberry32) ----
function mulberry32(seed: number) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- Static reference data ----

const CUSTOMERS = [
  { name: "Aarav Sharma",   email: "aarav.sharma@example.in",  id: "CUS-1001" },
  { name: "Diya Patel",     email: "diya.patel@example.in",    id: "CUS-1002" },
  { name: "Vihaan Reddy",   email: "vihaan.reddy@example.in",  id: "CUS-1003" },
  { name: "Ananya Iyer",    email: "ananya.iyer@example.in",   id: "CUS-1004" },
  { name: "Kabir Nair",     email: "kabir.nair@example.in",    id: "CUS-1005" },
  { name: "Globex Corp",    email: "billing@globex.example.com", id: "CUS-1006" },
  { name: "Initech LLC",    email: "accounts@initech.example.com", id: "CUS-1007" },
  { name: "Saanvi Mehta",   email: "saanvi.mehta@example.in",  id: "CUS-1008" },
];

const FAILURE_CATEGORIES: { key: string; label: string }[] = [
  { key: "insufficient_funds", label: "Insufficient funds" },
  { key: "expired_card",       label: "Expired card" },
  { key: "network_error",      label: "Network error" },
  { key: "card_declined",      label: "Card declined" },
  { key: "incorrect_cvv",      label: "Incorrect CVV" },
];

const ROOT_CAUSES: Record<string, string> = {
  insufficient_funds: "Account balance below payment amount at time of charge.",
  expired_card:       "Card expiry date passed. Gateway rejected the token.",
  network_error:      "Acquiring bank timeout during authorization window.",
  card_declined:      "Issuer soft-declined; no specific reason code returned.",
  incorrect_cvv:      "CVV mismatch on card-present verification.",
};

const RECOMMENDATIONS: Record<string, string> = {
  insufficient_funds: "Schedule retry 3–5 days from now, near typical payday.",
  expired_card:       "Send a card-update link to the customer before retrying.",
  network_error:      "Auto-retry via dunning within the next 24 hours.",
  card_declined:      "Send payment-update link; allow customer to switch method.",
  incorrect_cvv:      "Request CVV re-entry via secure hosted page.",
};

const EVIDENCE: Record<string, string[]> = {
  insufficient_funds: [
    "Previous successful charge 32 days ago suggests salary cycle.",
    "Customer has 2 prior successful retries after a 4-day gap.",
    "No fraud signals in the last 90 days.",
  ],
  expired_card: [
    "Card token expired 14 days ago.",
    "No alternative payment method on file.",
    "Customer last logged in 6 days ago — reachable.",
  ],
  network_error: [
    "Gateway timeout code 504 — not a card decline.",
    "3 similar timeouts from same acquirer in past hour.",
    "Payment amount is within normal range for this customer.",
  ],
  card_declined: [
    "Soft decline — issuer did not return a reason code.",
    "No prior decline history for this customer.",
    "Amount is consistent with historical spend.",
  ],
  incorrect_cvv: [
    "CVV mismatch returned; card itself is valid.",
    "Customer completed checkout on mobile — possible input error.",
    "No fraud signals; likely a typo.",
  ],
};

const ACTION_LABELS: Record<string, string> = {
  retry_charge:    "Retry charge",
  send_link:       "Send payment-update link",
  manual_review:   "Manual review",
  write_off:       "Write off",
};

function priority(
  prob: number,
  amountPaise: number
): RecoveryCase["priority"] {
  const rupees = amountPaise / 100;
  if (prob >= 70 && rupees >= 50_000) return "critical";
  if (prob >= 55 || rupees >= 20_000) return "high";
  if (prob >= 35) return "medium";
  return "low";
}

function risk(prob: number): RiskCategory {
  if (prob >= 60) return "low";   // high probability = low risk of non-recovery
  if (prob >= 35) return "medium";
  return "high";
}

// ---- Case generator ----

function buildCase(
  idx: number,
  rand: () => number,
  createdMs: number
): RecoveryCase {
  const pick = <T>(arr: T[]) => arr[Math.floor(rand() * arr.length)];
  const at = (mins: number) =>
    new Date(createdMs + mins * 60_000).toISOString();

  const customer  = pick(CUSTOMERS);
  const failure   = pick(FAILURE_CATEGORIES);
  const amountPaise = Math.round((30_000 + rand() * 19_970_000) / 100) * 100;
  const mlProb    = Math.round(20 + rand() * 75);
  const expectedRecoveryPaise = Math.round((mlProb / 100) * amountPaise);
  const id        = `RC-${50001 + idx}`;
  const txnId     = `TXN-${10001 + idx}`;

  // Status distribution
  const sv = rand();
  let status: RecoveryCaseStatus;
  if      (sv < 0.30) status = "open";
  else if (sv < 0.50) status = "approved";
  else if (sv < 0.60) status = "executing";
  else if (sv < 0.75) status = "recovered";
  else if (sv < 0.85) status = "failed";
  else if (sv < 0.92) status = "stopped";
  else                status = "ineligible";

  const eligible = status !== "ineligible";
  const retriesUsed = status === "open" ? 0 : Math.floor(rand() * 2) + 1;

  const diagAction = failure.key === "expired_card" || failure.key === "card_declined"
    ? "send_link"
    : failure.key === "insufficient_funds" || failure.key === "network_error"
    ? "retry_charge"
    : "manual_review";

  const diagnosis: AiDiagnosis = {
    rootCause:              ROOT_CAUSES[failure.key] ?? "Unknown failure.",
    confidence:             Math.round(50 + rand() * 45),
    evidencePoints:         EVIDENCE[failure.key] ?? [],
    recommendation:         RECOMMENDATIONS[failure.key] ?? "Review manually.",
    recommendedAction:      diagAction as AiDiagnosis["recommendedAction"],
    recommendedActionLabel: ACTION_LABELS[diagAction],
    estimatedWindowClose:   at(60 * 24 * (3 + Math.floor(rand() * 25))),
    isDemoResponse:         true,
  };

  const policyEligibility: PolicyEligibility = {
    eligible,
    ruleName:                 eligible ? "standard_recovery_v2" : "fraud_block_policy",
    reason:                   eligible
      ? "Payment within recovery window and retry budget."
      : "Case flagged for manual review. Auto-recovery blocked.",
    maxRetries:               3,
    retriesUsed,
    cooldownRemainingMs:      status === "executing" ? 1000 * 60 * 15 : 0,
    requiresManualApproval:   failure.key === "fraud_block",
  };

  // Build timeline
  let evSeq = idx * 100;
  const ev = (
    kind: TimelineEvent["kind"],
    label: string,
    actorKind: TimelineEvent["actorKind"],
    actor: string,
    minOffset: number,
    detail?: string,
    amountPaise?: number
  ): TimelineEvent => ({
    id:         `TEV-${String(evSeq++).padStart(6, "0")}`,
    kind,
    label,
    detail,
    actor,
    actorKind,
    timestamp:  at(minOffset),
    amountPaise,
  });

  const timeline: TimelineEvent[] = [
    ev("case_opened",       "Case opened",           "gateway", "Payment Gateway", 0,
      `Payment failed: ${failure.label}`),
    ev("ai_analysis",       "AI analysis started",   "ai",      "Recovery AI",    5),
    ev("ai_recommendation", "AI recommendation",     "ai",      "Recovery AI",    12,
      diagnosis.recommendation),
    ev("policy_check",      "Policy check",          "policy",  "Policy Engine",  13),
  ];

  if (!eligible) {
    timeline.push(
      ev("policy_rejected", "Policy rejected",       "policy",  "Policy Engine",  14,
        policyEligibility.reason)
    );
  } else {
    timeline.push(
      ev("policy_approved", "Policy approved",       "policy",  "Policy Engine",  14,
        policyEligibility.ruleName)
    );
    if (["approved", "executing", "recovered", "failed", "stopped"].includes(status)) {
      timeline.push(
        ev("execution_started", "Execution approved", "human", "Analyst · M. Kumar", 30,
          `Action: ${diagnosis.recommendedActionLabel}`)
      );
    }
    if (["executing", "recovered", "failed"].includes(status)) {
      timeline.push(
        ev("execution_attempt", "Recovery attempt", "gateway", "Payment Gateway", 45,
          "Charge submitted to acquirer")
      );
      timeline.push(
        ev("gateway_response", "Gateway response",   "gateway", "Payment Gateway", 46,
          status === "recovered" ? "Charge authorised" : "Charge declined — soft decline")
      );
    }
    if (status === "recovered") {
      timeline.push(
        ev("verified_capture", "Verified capture",   "gateway", "Payment Gateway", 50,
          "Payment captured successfully", amountPaise)
      );
    }
    if (status === "failed") {
      timeline.push(
        ev("case_failed",      "Case closed — failed", "policy", "Policy Engine", 240,
          "All retry attempts exhausted")
      );
    }
    if (status === "stopped") {
      timeline.push(
        ev("case_stopped",     "Recovery stopped",    "human",  "Analyst · P. Singh", 60,
          "Manually stopped by analyst")
      );
    }
  }

  const prio = priority(mlProb, amountPaise);
  const riskCat = risk(mlProb);

  return {
    id,
    transactionId:        txnId,
    customerId:           customer.id,
    customerName:         customer.name,
    customerEmail:        customer.email,
    amountPaise,
    failureCategory:      failure.key,
    failureCategoryLabel: failure.label,
    mlProbability:        mlProb,
    expectedRecoveryPaise,
    priority:             prio,
    riskCategory:         riskCat,
    status,
    createdAt:            at(0),
    updatedAt:            at(timeline.length * 10),
    diagnosis,
    policyEligibility,
    timeline,
    canApprove:  status === "open" && eligible,
    canExecute:  status === "approved",
    canStop:     status === "executing" || status === "approved",
  };
}

// ---- Build the demo dataset ----

const BASE_MS = new Date("2026-10-01T00:00:00Z").getTime();

function buildDataset(count: number): RecoveryCase[] {
  const rand = mulberry32(0xdeadbeef);
  return Array.from({ length: count }, (_, i) => {
    const createdMs = BASE_MS + rand() * 45 * 86_400_000;
    return buildCase(i, rand, createdMs);
  });
}

const DEMO_CASES = buildDataset(60);

// ---- Public API ----

/** Returns all demo recovery cases (simulated latency). */
export async function getRecoveryCases(): Promise<RecoveryCase[]> {
  await new Promise((r) => setTimeout(r, 300));
  return DEMO_CASES.map((c) => ({ ...c, timeline: [...c.timeline] }));
}

/** Returns one demo case by ID. */
export async function getRecoveryCaseById(
  id: string
): Promise<RecoveryCase | undefined> {
  await new Promise((r) => setTimeout(r, 150));
  return DEMO_CASES.find((c) => c.id === id);
}

/** Failure-category label helper. */
export function failureCategoryLabel(key: string): string {
  return FAILURE_CATEGORIES.find((f) => f.key === key)?.label ?? key;
}
