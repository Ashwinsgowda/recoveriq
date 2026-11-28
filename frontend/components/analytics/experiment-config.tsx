"use client";

import { Settings2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import type { CohortId, ExperimentConfig } from "@/types/analytics";

const COHORTS: { value: CohortId; label: string }[] = [
  { value: "all",        label: "All payment methods" },
  { value: "card",       label: "Card only" },
  { value: "upi",        label: "UPI only" },
  { value: "netbanking", label: "Net banking only" },
  { value: "wallet",     label: "Wallet only" },
  { value: "emandate",   label: "eMandate only" },
];

interface Props {
  config: ExperimentConfig;
  setConfig: (c: ExperimentConfig) => void;
  loading: boolean;
}

export function ExperimentConfigBar({ config, setConfig, loading }: Props) {
  const set = <K extends keyof ExperimentConfig>(k: K, v: ExperimentConfig[K]) =>
    setConfig({ ...config, [k]: v });

  return (
    <div className="flex flex-wrap items-end gap-3 rounded-xl border bg-muted/30 p-4">
      <div className="flex items-center gap-2">
        <Settings2 className="size-4 text-muted-foreground" />
        <span className="text-sm font-medium">Experiment config</span>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <label className="block text-xs text-muted-foreground">Cohort</label>
          <Select value={config.cohort} onChange={(e) => set("cohort", e.target.value as CohortId)}>
            {COHORTS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </Select>
        </div>

        <div className="space-y-1">
          <label className="block text-xs text-muted-foreground">From</label>
          <Input type="date" value={config.from}
            className="w-36"
            onChange={(e) => set("from", e.target.value)} />
        </div>

        <div className="space-y-1">
          <label className="block text-xs text-muted-foreground">To</label>
          <Input type="date" value={config.to}
            className="w-36"
            onChange={(e) => set("to", e.target.value)} />
        </div>

        <div className="flex items-center gap-2 pb-0.5">
          <input
            id="include-demo"
            type="checkbox"
            checked={config.includeDemo}
            onChange={(e) => set("includeDemo", e.target.checked)}
            className="size-4 rounded border-input accent-primary"
          />
          <label htmlFor="include-demo" className="text-sm text-muted-foreground cursor-pointer select-none">
            Include demo transactions
          </label>
        </div>
      </div>

      <Button size="sm" disabled={loading} onClick={() => setConfig({ ...config })}>
        {loading ? "Loading…" : "Run simulation"}
      </Button>

      <p className="ml-auto text-xs text-muted-foreground">
        Calculations are performed by the backend. The frontend renders results only.
      </p>
    </div>
  );
}
