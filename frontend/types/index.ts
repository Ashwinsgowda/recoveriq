// Shared domain types for RecoverIQ.

export interface Merchant {
  id: string;
  name: string;
  currency: string;
}

export type RecoveryStatus = "pending" | "in_progress" | "recovered" | "failed";

export interface RevenueRecovery {
  id: string;
  merchantId: string;
  amount: number;
  currency: string;
  status: RecoveryStatus;
  createdAt: string;
}
