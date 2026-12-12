"use client";

import * as React from "react";
import { Cpu, ShieldCheck, TrendingUp } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { DEMO_MODE } from "@/lib/api-client";
import { fetchCaseExplanation } from "@/lib/api-services/ml-api";
import { formatINR } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { CaseExplainResponse } from "@/types/ml";

interface Props {
  caseId: string;
}

export function ShapExplanationPanel({ caseId }: Props) {
  const [data, setData] = React.useState<CaseExplainResponse | null>(null);
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    if (DEMO_MODE || !caseId) return;
    let cancelled = false;
    setLoading(true);
    fetchCaseExplanation(caseId)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch(() => {
        if (!cancelled) setData(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [caseId]);

  if (DEMO_MODE) return null;

  if (loading) {
    return (
      <div className="space-y-2 rounded-xl border p-3.5">
        <Skeleton className="h-4 w-48" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  if (!data) return null;

  const maxAbs = Math.max(
    1,
    ...data.shap_contributions.map((c) => Math.abs(c.shap_pct)),
  );

  return (
    <section className="space-y-3 rounded-xl border bg-muted/20 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Cpu className="size-4 text-primary" />
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Explainable AI (SHAP) &amp; Cost Optimization
          </h3>
        </div>
        <div className="flex items-center gap-1.5">
          <Badge variant="outline" className="font-mono text-[10px]">
            {data.model_id}
          </Badge>
          {data.leakage_checked ? (
            <Badge className="border-status-recovered/30 bg-status-recovered/10 text-[10px] text-status-recovered">
              Causal ({data.prior_tx_used_count} prior txns)
            </Badge>
          ) : null}
        </div>
      </div>

      {/* Cost-Benefit Metrics Grid */}
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg border bg-background p-2">
          <p className="text-[11px] text-muted-foreground">Net Expected EV</p>
          <p
            className={cn(
              "mt-0.5 text-sm font-semibold tabular-nums",
              data.expected_net_recovery_paise > 0
                ? "text-status-recovered"
                : "text-status-failed",
            )}
          >
            {formatINR(data.expected_net_recovery_paise)}
          </p>
        </div>
        <div className="rounded-lg border bg-background p-2">
          <p className="text-[11px] text-muted-foreground">Retry Cost Est.</p>
          <p className="mt-0.5 text-sm font-semibold tabular-nums">
            {formatINR(data.intervention_cost_paise)}
          </p>
        </div>
        <div className="rounded-lg border bg-background p-2">
          <p className="text-[11px] text-muted-foreground">Cost Cutoff (t*)</p>
          <p className="mt-0.5 text-sm font-semibold tabular-nums">
            {Math.round(data.optimal_threshold * 100)}%{" "}
            <span className="text-[11px] font-normal text-muted-foreground">
              (Score {data.probability}%)
            </span>
          </p>
        </div>
      </div>

      {/* SHAP Feature Attribution Bars */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
          <span>Feature impact on recovery odds (Base: {Math.round(data.base_probability * 100)}%)</span>
          <span className="inline-flex items-center gap-1 font-medium text-foreground">
            <TrendingUp className="size-3 text-primary" />
            Additive sum {(data.shap_sum_check * 100).toFixed(1)}%
          </span>
        </div>

        <div className="space-y-1.5 pt-1">
          {data.shap_contributions.slice(0, 6).map((c) => {
            const pctWidth = Math.min(100, Math.round((Math.abs(c.shap_pct) / maxAbs) * 100));
            const isPos = c.shap_pct >= 0;
            return (
              <div key={c.feature} className="grid grid-cols-[1fr_110px_54px] items-center gap-2 text-xs">
                <span className="truncate text-foreground/90" title={`${c.label} = ${c.feature_value}`}>
                  {c.label}
                </span>
                <div className="h-2 overflow-hidden rounded-full bg-muted">
                  <div
                    className={cn(
                      "h-full rounded-full transition-all",
                      isPos ? "bg-status-recovered" : "bg-status-failed",
                    )}
                    style={{ width: `${pctWidth}%` }}
                  />
                </div>
                <span
                  className={cn(
                    "text-right font-mono text-[11px] font-semibold tabular-nums",
                    isPos ? "text-status-recovered" : "text-status-failed",
                  )}
                >
                  {isPos ? "+" : ""}
                  {c.shap_pct.toFixed(1)}%
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Decision Separation Notice */}
      <div className="flex items-start gap-2 rounded-lg border border-primary/20 bg-primary/5 p-2.5 text-[11px] text-muted-foreground">
        <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-primary" />
        <span>{data.policy_separation_note}</span>
      </div>
    </section>
  );
}
