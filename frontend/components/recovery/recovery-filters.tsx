"use client";

import { Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import type { RecoveryCaseFilters, RecoveryCaseStatus, RiskCategory } from "@/types/recovery";

const STATUSES: { value: RecoveryCaseStatus | "all"; label: string }[] = [
  { value: "all",        label: "All statuses" },
  { value: "open",       label: "Open" },
  { value: "approved",   label: "Approved" },
  { value: "executing",  label: "Executing" },
  { value: "recovered",  label: "Recovered" },
  { value: "failed",     label: "Failed" },
  { value: "stopped",    label: "Stopped" },
  { value: "ineligible", label: "Ineligible" },
];

const RISKS: { value: RiskCategory | "all"; label: string }[] = [
  { value: "all",    label: "All risk levels" },
  { value: "high",   label: "High risk" },
  { value: "medium", label: "Medium risk" },
  { value: "low",    label: "Low risk" },
];

const PROB_THRESHOLDS = [
  { value: 0,  label: "Any probability" },
  { value: 30, label: "≥ 30%" },
  { value: 50, label: "≥ 50%" },
  { value: 70, label: "≥ 70%" },
];

const AMOUNT_THRESHOLDS = [
  { value: 0,          label: "Any amount" },
  { value: 500_000,    label: "≥ ₹5,000" },
  { value: 5_000_000,  label: "≥ ₹50,000" },
  { value: 10_000_000, label: "≥ ₹1,00,000" },
];

interface Props {
  filters: RecoveryCaseFilters;
  setFilters: (f: RecoveryCaseFilters) => void;
}

const DEFAULTS: RecoveryCaseFilters = {
  search: "",
  status: "all",
  risk: "all",
  minProbability: 0,
  minAmountPaise: 0,
};

function isDirty(f: RecoveryCaseFilters): boolean {
  return (
    f.search !== "" ||
    f.status !== "all" ||
    f.risk !== "all" ||
    f.minProbability !== 0 ||
    f.minAmountPaise !== 0
  );
}

export function RecoveryFilters({ filters, setFilters }: Props) {
  const set = <K extends keyof RecoveryCaseFilters>(
    key: K,
    value: RecoveryCaseFilters[K]
  ) => setFilters({ ...filters, [key]: value });

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative min-w-[200px] flex-1">
        <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          className="pl-8"
          placeholder="Search case ID, transaction, customer…"
          value={filters.search}
          onChange={(e) => set("search", e.target.value)}
        />
      </div>

      <Select
        value={filters.status}
        onChange={(e) => set("status", e.target.value as RecoveryCaseFilters["status"])}
      >
        {STATUSES.map((s) => (
          <option key={s.value} value={s.value}>{s.label}</option>
        ))}
      </Select>

      <Select
        value={filters.risk}
        onChange={(e) => set("risk", e.target.value as RecoveryCaseFilters["risk"])}
      >
        {RISKS.map((r) => (
          <option key={r.value} value={r.value}>{r.label}</option>
        ))}
      </Select>

      <Select
        value={String(filters.minProbability)}
        onChange={(e) => set("minProbability", Number(e.target.value))}
      >
        {PROB_THRESHOLDS.map((p) => (
          <option key={p.value} value={p.value}>{p.label}</option>
        ))}
      </Select>

      <Select
        value={String(filters.minAmountPaise)}
        onChange={(e) => set("minAmountPaise", Number(e.target.value))}
      >
        {AMOUNT_THRESHOLDS.map((a) => (
          <option key={a.value} value={a.value}>{a.label}</option>
        ))}
      </Select>

      {isDirty(filters) ? (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setFilters(DEFAULTS)}
        >
          <X className="size-3.5" />
          Clear
        </Button>
      ) : null}
    </div>
  );
}
