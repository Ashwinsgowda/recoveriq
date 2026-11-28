"use client";

import { Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import type { AgingBucket, InvoiceFilters, InvoiceStatus } from "@/types/receivables";

const STATUSES: { value: InvoiceStatus | "all"; label: string }[] = [
  { value: "all",      label: "All statuses" },
  { value: "sent",     label: "Sent" },
  { value: "overdue",  label: "Overdue" },
  { value: "partial",  label: "Partial" },
  { value: "disputed", label: "Disputed" },
  { value: "paid",     label: "Paid" },
  { value: "draft",    label: "Draft" },
  { value: "void",     label: "Void" },
];

const AGING: { value: AgingBucket | "all"; label: string }[] = [
  { value: "all",      label: "All aging" },
  { value: "current",  label: "Current" },
  { value: "1_30",     label: "1–30 days" },
  { value: "31_60",    label: "31–60 days" },
  { value: "61_90",    label: "61–90 days" },
  { value: "90_plus",  label: "90+ days" },
];

const DEFAULTS: InvoiceFilters = { search: "", status: "all", aging: "all" };
const isDirty = (f: InvoiceFilters) => f.search !== "" || f.status !== "all" || f.aging !== "all";

interface Props { filters: InvoiceFilters; setFilters: (f: InvoiceFilters) => void; }

export function InvoiceFiltersBar({ filters, setFilters }: Props) {
  const set = <K extends keyof InvoiceFilters>(k: K, v: InvoiceFilters[K]) =>
    setFilters({ ...filters, [k]: v });

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative min-w-[200px] flex-1">
        <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input className="pl-8" placeholder="Search invoice number, customer…"
          value={filters.search} onChange={(e) => set("search", e.target.value)} />
      </div>

      <Select value={filters.status} onChange={(e) => set("status", e.target.value as InvoiceFilters["status"])}>
        {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
      </Select>

      <Select value={filters.aging} onChange={(e) => set("aging", e.target.value as InvoiceFilters["aging"])}>
        {AGING.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
      </Select>

      {isDirty(filters) && (
        <Button variant="ghost" size="sm" onClick={() => setFilters(DEFAULTS)}>
          <X className="size-3.5" /> Clear
        </Button>
      )}
    </div>
  );
}
