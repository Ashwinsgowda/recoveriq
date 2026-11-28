// Receivables page types.
// Money is integer paise. An invoice is NEVER marked paid until a verified
// payment record from the backend confirms it.

export type InvoiceStatus =
  | "draft"
  | "sent"
  | "partial"       // Some amount paid, balance outstanding
  | "overdue"       // Past due date with balance remaining
  | "paid"          // ONLY after verified payment record
  | "disputed"
  | "void";

export type AgingBucket =
  | "current"       // Not yet due
  | "1_30"          // 1–30 days overdue
  | "31_60"
  | "61_90"
  | "90_plus";

export type ReminderChannel = "email" | "sms" | "whatsapp";

export type ReminderStatus = "sent" | "delivered" | "opened" | "clicked" | "failed";

export type PromiseStatus = "promised" | "kept" | "broken" | "partial";

export type AuditEventKind =
  | "invoice_created"
  | "invoice_sent"
  | "reminder_sent"
  | "payment_recorded"
  | "promise_recorded"
  | "note_added"
  | "status_changed"
  | "resolved";

// ---- Sub-models ----

export interface PaymentRecord {
  id: string;
  date: string;              // ISO — when payment was received
  amountPaise: number;
  method: string;            // "bank_transfer" | "upi" | "cheque" | "neft" etc.
  reference: string;         // UTR, cheque number, etc.
  verifiedAt: string;        // ISO — when this was confirmed by backend / bank
  recordedBy: string;
  dataSource: "demo" | "razorpay_test" | "razorpay_live" | "manual";
}

export interface ReminderRecord {
  id: string;
  channel: ReminderChannel;
  sentAt: string;
  status: ReminderStatus;
  subject: string;
  body: string;
  sentBy: string;
  templateId?: string;
}

export interface PromiseToPay {
  id: string;
  promisedDate: string;      // ISO — customer-committed payment date
  amountPaise: number;
  status: PromiseStatus;
  recordedAt: string;
  recordedBy: string;
  notes?: string;
}

export interface InvoiceNote {
  id: string;
  text: string;
  createdAt: string;
  author: string;
}

export interface AuditLogEntry {
  id: string;
  kind: AuditEventKind;
  label: string;
  detail?: string;
  actor: string;
  timestamp: string;
}

export interface Invoice {
  id: string;               // INV-XXXXX
  invoiceNumber: string;    // Human-readable, e.g. "RIQ-2026-00042"
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
  totalAmountPaise: number;
  paidAmountPaise: number;  // Sum of verified PaymentRecords ONLY
  balancePaise: number;     // totalAmountPaise - paidAmountPaise
  dueDate: string;          // ISO
  issuedDate: string;       // ISO
  daysOverdue: number;      // 0 if not overdue
  agingBucket: AgingBucket;
  status: InvoiceStatus;
  lineItems: { description: string; amountPaise: number }[];
  paymentRecords: PaymentRecord[];
  reminders: ReminderRecord[];
  promisesToPay: PromiseToPay[];
  notes: InvoiceNote[];
  auditLog: AuditLogEntry[];
  dataSource: "demo" | "razorpay_test" | "razorpay_live";
  // Backend-gating flags
  canSendReminder: boolean;
  canRecordPromise: boolean;
  canMarkResolved: boolean;
}

// ---- KPIs ----

export interface ReceivablesKpis {
  totalOutstandingPaise: number;
  overdueAmountPaise: number;
  dueThisWeekPaise: number;
  collectedPaise: number;        // sum of verified payment records this month
  overdueCount: number;
  invoiceCount: number;
}

// ---- Filters / sort ----

export interface InvoiceFilters {
  search: string;
  status: InvoiceStatus | "all";
  aging: AgingBucket | "all";
}

export type InvoiceSortKey =
  | "invoiceNumber"
  | "customer"
  | "amount"
  | "dueDate"
  | "daysOverdue"
  | "status";

export interface InvoiceSort {
  key: InvoiceSortKey;
  dir: "asc" | "desc";
}

// ---- Backend actions ----

export type ReceivablesActionKind =
  | "send_reminder"
  | "record_promise"
  | "mark_resolved";

export interface SendReminderPayload {
  channel: ReminderChannel;
  subject: string;
  body: string;
}

export interface RecordPromisePayload {
  promisedDate: string;
  amountPaise: number;
  notes?: string;
}

export type ReceivablesActionOutcome = "success" | "dry_run" | "error" | "rejected";

export interface ReceivablesActionResult {
  outcome: ReceivablesActionOutcome;
  message: string;
  errorCode?: string;
}
