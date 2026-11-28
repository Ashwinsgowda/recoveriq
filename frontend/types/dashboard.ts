// Domain types for the RecoverIQ dashboard.
// All money values are integer paise (1 INR = 100 paise).
// Recovered revenue = verified successful payment capture only.
// Retries and messages sent are NEVER counted as recovered revenue.

export type Paise = number;

export type TransactionStatus = "captured" | "failed";

export type FailureReason =
  | "insufficient_funds"
  | "expired_card"
  | "network_error"
  | "fraud_block"
  | "card_declined"
  | "incorrect_cvv";

export interface DemoTransaction {
  id: string;
  merchant: string;
  amountPaise: Paise;
  status: TransactionStatus;
  timestamp: string; // ISO
  failureReason?: FailureReason;
  /** AI recovery likelihood score, 0-100. Present only on failed transactions. */
  aiScore?: number;
}

export type RecoveryEventType =
  | "ai_diagnosis"
  // A retry or dunning message. NOT recovered revenue.
  | "recovery_attempt"
  | "approval"
  // A verified successful payment capture. This is the only source of recovered revenue.
  | "verified_capture";

export interface RecoveryEvent {
  id: string;
  transactionId: string;
  merchant: string;
  type: RecoveryEventType;
  /** attempt method for recovery_attempt: "retry" (charge retry) or "message" (dunning). */
  method?: "retry" | "message";
  /** captured amount, present only for verified_capture. */
  amountPaise?: Paise;
  timestamp: string; // ISO
  actor: string;
}

export interface DashboardKpis {
  totalTransactionValuePaise: Paise;
  totalTransactionsCount: number;
  revenueAtRiskPaise: Paise;
  verifiedRecoveredRevenuePaise: Paise;
  recoveryRate: number; // 0-100, verified recovered / revenue at risk
  activeRecoveryCases: number;
  failedPaymentsCount: number;
}

export interface RecoveryTrendPoint {
  period: string;
  atRiskPaise: Paise;
  recoveredPaise: Paise;
  attemptedPaise: Paise; // retries + messages — NOT recovered
}

export interface FailureDistributionSlice {
  reason: FailureReason;
  label: string;
  count: number;
  valuePaise: Paise;
}

export type RecoveryOutcome =
  | "recovered"
  | "in_progress"
  | "failed_final"
  | "written_off";

export interface RecoveryOutcomeSlice {
  outcome: RecoveryOutcome;
  label: string;
  count: number;
  valuePaise: Paise;
}

export interface RecoveryOpportunity {
  id: string;
  merchant: string;
  amountPaise: Paise;
  reason: FailureReason;
  reasonLabel: string;
  daysOverdue: number;
  aiScore: number;
  expectedRecoveryPaise: Paise;
  suggestedAction: string;
  status: "open" | "in_progress" | "blocked";
}

export type ActivityType =
  | "payment_failure"
  | "ai_diagnosis"
  | "approval"
  | "recovery_attempt"
  | "verified_capture";

export interface ActivityEvent {
  id: string;
  type: ActivityType;
  title: string;
  description: string;
  merchant: string;
  amountPaise?: Paise;
  timestamp: string; // ISO
  actor: string;
}

export interface DashboardData {
  generatedAt: string;
  range: { from: string; to: string };
  kpis: DashboardKpis;
  trend: RecoveryTrendPoint[];
  failureDistribution: FailureDistributionSlice[];
  recoveryOutcome: RecoveryOutcomeSlice[];
  opportunities: RecoveryOpportunity[];
  activity: ActivityEvent[];
}
