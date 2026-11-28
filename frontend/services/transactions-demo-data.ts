// DEMO DATA — synthetic, deterministic (fixed seed). Not real merchant data.
// Money is integer paise. This is the centralized data service for the
// Transactions page; components never hardcode values.

import type {
  FailureCategory,
  PaymentMethod,
  RetryAttempt,
  RetryOutcome,
  Transaction,
  TransactionEvent,
  TransactionStatus,
} from "@/types/transactions";

export const DEMO_RANGE = { from: "2026-06-01", to: "2026-11-15" } as const;

const CUSTOMERS = [
  { name: "Aarav Sharma", email: "aarav.sharma@example.in" },
  { name: "Diya Patel", email: "diya.patel@example.in" },
  { name: "Vihaan Reddy", email: "vihaan.reddy@example.in" },
  { name: "Ananya Iyer", email: "ananya.iyer@example.in" },
  { name: "Kabir Nair", email: "kabir.nair@example.in" },
  { name: "Ishaan Gupta", email: "ishaan.gupta@example.in" },
  { name: "Saanvi Mehta", email: "saanvi.mehta@example.in" },
  { name: "Arjun Rao", email: "arjun.rao@example.in" },
  { name: "Myra Singh", email: "myra.singh@example.in" },
  { name: "Reyansh Das", email: "reyansh.das@example.in" },
  { name: "Globex Corp", email: "billing@globex.example.com" },
  { name: "Initech LLC", email: "accounts@initech.example.com" },
];

const METHODS: PaymentMethod[] = [
  "card",
  "upi",
  "netbanking",
  "wallet",
  "emandate",
];

const REASONS: FailureCategory[] = [
  "insufficient_funds",
  "expired_card",
  "network_error",
  "fraud_block",
  "card_declined",
  "incorrect_cvv",
];

const FAILURE_LABELS: Record<FailureCategory, string> = {
  insufficient_funds: "Insufficient funds",
  expired_card: "Expired card",
  network_error: "Network error",
  fraud_block: "Fraud block",
  card_declined: "Card declined",
  incorrect_cvv: "Incorrect CVV",
};

export function failureCategoryLabel(reason: FailureCategory): string {
  return FAILURE_LABELS[reason];
}

