// Pure business calculations for the dashboard. No JSX here.
// Recovered revenue = verified captures only. Attempts (retries / messages)
// are tracked separately and never counted as recovered.

import { formatINRCompact } from "@/lib/format";
import type {
  ActivityEvent,
  DashboardKpis,
  DemoTransaction,
  FailureDistributionSlice,
  FailureReason,
  RecoveryEvent,
  RecoveryOpportunity,
  RecoveryOutcome,
  RecoveryOutcomeSlice,
  RecoveryTrendPoint,
} from "@/types/dashboard";

const MAX_ATTEMPTS = 3;
const WRITE_OFF_AGE_DAYS = 30;

const failureReasonLabels: Record<FailureReason, string> = {
  insufficient_funds: "Insufficient funds",
  expired_card: "Expired card",
  network_error: "Network error",
  fraud_block: "Fraud block",
  card_declined: "Card declined",
  incorrect_cvv: "Incorrect CVV",
};

const suggestedActions: Record<FailureReason, string> = {
  insufficient_funds: "Retry near expected payday",
  expired_card: "Request card update",
  network_error: "Auto-retry via dunning",
  fraud_block: "Manual review required",
  card_declined: "Send payment update link",
  incorrect_cvv: "Request CVV re-entry",
};

export function failureReasonLabel(reason: FailureReason): string {
  return failureReasonLabels[reason];
}

/** Derive the final outcome of a failed payment from its recovery events. */
export function deriveOutcome(
  txn: DemoTransaction,
  events: RecoveryEvent[]
): RecoveryOutcome {
  const txnEvents = events.filter((e) => e.transactionId === txn.id);
  if (txnEvents.some((e) => e.type === "verified_capture")) return "recovered";
  const attempts = txnEvents.filter((e) => e.type === "recovery_attempt").length;
  if (attempts >= MAX_ATTEMPTS) return "failed_final";
  if (attempts > 0) return "in_progress";
  const ageDays =
    (Date.now() - new Date(txn.timestamp).getTime()) / 86_400_000;
  return ageDays > WRITE_OFF_AGE_DAYS ? "written_off" : "in_progress";
}

export function computeKpis(
  transactions: DemoTransaction[],
  recoveryEvents: RecoveryEvent[]
): DashboardKpis {
  const totalTransactionValuePaise = transactions.reduce(
    (sum, t) => sum + t.amountPaise,
    0
  );
  const failed = transactions.filter((t) => t.status === "failed");
  const revenueAtRiskPaise = failed.reduce(
    (sum, t) => sum + t.amountPaise,
    0
  );
  const verifiedRecoveredRevenuePaise = recoveryEvents
    .filter((e) => e.type === "verified_capture")
    .reduce((sum, e) => sum + (e.amountPaise ?? 0), 0);
  const recoveryRate =
    revenueAtRiskPaise > 0
      ? (verifiedRecoveredRevenuePaise / revenueAtRiskPaise) * 100
      : 0;
  const activeRecoveryCases = failed.filter(
    (t) => deriveOutcome(t, recoveryEvents) === "in_progress"
  ).length;
  return {
    totalTransactionValuePaise,
    totalTransactionsCount: transactions.length,
    revenueAtRiskPaise,
    verifiedRecoveredRevenuePaise,
    recoveryRate,
    activeRecoveryCases,
    failedPaymentsCount: failed.length,
  };
}

