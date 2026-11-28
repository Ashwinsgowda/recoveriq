// DEMO DATA — synthetic, deterministic (fixed seed).
// Audit records are immutable. Never edit or delete.
// Money is integer paise.

import type { AuditActor, AuditEventType, AuditRecord, AuditResult } from "@/types/audit";

// ---- Deterministic PRNG ----
function mulberry32(seed: number) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rng = mulberry32(0xdeadbeef);
const rand = () => rng();
const pick = <T>(arr: T[]) => arr[Math.floor(rand() * arr.length)];
const randInt = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1));

// ---- Reference data ----
const USERS: AuditActor[] = [
  { kind: "user",    id: "u-001", displayName: "Priya Sharma" },
  { kind: "user",    id: "u-002", displayName: "Arjun Mehta" },
  { kind: "agent",   id: "agent-revenue-detective",   displayName: "Revenue Detective" },
  { kind: "agent",   id: "agent-root-cause-analyst",  displayName: "Root Cause Analyst" },
  { kind: "agent",   id: "agent-recovery-strategist", displayName: "Recovery Strategist" },
  { kind: "agent",   id: "agent-recovery-executor",   displayName: "Recovery Executor" },
  { kind: "agent",   id: "agent-recovery-auditor",    displayName: "Recovery Auditor" },
  { kind: "system",  id: "system",   displayName: "RecoverIQ System" },
  { kind: "webhook", id: "rzp-hook", displayName: "Razorpay Webhook" },
];

const EVENT_CONFIGS: { type: AuditEventType; summaryFn: (caseId: string, txId: string) => string; metaFn: () => Record<string, string | number | boolean | null> }[] = [
  {
    type: "payment_state_change",
    summaryFn: (_, txId) => `Payment ${txId} transitioned from failed to pending_retry`,
    metaFn: () => ({ previousState: "failed", newState: "pending_retry", gatewayCode: pick(["INSUFFICIENT_FUNDS", "CARD_DECLINED", "NETWORK_ERROR"]) as string }),
  },
  {
    type: "ai_analysis",
    summaryFn: (caseId) => `AI root-cause analysis completed for case ${caseId}`,
    metaFn: () => ({ model: "gpt-4o", confidence: (rand() * 40 + 55).toFixed(1), tokensUsed: randInt(800, 2400), cached: rand() > 0.7 }),
  },
  {
    type: "policy_decision",
    summaryFn: (caseId) => `Policy engine evaluated case ${caseId}`,
    metaFn: () => ({ policyVersion: "v2.3", eligible: rand() > 0.25, reason: pick(["within_retry_limit", "cooldown_elapsed", "consent_valid", "amount_below_threshold"]) as string }),
  },
  {
    type: "approval",
    summaryFn: (caseId) => `Recovery approved for case ${caseId}`,
    metaFn: () => ({ approvedBy: pick(["u-001", "u-002"]) as string, requiresAuth: rand() > 0.5, amountPaise: randInt(5000_00, 250000_00) }),
  },
  {
    type: "recovery_execution",
    summaryFn: (caseId) => `Recovery execution triggered for case ${caseId}`,
    metaFn: () => ({ gateway: "razorpay", idempotencyKey: `idem-${Math.floor(rand() * 999999)}`, dryRun: rand() > 0.8, retryNumber: randInt(1, 3) }),
  },
  {
    type: "webhook_processing",
    summaryFn: (_, txId) => `Webhook event received for transaction ${txId}`,
    metaFn: () => ({ event: pick(["payment.captured", "payment.failed", "refund.created", "subscription.charged"]) as string, webhookId: `wh-${Math.floor(rand() * 999999)}`, processingMs: randInt(12, 340) }),
  },
  {
    type: "reconciliation",
    summaryFn: (_, txId) => `Reconciliation check completed for transaction ${txId}`,
    metaFn: () => ({ matchStatus: pick(["matched", "matched", "matched", "discrepancy"]) as string, gatewayAmountPaise: randInt(5000_00, 200000_00), ledgerAmountPaise: randInt(5000_00, 200000_00) }),
  },
  {
    type: "setting_change",
    summaryFn: () => `Recovery policy configuration updated`,
    metaFn: () => ({ section: pick(["retry_policy", "consent_settings", "recovery_policy"]) as string, changedBy: pick(["u-001", "u-002"]) as string, requiresAuth: true }),
  },
  {
    type: "user_action",
    summaryFn: (caseId) => `User manually stopped recovery for case ${caseId}`,
    metaFn: () => ({ action: "stop_recovery", reason: pick(["customer_requested", "policy_override", "duplicate_case"]) as string }),
  },
];

const RESULTS: AuditResult[] = ["success", "success", "success", "failure", "pending", "skipped"];

function makeId(prefix: string, n: number) {
  return `${prefix}-${String(n).padStart(5, "0")}`;
}

function makeTimestamp(hoursAgo: number): string {
  return new Date(Date.now() - hoursAgo * 60 * 60 * 1000).toISOString();
}

export const DEMO_AUDIT_RECORDS: AuditRecord[] = Array.from({ length: 120 }, (_, i) => {
  const cfg = pick(EVENT_CONFIGS);
  const caseId = makeId("CASE", randInt(1, 60));
  const txId = makeId("TXN", randInt(1, 200));
  const actorPool = cfg.type === "webhook_processing"
    ? USERS.filter(u => u.kind === "webhook")
    : cfg.type === "ai_analysis"
    ? USERS.filter(u => u.kind === "agent")
    : cfg.type === "setting_change" || cfg.type === "approval"
    ? USERS.filter(u => u.kind === "user")
    : USERS;
  const result = cfg.type === "setting_change" ? "success" : pick(RESULTS);
  return {
    id: makeId("AUD", i + 1),
    timestamp: makeTimestamp(rand() * 72),
    actor: pick(actorPool),
    eventType: cfg.type,
    caseId: ["payment_state_change", "webhook_processing", "reconciliation"].includes(cfg.type) ? undefined : caseId,
    transactionId: txId,
    actionId: cfg.type === "recovery_execution" ? makeId("ACT", randInt(1, 300)) : undefined,
    result,
    summary: cfg.summaryFn(caseId, txId),
    metadata: cfg.metaFn(),
    durationMs: randInt(8, 1200),
    dataSource: "demo" as const,
  };
}).sort((a, b) => b.timestamp.localeCompare(a.timestamp));

export function getAuditRecords() {
  return Promise.resolve(DEMO_AUDIT_RECORDS);
}
