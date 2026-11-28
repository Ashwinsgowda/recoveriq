// AI Agents monitoring page types.
// Private chain-of-thought is never exposed. Only concise decision summaries
// and supporting evidence are surfaced.

export type AgentId =
  | "revenue_detective"
  | "root_cause_analyst"
  | "recovery_strategist"
  | "recovery_executor"
  | "recovery_auditor";

export type AgentStatus =
  | "idle"
  | "running"
  | "paused"
  | "error"
  | "disabled";

// Distinguishes how a decision was made — displayed clearly in the UI.
export type DecisionKind =
  | "llm_reasoning"      // LLM-generated inference
  | "ml_prediction"      // ML model (e.g. probability score)
  | "deterministic";     // Rule-based policy — no model involved

export type ActivityOutcome =
  | "success"
  | "partial"
  | "skipped"
  | "failed"
  | "pending";

export type ValidationStatus =
  | "passed"
  | "flagged"
  | "unvalidated";

// ---- Agent definition ----

export interface AgentDefinition {
  id: AgentId;
  name: string;
  role: string;
  description: string;
  model?: string;        // e.g. "gpt-4o-mini" — only shown for LLM agents
  provider?: string;     // e.g. "OpenAI"
  decisionKind: DecisionKind;
}

// ---- Agent runtime state ----

export interface AgentState {
  id: AgentId;
  status: AgentStatus;
  lastRunAt: string | null;    // ISO
  processedCases: number;
  successCount: number;
  failureCount: number;
  avgDurationMs: number;
}

// ---- Activity event ----

export interface ActivityInputSummary {
  caseId: string;
  transactionId: string;
  amountPaise?: number;
  failureCategory?: string;
  contextFields: { label: string; value: string }[];
}

export interface ActivityOutputSummary {
  decisionLabel: string;         // e.g. "Retry recommended"
  decisionKind: DecisionKind;
  confidence?: number;           // 0–100; only for ML predictions
  evidencePoints: string[];      // concise, no raw chain-of-thought
  validationStatus: ValidationStatus;
  validationDetail?: string;
}

export interface AgentActivity {
  id: string;
  agentId: AgentId;
  agentName: string;
  caseId: string;
  transactionId: string;
  task: string;
  outcome: ActivityOutcome;
  durationMs: number;
  startedAt: string;             // ISO
  inputSummary: ActivityInputSummary;
  outputSummary: ActivityOutputSummary;
  modelMetadata?: {
    model: string;
    provider: string;
    promptTokens?: number;
    completionTokens?: number;
    latencyMs?: number;
  };
  dataSource: "demo" | "live";
}

// ---- Page state ----

export interface AgentActivityFilters {
  agentId: AgentId | "all";
  outcome: ActivityOutcome | "all";
}
