// Subscriptions page types.
// Money is integer paise. Financial execution belongs to the backend only.
// Demo data is explicitly labelled; Razorpay Test Mode data is a future integration.

export type SubscriptionStatus =
  | "active"       // Billing normally
  | "past_due"     // Last renewal failed, within retry window
  | "paused"       // Intentionally paused by merchant or customer
  | "cancelled"    // Subscription ended
  | "trialing"     // Within free trial period
  | "unpaid";      // All retries exhausted, awaiting manual action

export type SubscriptionRecoveryStatus =
  | "not_applicable"  // Status is active / trialing / cancelled
  | "open"            // Failed renewal detected, awaiting analysis
  | "analysing"       // AI analysis in progress
  | "retry_scheduled" // Retry queued by backend
  | "reminder_sent"   // Dunning message dispatched
  | "recovered"       // Renewal captured successfully
  | "failed"          // All attempts exhausted
  | "stopped";        // Manually stopped

export type BillingInterval = "monthly" | "quarterly" | "half_yearly" | "yearly";

export type FailedRenewalReason =
  | "insufficient_funds"
  | "expired_card"
  | "network_error"
  | "card_declined"
  | "emandate_revoked"
  | "bank_blocked";

export type CommunicationChannel = "email" | "sms" | "whatsapp" | "in_app";

export type CommunicationStatus = "sent" | "delivered" | "opened" | "clicked" | "failed";

// ---- Sub-models ----

export interface BillingHistoryEntry {
  id: string;
  date: string;         // ISO
  amountPaise: number;
  status: "paid" | "failed" | "pending" | "refunded";
  invoiceId?: string;
  failureReason?: FailedRenewalReason;
}

export interface FailedRenewalEvent {
  id: string;
  date: string;
  amountPaise: number;
  reason: FailedRenewalReason;
  reasonLabel: string;
  retryNumber: number;   // 1-based
  gatewayCode?: string;
}

export interface RecoveryAction {
  id: string;
  kind: "ai_analysis" | "retry_scheduled" | "reminder_sent" | "recovery_stopped" | "recovery_succeeded";
  label: string;
  detail?: string;
  actorKind: "ai" | "policy" | "human" | "gateway";
  actor: string;
  timestamp: string;
  isDemoAction: boolean;
}

export interface CustomerCommunication {
  id: string;
  channel: CommunicationChannel;
  subject: string;
  sentAt: string;
  status: CommunicationStatus;
  templateId?: string;
}

export interface Subscription {
  id: string;               // SUB-XXXXX
  customerId: string;
  customerName: string;
  customerEmail: string;
  planName: string;
  planDescription: string;
  interval: BillingInterval;
  amountPaise: number;      // per billing cycle
  status: SubscriptionStatus;
  recoveryStatus: SubscriptionRecoveryStatus;
  nextBillingDate: string;  // ISO
  startedAt: string;        // ISO
  retryCount: number;       // renewals attempted since last failure
  maxRetries: number;
  failedRenewalReason?: FailedRenewalReason;
  failedRenewalReasonLabel?: string;
  billingHistory: BillingHistoryEntry[];
  failedRenewalEvents: FailedRenewalEvent[];
  recoveryActions: RecoveryAction[];
  communications: CustomerCommunication[];
  // Backend-gating flags — the UI reads these; it never decides itself
  canAnalyse: boolean;
  canScheduleRetry: boolean;
  canSendReminder: boolean;
  canStopRecovery: boolean;
  // Data-source clarity
  dataSource: "demo" | "razorpay_test" | "razorpay_live";
}

// ---- Filters / sort ----

export interface SubscriptionFilters {
  search: string;
  status: SubscriptionStatus | "all";
  recoveryStatus: SubscriptionRecoveryStatus | "all";
  interval: BillingInterval | "all";
}

export type SubscriptionSortKey =
  | "id"
  | "customer"
  | "amount"
  | "nextBilling"
  | "retryCount"
  | "status";

export interface SubscriptionSort {
  key: SubscriptionSortKey;
  dir: "asc" | "desc";
}

// ---- KPIs ----

export interface SubscriptionKpis {
  activeCount: number;
  failedRenewalsCount: number;
  revenueAtRiskPaise: number;     // sum of past-due / unpaid amounts
  recoveredRenewalsCount: number; // verified captures only
  recoveredRevenuePaise: number;  // paise, verified captures only
}

// ---- Backend action ----

export type SubActionKind =
  | "analyse_renewal"
  | "schedule_retry"
  | "send_reminder"
  | "stop_recovery";

export type SubActionOutcome = "success" | "dry_run" | "error" | "rejected";

export interface SubActionResult {
  outcome: SubActionOutcome;
  message: string;
  errorCode?: string;
}
