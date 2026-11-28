// DEMO DATA — synthetic, deterministic.
// No private chain-of-thought is included. Summaries are concise decision
// records. dataSource = "demo" on every record.
// In production, replace getAgentActivities() with a real backend fetch.

import type {
  AgentActivity,
  AgentDefinition,
  AgentId,
  AgentState,
  ActivityOutcome,
  DecisionKind,
} from "@/types/ai-agents";

export const DEMO_MODE = true;

// ---- Agent catalogue ----

export const AGENT_DEFINITIONS: AgentDefinition[] = [
  {
    id:           "revenue_detective",
    name:         "Revenue Detective",
    role:         "Pattern detection & anomaly identification",
    description:  "Scans transaction streams to surface unusual failure patterns, cohort anomalies and revenue-at-risk signals across the merchant portfolio.",
    model:        "gpt-4o-mini",
    provider:     "OpenAI",
    decisionKind: "llm_reasoning",
  },
  {
    id:           "root_cause_analyst",
    name:         "Root Cause Analyst",
    role:         "Payment failure diagnosis",
    description:  "Analyses individual failed payments, correlates gateway codes with historical patterns, and produces a structured failure diagnosis with supporting evidence.",
    model:        "gpt-4o-mini",
    provider:     "OpenAI",
    decisionKind: "llm_reasoning",
  },
  {
    id:           "recovery_strategist",
    name:         "Recovery Strategist",
    role:         "Recovery action recommendation",
    description:  "Uses ML probability scores and failure context to recommend the next-best recovery action. Scores are deterministic model outputs; recommendations may use LLM formatting.",
    model:        "RecoverIQ-ML-v2",
    provider:     "Internal",
    decisionKind: "ml_prediction",
  },
  {
    id:           "recovery_executor",
    name:         "Recovery Executor",
    role:         "Policy-gated execution",
    description:  "Applies deterministic policy rules (retry budget, cooldown, idempotency, consent) to gate and schedule approved recovery actions. No LLM or ML involved.",
    decisionKind: "deterministic",
  },
  {
    id:           "recovery_auditor",
    name:         "Recovery Auditor",
    role:         "Outcome validation & compliance",
    description:  "Validates recovery outcomes against policy, reconciles captured amounts, and flags anomalies for manual review.",
    decisionKind: "deterministic",
  },
];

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

// ---- Per-agent task templates ----

const TASKS: Record<AgentId, string[]> = {
  revenue_detective: [
    "Scan failure cohort for pattern anomalies",
    "Identify at-risk revenue segment",
    "Correlate failure spike with acquirer downtime",
    "Flag unusual card-decline cluster",
  ],
  root_cause_analyst: [
    "Diagnose payment failure root cause",
    "Correlate gateway error code with issuer data",
    "Assess retry feasibility from failure signal",
    "Validate diagnosis against historical pattern",
  ],
  recovery_strategist: [
    "Score recovery probability",
    "Select next-best action from strategy matrix",
    "Estimate expected recovery value",
    "Rank recovery opportunity by urgency",
  ],
  recovery_executor: [
    "Apply retry budget policy",
    "Check cooldown constraint before execution",
    "Validate idempotency key",
    "Gate recovery action against consent record",
  ],
  recovery_auditor: [
    "Validate captured amount against invoice",
    "Reconcile recovery outcome with policy",
    "Flag anomalous capture amount",
    "Audit retry sequence for policy compliance",
  ],
};