function mulberry32(seed: number) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function generateTransactions(
  seed: number,
  count: number,
  idOffset: number,
  recent = false
): Transaction[] {
  const rand = mulberry32(seed);
  const pick = <T>(arr: readonly T[]) => arr[Math.floor(rand() * arr.length)];
  const out: Transaction[] = [];
  const startMs = recent
    ? Date.now() - 7 * 86_400_000
    : new Date(DEMO_RANGE.from).getTime();
  const spanMs = recent
    ? 7 * 86_400_000
    : new Date(DEMO_RANGE.to).getTime() - startMs;
  let evSeq = 0;
  const evId = () => `EV-${String(30000 + evSeq++).padStart(5, "0")}`;

  for (let i = 0; i < count; i++) {
    const customer = pick(CUSTOMERS);
    const id = `TXN-${idOffset + i}`;
    const amountPaise = Math.round((50_000 + rand() * 14_950_000) / 100) * 100;
    const method = pick(METHODS);
    const createdMs = startMs + rand() * spanMs;
    const createdAt = new Date(createdMs).toISOString();
    const at = (mins: number) =>
      new Date(createdMs + mins * 60_000).toISOString();
    const r = rand();
    const events: TransactionEvent[] = [];
    const retryHistory: RetryAttempt[] = [];
    events.push({
      id: evId(),
      type: "created",
      label: "Payment created",
      timestamp: at(0),
      actor: "Checkout",
    });

    let status: TransactionStatus;
    let failureReason: FailureCategory | undefined;
    let recoveryEligible = false;
    let recoveryIneligibleReason: string | undefined;
    let recoveryCaseId: string | undefined;

    if (r < 0.5) {
      status = "captured";
      events.push({ id: evId(), type: "authorized", label: "Authorized", timestamp: at(1), actor: "Payment gateway" });
      events.push({ id: evId(), type: "captured", label: "Captured", description: "Payment captured successfully", timestamp: at(2), actor: "Payment gateway" });
    } else if (r < 0.75) {
      status = "failed";
      failureReason = pick(REASONS);
      events.push({ id: evId(), type: "authorized", label: "Authorized", timestamp: at(1), actor: "Payment gateway" });
      events.push({ id: evId(), type: "failed", label: "Payment failed", description: FAILURE_LABELS[failureReason], timestamp: at(2), actor: "Payment gateway" });
      events.push({ id: evId(), type: "diagnosis", label: "AI diagnosis", description: `Score ${30 + Math.floor(rand() * 70)}/100`, timestamp: at(60), actor: "Recovery AI" });
      const retries = 1 + Math.floor(rand() * 3);
      for (let k = 0; k < retries; k++) {
        const m: "retry" | "message" = rand() < 0.5 ? "retry" : "message";
        const outcome: RetryOutcome = rand() < 0.3 ? "success" : "failed";
        const ts = at(120 + k * 60);
        events.push({ id: evId(), type: m === "retry" ? "retry" : "message", label: m === "retry" ? "Charge retried" : "Dunning message sent", timestamp: ts, actor: "Dunning engine" });
        retryHistory.push({ id: evId(), timestamp: ts, method: m, outcome, actor: "Dunning engine" });
      }
      const ageDays = (Date.now() - createdMs) / 86_400_000;
      if (failureReason === "fraud_block") {
        recoveryEligible = false;
        recoveryIneligibleReason = "Fraud block — manual review required";
      } else if (ageDays > 60) {
        recoveryEligible = false;
        recoveryIneligibleReason = "Past 60-day recovery window";
      } else {
        recoveryEligible = true;
        recoveryCaseId = `RC-${50001 + (idOffset - 10001) + i}`;
      }
    } else if (r < 0.85) {
      status = "pending";
      events.push({ id: evId(), type: "authorized", label: "Authorized", timestamp: at(1), actor: "Payment gateway" });
    } else if (r < 0.93) {
      status = "refunded";
      events.push({ id: evId(), type: "authorized", label: "Authorized", timestamp: at(1), actor: "Payment gateway" });
      events.push({ id: evId(), type: "captured", label: "Captured", timestamp: at(2), actor: "Payment gateway" });
      events.push({ id: evId(), type: "refunded", label: "Refunded", description: "Full refund issued", timestamp: at(1440), actor: "Analyst · A. Morgan" });
    } else {
      status = "cancelled";
      events.push({ id: evId(), type: "cancelled", label: "Cancelled", description: "Payment cancelled before capture", timestamp: at(1), actor: "Customer" });
    }

    out.push({
      id,
      customerId: `CUS-${1001 + (i % 20)}`,
      customerName: customer.name,
      customerEmail: customer.email,
      amountPaise,
      paymentMethod: method,
      status,
      failureReason,
      createdAt,
      events,
      retryHistory,
      recoveryEligible,
      recoveryIneligibleReason,
      recoveryCaseId,
    });
  }

  return out;
}

const DEMO = generateTransactions(424242, 120, 10001);

/** Loads all demo transactions (simulated latency). */
export async function getTransactions(): Promise<Transaction[]> {
  await new Promise((r) => setTimeout(r, 350));
  return DEMO.map((t) => ({
    ...t,
    events: [...t.events],
    retryHistory: [...t.retryHistory],
  }));
}

export async function getTransactionById(id: string): Promise<Transaction | undefined> {
  await new Promise((r) => setTimeout(r, 200));
  return DEMO.find((t) => t.id === id);
}

/** Generates fresh demo transactions (used by the "Generate demo" button). */
export function generateDemoTransactions(count = 5): Transaction[] {
  return generateTransactions(Date.now() % 100000, count, 80001, true);
}
