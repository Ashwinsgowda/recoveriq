"use client";

import * as React from "react";
import { SearchInput } from "@/components/ui/search-input";
import { DateRangeFilter } from "@/components/ui/date-range-filter";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type {
  FailureCategory,
  PaymentMethod,
  TransactionFilters,
  TransactionStatus,
} from "@/types/transactions";

const STATUSES: TransactionStatus[] = [
  "captured",
  "failed",
  "pending",
  "refunded",
  "cancelled",
];

const STATUS_LABELS: Record<TransactionStatus, string> = {
  captured: "Captured",
  failed: "Failed",
  pending: "Pending",
  refunded: "Refunded",
  cancelled: "Cancelled",
};

const METHODS: { value: PaymentMethod; label: string }[] = [
  { value: "card", label: "Card" },
  { value: "upi", label: "UPI" },
  { value: "netbanking", label: "Net banking" },
  { value: "wallet", label: "Wallet" },
  { value: "emandate", label: "eMandate" },
];

const FAILURES: FailureCategory[] = [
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

interface Props {
  filters: TransactionFilters;
  setFilters: React.Dispatch<React.SetStateAction<TransactionFilters>>;
}

function Field({
  label,
  children,
  className,
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("min-w-[10rem]", className)}>
      <label className="mb-1.5 block text-xs font-medium text-muted-foreground">
        {label}
      </label>
      {children}
    </div>
  );
}

export function TransactionFilters({ filters, setFilters }: Props) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
        <Field label="Search" className="sm:w-64">
          <SearchInput
            value={filters.search}
            onChange={(e) =>
              setFilters((f) => ({ ...f, search: e.target.value }))
            }
            onClear={() => setFilters((f) => ({ ...f, search: "" }))}
            placeholder="Transaction ID or customer"
          />
        </Field>
        <Field label="Status">
          <Select
            value={filters.status}
            onChange={(e) =>
              setFilters((f) => ({
                ...f,
                status: e.target.value as TransactionFilters["status"],
              }))
            }
          >
            <option value="all">All statuses</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Payment method">
          <Select
            value={filters.method}
            onChange={(e) =>
              setFilters((f) => ({
                ...f,
                method: e.target.value as TransactionFilters["method"],
              }))
            }
          >
            <option value="all">All methods</option>
            {METHODS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Failure category">
          <Select
            value={filters.failure}
            onChange={(e) =>
              setFilters((f) => ({
                ...f,
                failure: e.target.value as TransactionFilters["failure"],
              }))
            }
          >
            <option value="all">All reasons</option>
            {FAILURES.map((r) => (
              <option key={r} value={r}>
                {FAILURE_LABELS[r]}
              </option>
            ))}
          </Select>
        </Field>
        <DateRangeFilter
          className="sm:flex-1"
          from={filters.from}
          to={filters.to}
          onFromChange={(v) => setFilters((f) => ({ ...f, from: v }))}
          onToChange={(v) => setFilters((f) => ({ ...f, to: v }))}
          onClear={() => setFilters((f) => ({ ...f, from: "", to: "" }))}
        />
      </div>
    </div>
  );
}
