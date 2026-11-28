"use client";

import { Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import type { AuditFilters } from "@/types/audit";

interface Props {
  filters: AuditFilters;
  update: <K extends keyof AuditFilters>(key: K, val: AuditFilters[K]) => void;
}

const EVENT_TYPES = [
  { value: "all",                label: "All Event Types" },
  { value: "payment_state_change", label: "Payment State" },
  { value: "ai_analysis",        label: "AI Analysis" },
  { value: "policy_decision",    label: "Policy Decision" },
  { value: "approval",           label: "Approval" },
  { value: "recovery_execution", label: "Recovery Execution" },
  { value: "webhook_processing", label: "Webhook" },
  { value: "reconciliation",     label: "Reconciliation" },
  { value: "setting_change",     label: "Setting Change" },
  { value: "user_action",        label: "User Action" },
];

const RESULTS = [
  { value: "all",     label: "All Results" },
  { value: "success", label: "Success" },
  { value: "failure", label: "Failure" },
  { value: "pending", label: "Pending" },
  { value: "skipped", label: "Skipped" },
  { value: "error",   label: "Error" },
];

const ACTOR_KINDS = [
  { value: "all",     label: "All Actors" },
  { value: "user",    label: "User" },
  { value: "agent",   label: "AI Agent" },
  { value: "system",  label: "System" },
  { value: "webhook", label: "Webhook" },
];

const selectClass =
  "h-9 rounded-md border border-[var(--color-border)] bg-[var(--color-background)] px-3 text-sm text-[var(--color-foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--color-ring)]";

export function AuditFiltersBar({ filters, update }: Props) {
  const hasActive =
    filters.search || filters.eventType !== "all" ||
    filters.result !== "all" || filters.actorKind !== "all" ||
    filters.dateFrom || filters.dateTo;

  return (
    <div className="flex flex-wrap gap-2 items-center">
      <div className="relative flex-1 min-w-48">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--color-muted-foreground)]" />
        <Input
          className="pl-9 h-9 text-sm"
          placeholder="Search ID, actor, summary…"
          value={filters.search}
          onChange={(e) => update("search", e.target.value)}
        />
      </div>

      <select
        className={selectClass}
        value={filters.eventType}
        onChange={(e) => update("eventType", e.target.value as AuditFilters["eventType"])}
      >
        {EVENT_TYPES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>

      <select
        className={selectClass}
        value={filters.result}
        onChange={(e) => update("result", e.target.value as AuditFilters["result"])}
      >
        {RESULTS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>

      <select
        className={selectClass}
        value={filters.actorKind}
        onChange={(e) => update("actorKind", e.target.value as AuditFilters["actorKind"])}
      >
        {ACTOR_KINDS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>

      <input
        type="date"
        className={selectClass}
        value={filters.dateFrom}
        onChange={(e) => update("dateFrom", e.target.value)}
        title="From date"
      />
      <input
        type="date"
        className={selectClass}
        value={filters.dateTo}
        onChange={(e) => update("dateTo", e.target.value)}
        title="To date"
      />

      {hasActive && (
        <button
          onClick={() => {
            update("search", "");
            update("eventType", "all");
            update("result", "all");
            update("actorKind", "all");
            update("dateFrom", "");
            update("dateTo", "");
          }}
          className="inline-flex items-center gap-1 text-xs text-[var(--color-muted-foreground)] hover:text-[var(--color-foreground)] px-2 py-1 rounded border border-[var(--color-border)]"
        >
          <X className="h-3 w-3" /> Clear
        </button>
      )}
    </div>
  );
}
