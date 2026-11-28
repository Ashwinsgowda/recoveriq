"use client";

import { Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import type {
  BillingInterval,
  SubscriptionFilters,
  SubscriptionRecoveryStatus,
  SubscriptionStatus,
} from "@/types/subscriptions";

const STATUSES: { value: SubscriptionStatus | "all"; label: string }[] = [
  { value: "all",        label: "All statuses" },
  { value: "active",     label: "Active" },
  { value: "past_due",   label: "Past due" },
  { value: "unpaid",     label: "Unpaid" },
  { value: "paused",     label: "Paused" },
  { value: "cancelled",  label: "Cancelled" },
  { value: "trialing",   label: "Trialing" },
];

const RECOVERY_STATUSES: { value: SubscriptionRecoveryStatus | "all"; label: string }[] = [
  { value: "all",             label: "All recovery states" },
  { value: "open",            label: "Open" },
  { value: "analysing",       label: "Analysing" },
  { value: "retry_scheduled", label: "Retry scheduled" },
  { value: "reminder_sent",   label: "Reminder sent" },
  { value: "recovered",       label: "Recovered" },
  { value: "failed",          label: "Failed" },
  { value: "stopped",         label: "Stopped" },
];

const INTERVALS: { value: BillingInterval | "all"; label: string }[] = [
  { value: "all",         label: "All intervals" },
  { value: "monthly",     label: "Monthly" },
  { value: "quarterly",   label: "Quarterly" },
  { value: "half_yearly", label: "Half-yearly" },
  { value: "yearly",      label: "Yearly" },
];

const DEFAULTS: SubscriptionFilters = {
  search: "", status: "all", recoveryStatus: "all", interval: "all",
};

function isDirty(f: SubscriptionFilters) {
  return f.search !== "" || f.status !== "all" || f.recoveryStatus !== "all" || f.interval !== "all";
}

interface Props {
  filters: SubscriptionFilters;
  setFilters: (f: SubscriptionFilters) => void;
}

export function SubscriptionFiltersBar({ filters, setFilters }: Props) {
  const set = <K extends keyof SubscriptionFilters>(k: K, v: SubscriptionFilters[K]) =>
    setFilters({ ...filters, [k]: v });

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative min-w-[200px] flex-1">
        <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          className="pl-8"
          placeholder="Search subscription, customer, plan…"
          value={filters.search}
          onChange={(e) => set("search", e.target.value)}
        />
      </div>

      <Select value={filters.status} onChange={(e) => set("status", e.target.value as SubscriptionFilters["status"])}>
        {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
      </Select>

      <Select value={filters.recoveryStatus} onChange={(e) => set("recoveryStatus", e.target.value as SubscriptionFilters["recoveryStatus"])}>
        {RECOVERY_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
      </Select>

      <Select value={filters.interval} onChange={(e) => set("interval", e.target.value as SubscriptionFilters["interval"])}>
        {INTERVALS.map((i) => <option key={i.value} value={i.value}>{i.label}</option>)}
      </Select>

      {isDirty(filters) ? (
        <Button variant="ghost" size="sm" onClick={() => setFilters(DEFAULTS)}>
          <X className="size-3.5" /> Clear
        </Button>
      ) : null}
    </div>
  );
}