export function computeTrend(
  transactions: DemoTransaction[],
  recoveryEvents: RecoveryEvent[],
  from: string,
  to: string
): RecoveryTrendPoint[] {
  const buckets = new Map<string, RecoveryTrendPoint>();
  const start = new Date(from);
  const end = new Date(to);
  const cursor = new Date(start.getFullYear(), start.getMonth(), 1);
  while (cursor <= end) {
    const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, "0")}`;
    const label = cursor.toLocaleDateString("en-IN", { month: "short" });
    buckets.set(key, {
      period: label,
      atRiskPaise: 0,
      recoveredPaise: 0,
      attemptedPaise: 0,
    });
    cursor.setMonth(cursor.getMonth() + 1);
  }

  const keyOf = (iso: string) => {
    const d = new Date(iso);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  };

  for (const t of transactions) {
    if (t.status !== "failed") continue;
    const bucket = buckets.get(keyOf(t.timestamp));
    if (bucket) bucket.atRiskPaise += t.amountPaise;
  }
  for (const e of recoveryEvents) {
    const bucket = buckets.get(keyOf(e.timestamp));
    if (!bucket) continue;
    if (e.type === "verified_capture") {
      bucket.recoveredPaise += e.amountPaise ?? 0;
    } else if (e.type === "recovery_attempt") {
      bucket.attemptedPaise += e.amountPaise ?? 0;
    }
  }
  return Array.from(buckets.values());
}

export function computeFailureDistribution(
  failed: DemoTransaction[]
): FailureDistributionSlice[] {
  const map = new Map<FailureReason, FailureDistributionSlice>();
  for (const t of failed) {
    const reason = t.failureReason ?? "card_declined";
    const slice =
      map.get(reason) ??
      ({
        reason,
        label: failureReasonLabels[reason],
        count: 0,
        valuePaise: 0,
      } as FailureDistributionSlice);
    slice.count += 1;
    slice.valuePaise += t.amountPaise;
    map.set(reason, slice);
  }
  return Array.from(map.values()).sort((a, b) => b.valuePaise - a.valuePaise);
}

export function computeRecoveryOutcome(
  failed: DemoTransaction[],
  recoveryEvents: RecoveryEvent[]
): RecoveryOutcomeSlice[] {
  const order: RecoveryOutcome[] = [
    "recovered",
    "in_progress",
    "failed_final",
    "written_off",
  ];
  const labels: Record<RecoveryOutcome, string> = {
    recovered: "Verified recovered",
    in_progress: "In progress",
    failed_final: "Failed final",
    written_off: "Written off",
  };
  const map = new Map<RecoveryOutcome, RecoveryOutcomeSlice>();
  for (const outcome of order) {
    map.set(outcome, {
      outcome,
      label: labels[outcome],
      count: 0,
      valuePaise: 0,
    });
  }
  for (const t of failed) {
    const outcome = deriveOutcome(t, recoveryEvents);
    const slice = map.get(outcome)!;
    slice.count += 1;
    slice.valuePaise += t.amountPaise;
  }
  return order.map((o) => map.get(o)!).filter((s) => s.count > 0);
}

export function computeOpportunities(
  failed: DemoTransaction[],
  recoveryEvents: RecoveryEvent[]
): RecoveryOpportunity[] {
  return failed
    .filter((t) => {
      const outcome = deriveOutcome(t, recoveryEvents);
      return outcome === "in_progress" || outcome === "written_off";
    })
    .map((t) => {
      const reason = t.failureReason ?? "card_declined";
      const aiScore = t.aiScore ?? 50;
      const daysOverdue = Math.max(
        0,
        Math.round((Date.now() - new Date(t.timestamp).getTime()) / 86_400_000)
      );
      const outcome = deriveOutcome(t, recoveryEvents);
      return {
        id: t.id,
        merchant: t.merchant,
        amountPaise: t.amountPaise,
        reason,
        reasonLabel: failureReasonLabels[reason],
        daysOverdue,
        aiScore,
        expectedRecoveryPaise: Math.round((aiScore / 100) * t.amountPaise),
        suggestedAction: suggestedActions[reason],
        status: outcome === "in_progress" ? "in_progress" : "open",
      } satisfies RecoveryOpportunity;
    })
    .sort((a, b) => b.expectedRecoveryPaise - a.expectedRecoveryPaise);
}

export function computeActivity(
  transactions: DemoTransaction[],
  recoveryEvents: RecoveryEvent[],
  limit = 14
): ActivityEvent[] {
  const txnById = new Map(transactions.map((t) => [t.id, t]));
  const events: ActivityEvent[] = [];

  for (const t of transactions) {
    if (t.status !== "failed") continue;
    const reason = t.failureReason ?? "card_declined";
    events.push({
      id: `fail-${t.id}`,
      type: "payment_failure",
      title: "Payment failed",
      description: failureReasonLabels[reason],
      merchant: t.merchant,
      amountPaise: t.amountPaise,
      timestamp: t.timestamp,
      actor: "Payment gateway",
    });
  }

  for (const e of recoveryEvents) {
    const txn = txnById.get(e.transactionId);
    switch (e.type) {
      case "ai_diagnosis": {
        const reason = txn?.failureReason ?? "card_declined";
        events.push({
          id: e.id,
          type: "ai_diagnosis",
          title: "AI diagnosis",
          description: `Score ${txn?.aiScore ?? 50}/100 · ${suggestedActions[reason]}`,
          merchant: e.merchant,
          timestamp: e.timestamp,
          actor: e.actor,
        });
        break;
      }
      case "recovery_attempt":
        events.push({
          id: e.id,
          type: "recovery_attempt",
          title: "Recovery attempt",
          description: e.method === "message" ? "Dunning message sent" : "Charge retried",
          merchant: e.merchant,
          timestamp: e.timestamp,
          actor: e.actor,
        });
        break;
      case "approval":
        events.push({
          id: e.id,
          type: "approval",
          title: "Recovery approved",
          description: `${e.actor} approved the action`,
          merchant: e.merchant,
          timestamp: e.timestamp,
          actor: e.actor,
        });
        break;
      case "verified_capture":
        events.push({
          id: e.id,
          type: "verified_capture",
          title: "Verified capture",
          description: "Failed payment captured successfully",
          merchant: e.merchant,
          amountPaise: e.amountPaise,
          timestamp: e.timestamp,
          actor: e.actor,
        });
        break;
    }
  }

  return events
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    .slice(0, limit);
}

/** Month-over-month change in verified recovered revenue, for the KPI trend. */
export function computeRecoveredMomTrend(
  trend: RecoveryTrendPoint[]
): { value: string; direction: "up" | "down" | "neutral"; label: string } | null {
  if (trend.length < 2) return null;
  const last = trend[trend.length - 1];
  const prev = trend[trend.length - 2];
  const delta = last.recoveredPaise - prev.recoveredPaise;

  if (prev.recoveredPaise === 0) {
    return delta > 0
      ? { value: `+${formatINRCompact(delta)}`, direction: "up", label: "vs last month" }
      : null;
  }
  const pct = (delta / prev.recoveredPaise) * 100;
  const direction = pct > 0.5 ? "up" : pct < -0.5 ? "down" : "neutral";
  return {
    value: `${pct > 0 ? "+" : ""}${pct.toFixed(1)}%`,
    direction,
    label: "vs last month",
  };
}