const EVIDENCE_POOL: Record<AgentId, string[]> = {
  revenue_detective: [
    "Failure rate up 2.3× vs 7-day average in this cohort.",
    "3 acquirers showing correlated timeout spikes.",
    "Card-declined cluster isolated to a single issuer BIN.",
    "No prior fraud signals in affected transactions.",
  ],
  root_cause_analyst: [
    "Gateway returned SOFT_DECLINE — issuer did not provide reason code.",
    "Card expiry date matches token expiry — card update required.",
    "Network timeout during authorisation — not a card or issuer decline.",
    "Customer has 2 prior successful retries after 4-day gap.",
  ],
  recovery_strategist: [
    "ML model v2.1 scored 74% recovery probability (threshold: 40%).",
    "Similar cohort recovered in 68% of cases with retry-after-payday.",
    "Customer has active payment method on file — link dispatch feasible.",
    "Retry within 48 h has historically yielded 2× success rate for this failure type.",
  ],
  recovery_executor: [
    "Retry budget: 1 of 3 retries used.",
    "Cooldown period elapsed (72 h since last attempt).",
    "Idempotency key validated — no duplicate execution risk.",
    "Consent record confirmed for automated retry.",
  ],
  recovery_auditor: [
    "Captured amount matches invoice total exactly.",
    "Recovery completed within policy window (day 12 of 30).",
    "No anomalous amount delta detected.",
    "Audit sequence consistent with approved action plan.",
  ],
};

const DECISIONS: Record<AgentId, { label: string; kind: DecisionKind }[]> = {
  revenue_detective: [
    { label: "Anomaly cluster flagged for review",    kind: "llm_reasoning" },
    { label: "No significant pattern detected",       kind: "llm_reasoning" },
    { label: "Revenue risk signal escalated",         kind: "llm_reasoning" },
  ],
  root_cause_analyst: [
    { label: "Root cause: insufficient funds",        kind: "llm_reasoning" },
    { label: "Root cause: expired card token",        kind: "llm_reasoning" },
    { label: "Root cause: network timeout",           kind: "llm_reasoning" },
    { label: "Diagnosis: issuer soft decline",        kind: "llm_reasoning" },
  ],
  recovery_strategist: [
    { label: "Retry recommended (probability: 74%)", kind: "ml_prediction" },
    { label: "Send payment-update link",              kind: "ml_prediction" },
    { label: "Write-off recommended (prob: 12%)",    kind: "ml_prediction" },
    { label: "Manual review required",               kind: "ml_prediction" },
  ],
  recovery_executor: [
    { label: "Retry approved and scheduled",         kind: "deterministic" },
    { label: "Retry blocked — cooldown active",      kind: "deterministic" },
    { label: "Retry blocked — budget exhausted",     kind: "deterministic" },
    { label: "Reminder dispatched",                  kind: "deterministic" },
  ],
  recovery_auditor: [
    { label: "Outcome validated — compliant",        kind: "deterministic" },
    { label: "Amount anomaly flagged",               kind: "deterministic" },
    { label: "Policy breach detected — escalated",   kind: "deterministic" },
    { label: "Audit passed — case closed",           kind: "deterministic" },
  ],
};

const FAILURE_CATEGORIES = [
  "Insufficient funds", "Expired card", "Network error",
  "Card declined", "Incorrect CVV", "eMandate revoked",
];

// ---- Build activity records ----

