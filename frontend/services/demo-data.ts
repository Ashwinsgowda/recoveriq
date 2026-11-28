// DEMO DATA — synthetic, deterministic (fixed seed). Not real merchant data.
// Money is integer paise. Recovered revenue = verified captures only.
//
// This is the single, centralized demo-data provider. Components never hardcode
// values; they consume DashboardData produced here and shaped by the pure
// service functions in recovery-metrics.ts.

import {
  computeActivity,
  computeFailureDistribution,
  computeKpis,
  computeOpportunities,
  computeRecoveryOutcome,
  computeTrend,
} from "@/services/recovery-metrics";
import type {
  DashboardData,
  DemoTransaction,
  FailureReason,
  RecoveryEvent,
} from "@/types/dashboard";

export const DEMO_RANGE = { from: "2026-06-01", to: "2026-11-15" } as const;

const MERCHANTS = [
  "Globex Corp",
  "Initech LLC",
  "Umbrella Inc",
  "Hooli",
  "Pied Piper",
  "Vandelay Inc",
  "Soylent Co",
  "Stark Industries",
];

const REASONS: FailureReason[] = [
  "insufficient_funds",
  "expired_card",
  "network_error",
  "fraud_block",
  "card_declined",
  "incorrect_cvv",
];

// Deterministic PRNG so demo output is stable across renders.
function mulberry32(seed: number) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Outcome = "recovered" | "in_progress" | "failed_final" | "written_off";

function pickOutcome(r: number): Outcome {
  if (r < 0.45) return "recovered";
  if (r < 0.75) return "in_progress";
  if (r < 0.9) return "failed_final";
  return "written_off";
}

interface Dataset {
  transactions: DemoTransaction[];
  recoveryEvents: RecoveryEvent[];
}

function generateDataset(): Dataset {
  const rand = mulberry32(20261116);
  const pick = <T>(arr: readonly T[]) => arr[Math.floor(rand() * arr.length)];
  const transactions: DemoTransaction[] = [];
  const recoveryEvents: RecoveryEvent[] = [];
  const startMs = new Date(DEMO_RANGE.from).getTime();
  const endMs = new Date(DEMO_RANGE.to).getTime();
  const span = endMs - startMs;
  let eventSeq = 0;

  const pushEvent = (e: Omit<RecoveryEvent, "id">) =>
    recoveryEvents.push({
      id: `EV-${String(10000 + eventSeq++).padStart(5, "0")}`,
      ...e,
    });

  for (let i = 0; i < 72; i++) {
    const id = `TXN-${String(1000 + i).padStart(4, "0")}`;
    const merchant = pick(MERCHANTS);
    // ₹500 – ₹1,50,000, whole-rupee amounts.
    const amountPaise = Math.round((50_000 + rand() * 14_950_000) / 100) * 100;
    const timestamp = new Date(startMs + rand() * span).toISOString();

    if (rand() < 0.32) {
      const reason = pick(REASONS);
      const aiScore = Math.round(35 + rand() * 60);
      transactions.push({
        id,
        merchant,
        amountPaise,
        status: "failed",
        timestamp,
        failureReason: reason,
        aiScore,
      });

      const at = (days: number) =>
        new Date(new Date(timestamp).getTime() + days * 86_400_000).toISOString();
      pushEvent({
        transactionId: id,
        merchant,
        type: "ai_diagnosis",
        timestamp: at(1),
        actor: "Recovery AI",
      });

      const outcome = pickOutcome(rand());
      if (outcome === "written_off") continue;

      if (outcome === "recovered") {
        const attempts = 1 + Math.floor(rand() * 2);
        for (let a = 0; a < attempts; a++) {
          pushEvent({
            transactionId: id,
            merchant,
            type: "recovery_attempt",
            method: rand() < 0.5 ? "retry" : "message",
            timestamp: at(2 + a),
            actor: "Dunning engine",
          });
        }
        pushEvent({
          transactionId: id,
          merchant,
          type: "approval",
          timestamp: at(2 + attempts),
          actor: "Analyst · A. Morgan",
        });
        pushEvent({
          transactionId: id,
          merchant,
          type: "verified_capture",
          amountPaise,
          timestamp: at(2 + attempts + 1),
          actor: "Payment gateway",
        });
      } else if (outcome === "in_progress") {
        const attempts = 1 + Math.floor(rand() * 2);
        for (let a = 0; a < attempts; a++) {
          pushEvent({
            transactionId: id,
            merchant,
            type: "recovery_attempt",
            method: rand() < 0.5 ? "retry" : "message",
            timestamp: at(2 + a),
            actor: "Dunning engine",
          });
        }
      } else {
        // failed_final: 3 attempts, no capture.
        for (let a = 0; a < 3; a++) {
          pushEvent({
            transactionId: id,
            merchant,
            type: "recovery_attempt",
            method: rand() < 0.5 ? "retry" : "message",
            timestamp: at(2 + a),
            actor: "Dunning engine",
          });
        }
      }
    } else {
      transactions.push({ id, merchant, amountPaise, status: "captured", timestamp });
    }
  }

  return { transactions, recoveryEvents };
}

const DEMO = generateDataset();

function inRange(iso: string, fromMs: number, toMsInclusive: number) {
  const ts = new Date(iso).getTime();
  return ts >= fromMs && ts <= toMsInclusive;
}

export interface DashboardQuery {
  from: string;
  to: string;
}

/** Returns demo dashboard data filtered to [from, to]. Simulates network latency. */
export async function getDashboardData({
  from,
  to,
}: DashboardQuery): Promise<DashboardData> {
  await new Promise((resolve) => setTimeout(resolve, 450));

  const fromMs = new Date(from).getTime();
  const toMs = new Date(to).getTime();
  if (Number.isNaN(fromMs) || Number.isNaN(toMs)) {
    throw new Error("Invalid date range.");
  }
  if (fromMs > toMs) {
    throw new Error("Start date must be before the end date.");
  }
  const toMsInclusive = toMs + 86_400_000; // include the full end day

  const transactions = DEMO.transactions.filter((t) =>
    inRange(t.timestamp, fromMs, toMsInclusive)
  );
  const recoveryEvents = DEMO.recoveryEvents.filter((e) =>
    inRange(e.timestamp, fromMs, toMsInclusive)
  );
  const failed = transactions.filter((t) => t.status === "failed");

  return {
    generatedAt: new Date().toISOString(),
    range: { from, to },
    kpis: computeKpis(transactions, recoveryEvents),
    trend: computeTrend(transactions, recoveryEvents, from, to),
    failureDistribution: computeFailureDistribution(failed),
    recoveryOutcome: computeRecoveryOutcome(failed, recoveryEvents),
    opportunities: computeOpportunities(failed, recoveryEvents),
    activity: computeActivity(transactions, recoveryEvents),
  };
}
