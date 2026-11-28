// Strongly typed transaction models for the Transactions page.
// Money is integer paise (1 INR = 100 paise).

export type TransactionStatus =
  | "captured"
  | "failed"
  | "pending"
  | "refunded"
  | "cancelled";

export type PaymentMethod =
  | "card"
  | "upi"
  | "netbanking"
  | "wallet"
  | "emandate";

export type FailureCategory =
  | "insufficient_funds"
  | "expired_card"
  | "network_error"
  | "fraud_block"
  | "card_declined"
  | "incorrect_cvv";

export type TransactionEventType =
  | "created"
  | "authorized"
  | "captured"
  | "failed"
  | "refunded"
  | "cancelled"
  | "retry"
  | "message"
  | "diagnosis"
  | "recovered";

export interface TransactionEvent {
  id: string;
  type: TransactionEventType;
  label: string;
  description?: string;
  timestamp: string; // ISO
  actor: string;
}

export type RetryOutcome = "success" | "failed" | "pending";

export interface RetryAttempt {
  id: string;
  timestamp: string;
  method: "retry" | "message";
  outcome: RetryOutcome;
  actor: string;
}

export interface Transaction {
  id: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  amountPaise: number;
  paymentMethod: PaymentMethod;
  status: TransactionStatus;
  failureReason?: FailureCategory;
  createdAt: string; // ISO
  events: TransactionEvent[];
  retryHistory: RetryAttempt[];
  recoveryEligible: boolean;
  recoveryIneligibleReason?: string;
  recoveryCaseId?: string;
}

export interface TransactionFilters {
  search: string;
  status: TransactionStatus | "all";
  method: PaymentMethod | "all";
  failure: FailureCategory | "all";
  from: string;
  to: string;
}

export type TransactionSortKey =
  | "id"
  | "customer"
  | "amount"
  | "status"
  | "createdAt";

export interface TransactionSort {
  key: TransactionSortKey;
  dir: "asc" | "desc";
}