function buildActivity(
  idx: number,
  rand: () => number,
  baseMs: number
): AgentActivity {
  const pick = <T>(arr: T[]) => arr[Math.floor(rand() * arr.length)];
  const agentDef = pick(AGENT_DEFINITIONS);
  const agentId  = agentDef.id;
  const caseId   = `RC-${50001 + Math.floor(rand() * 60)}`;
  const txnId    = `TXN-${10001 + Math.floor(rand() * 120)}`;
  const durationMs = Math.floor(400 + rand() * 4600);
  const startedAt  = new Date(baseMs - idx * Math.floor(rand() * 900_000 + 60_000)).toISOString();

  const ov = rand();
  const outcome: ActivityOutcome =
    ov < 0.70 ? "success" :
    ov < 0.80 ? "partial" :
    ov < 0.88 ? "skipped" :
    ov < 0.95 ? "failed"  : "pending";

  const task   = pick(TASKS[agentId]);
  const dec    = pick(DECISIONS[agentId]);
  const evPool = EVIDENCE_POOL[agentId];
  const evCount = 2 + Math.floor(rand() * 2);
  const evidencePoints = Array.from(
    new Set(Array.from({ length: evCount }, () => pick(evPool)))
  );

  const confidence =
    agentDef.decisionKind === "ml_prediction"
      ? Math.round(30 + rand() * 65)
      : undefined;

  const validation: AgentActivity["outputSummary"]["validationStatus"] =
    outcome === "success" ? "passed" :
    outcome === "failed"  ? "flagged" : "unvalidated";

  const amountPaise = Math.round((100_000 + rand() * 4_900_000) / 100) * 100;

  const contextFields: AgentActivity["inputSummary"]["contextFields"] = [
    { label: "Failure category", value: pick(FAILURE_CATEGORIES) },
    { label: "Amount",           value: `₹${(amountPaise / 100).toLocaleString("en-IN")}` },
    { label: "Days since failure", value: `${1 + Math.floor(rand() * 20)} days` },
  ];
  if (agentDef.decisionKind === "ml_prediction") {
    contextFields.push({ label: "Feature vector", value: "12 features (not shown)" });
  }

  return {
    id:          `ACT-${String(100000 + idx).padStart(6, "0")}`,
    agentId,
    agentName:   agentDef.name,
    caseId,
    transactionId: txnId,
    task,
    outcome,
    durationMs,
    startedAt,
    inputSummary: {
      caseId,
      transactionId: txnId,
      amountPaise,
      failureCategory: pick(FAILURE_CATEGORIES),
      contextFields,
    },
    outputSummary: {
      decisionLabel:    dec.label,
      decisionKind:     dec.kind,
      confidence,
      evidencePoints,
      validationStatus: validation,
      validationDetail: validation === "flagged"
        ? "Outcome deviated from expected policy path. Flagged for manual review."
        : undefined,
    },
    modelMetadata: agentDef.model ? {
      model:            agentDef.model,
      provider:         agentDef.provider ?? "Internal",
      promptTokens:     agentDef.decisionKind === "llm_reasoning" ? Math.floor(400 + rand() * 800) : undefined,
      completionTokens: agentDef.decisionKind === "llm_reasoning" ? Math.floor(80 + rand() * 320) : undefined,
      latencyMs:        durationMs,
    } : undefined,
    dataSource: "demo",
  };
}

// ---- Build agent states ----

function buildAgentStates(activities: AgentActivity[]): AgentState[] {
  return AGENT_DEFINITIONS.map((def) => {
    const mine = activities.filter((a) => a.agentId === def.id);
    const successes = mine.filter((a) => a.outcome === "success").length;
    const failures  = mine.filter((a) => a.outcome === "failed").length;
    const durations = mine.map((a) => a.durationMs);
    const avgDurationMs = durations.length
      ? Math.round(durations.reduce((s, d) => s + d, 0) / durations.length)
      : 0;
    const lastRun = mine.reduce<string | null>((latest, a) =>
      !latest || a.startedAt > latest ? a.startedAt : latest, null);

    const sv = Math.random();
    const status: AgentState["status"] =
      def.id === "recovery_executor" ? "running" :
      sv < 0.7 ? "idle" : sv < 0.85 ? "running" : "paused";

    return {
      id:              def.id,
      status,
      lastRunAt:       lastRun,
      processedCases:  mine.length,
      successCount:    successes,
      failureCount:    failures,
      avgDurationMs,
    };
  });
}

// ---- Build dataset ----

const BASE_MS = Date.now();
const rand    = mulberry32(0xabcdef01);
const DEMO_ACTIVITIES: AgentActivity[] = Array.from(
  { length: 80 },
  (_, i) => buildActivity(i, rand, BASE_MS)
).sort((a, b) => b.startedAt.localeCompare(a.startedAt));

const DEMO_AGENT_STATES: AgentState[] = buildAgentStates(DEMO_ACTIVITIES);

// ---- Public API ----

export async function getAgentStates(): Promise<AgentState[]> {
  await new Promise((r) => setTimeout(r, 200));
  return DEMO_AGENT_STATES.map((s) => ({ ...s }));
}

export async function getAgentActivities(): Promise<AgentActivity[]> {
  await new Promise((r) => setTimeout(r, 300));
  return DEMO_ACTIVITIES.map((a) => ({ ...a }));
}
