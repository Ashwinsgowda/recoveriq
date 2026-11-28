// Audit Log types.
// Audit records are immutable — never edited or deleted.
// Money is integer paise throughout.

export type AuditEventType =
  | "payment_state_change"
  | "ai_analysis"
  | "policy_decision"
  | "approval"
  | "recovery_execution"
  | "webhook_processing"
  | "reconciliation"
  | "setting_change"
  | "user_action";

export type AuditResult =
  | "success"
  | "failure"
  | "pending"
  | "skipped"
  | "error";

export type AuditActorKind = "user" | "agent" | "system" | "webhook";

export interface AuditActor {
  kind: AuditActorKind;
  id: string;
  displayName: string;
}

export interface AuditRecord {
  id: string;
  timestamp: string;        // ISO-8601
  actor: AuditActor;
  eventType: AuditEventType;
  caseId?: string;
  transactionId?: string;
  actionId?: string;
  result: AuditResult;
  summary: string;          // one-line human summary
  metadata: Record<string, string | number | boolean | null>;
  durationMs?: number;
  dataSource: "demo" | "razorpay_test" | "razorpay_live";
}

export interface AuditFilters {
  search: string;
  eventType: AuditEventType | "all";
  result: AuditResult | "all";
  actorKind: AuditActorKind | "all";
  dateFrom: string;
  dateTo: string;
}

export interface AuditSort {
  key: "timestamp" | "eventType" | "result";
  dir: "asc" | "desc";
}

export interface AuditPage {
  records: AuditRecord[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}
