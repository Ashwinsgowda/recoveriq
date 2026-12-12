// Recovery Center types.
// Money is integer paise throughout. Never count retries or messages as recovered.
// All financial actions must be validated server-side.

export type RecoveryCaseStatus =
  | "open"           // AI diagnosed, no approval yet
  | "approved"       // Policy-approved, waiting execution
  | "executing"      // Execution in flight
  | "recovered"      // Verified capture received from gateway
  | "failed"         // All attempts exhausted or hard failure
  | "stopped"        // Manually stopped
  | "ineligible";    // Policy rejected

export type RiskCategory =
  | "high"
  | "medium"
  | "low";

export type RecoveryAction =
  | "analyse"
  | "approve"
  | "execute"
  | "stop"
  | "hinglish_outreach"
  | "mandate_retry"
  | "checkout_nudge";

export type TimelineEventKind =
  | "case_opened"
  | "ai_analysis"
  | "ai_recommendation"
  | "policy_check"
  | "policy_approved"
  | "policy_rejected"
  | "execution_started"
  | "execution_attempt"
  | "gateway_response"
  | "verified_capture"
  | "case_stopped"
  | "case_failed";

export interface TimelineEvent {
  id: string;
  kind: TimelineEventKind;
  label: string;
  detail?: string;
  actor: string;       // "Recovery AI" | "Policy Engine" | "Payment Gateway" | analyst name
  actorKind: "ai" | "policy" | "gateway" | "human";
  timestamp: string;   // ISO
  amountPaise?: number;
}

export interface AiDiagnosis {
  rootCause: string;
  confidence: number;      // 0-100
  evidencePoints: string[];
  recommendation: string;
  recommendedAction: "retry_charge" | "send_link" | "manual_review" | "write_off";
  recommendedActionLabel: string;
  estimatedWindowClose: string; // ISO — after this, recovery window closes
  isDemoResponse: boolean;
}

export interface PolicyEligibility {
  eligible: boolean;
  ruleName: string;
  reason: string;
  maxRetries: number;
  retriesUsed: number;
  cooldownRemainingMs: number;
  requiresManualApproval: boolean;
}

export interface RecoveryCase {
  id: string;             // RC-XXXXX
  transactionId: string;  // TXN-XXXXX
  customerId: string;
  customerName: string;
  customerEmail: string;
  amountPaise: number;
  failureCategory: string;
  failureCategoryLabel: string;
  mlProbability: number;        // 0-100
  expectedRecoveryPaise: number;
  priority: "critical" | "high" | "medium" | "low";
  riskCategory: RiskCategory;
  status: RecoveryCaseStatus;
  createdAt: string;
  updatedAt: string;
  diagnosis: AiDiagnosis | null;
  policyEligibility: PolicyEligibility | null;
  timeline: TimelineEvent[];
  // Backend-action gating — the UI reads these; it never decides itself
  canApprove: boolean;
  canExecute: boolean;
  canStop: boolean;
}

// ---- Filter + sort ----

export interface RecoveryCaseFilters {
  search: string;
  status: RecoveryCaseStatus | "all";
  risk: RiskCategory | "all";
  minProbability: number;    // 0
  minAmountPaise: number;    // 0
}

export type RecoveryCaseSortKey =
  | "id"
  | "amount"
  | "probability"
  | "expectedRecovery"
  | "createdAt"
  | "priority";

export interface RecoveryCaseSort {
  key: RecoveryCaseSortKey;
  dir: "asc" | "desc";
}

// ---- Backend action response ----

export type ActionOutcome = "success" | "dry_run" | "error" | "rejected";

export interface ActionResult {
  outcome: ActionOutcome;
  message: string;
  updatedCase?: RecoveryCase;
  errorCode?: string;
}

export interface BatchRecoveryRequest {
  maxCases: number;
  minProbability: number;
  autoApprove: boolean;
  respectStoppingRules: boolean;
  channel: "auto" | "hinglish_voice";
}

export interface BatchCaseResult {
  caseId: string;
  customerName: string;
  amountPaise: number;
  mlProbability: number;
  intervention: string;
  outcome: "recovered" | "stopped" | "failed" | "skipped";
  reason: string;
  recoveredPaise: number;
}

export interface BatchRecoveryResponse {
  evaluatedCount: number;
  recoveredCount: number;
  stoppedCount: number;
  failedCount: number;
  totalRecoveredPaise: number;
  batchAuditId: string;
  stoppingRulesApplied: string[];
  results: BatchCaseResult[];
}
