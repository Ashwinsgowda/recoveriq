"use client";

import * as React from "react";
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  FlaskConical,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Badge } from "@/components/ui/badge";
import { DataCard } from "@/components/ui/data-card";
import { Skeleton } from "@/components/ui/skeleton";
import { fetchMlExperiments } from "@/lib/api-services/ml-api";
import { formatINR } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { MlExperimentReport } from "@/types/ml";

export function MlBenchmarkPanel() {
  const [report, setReport] = React.useState<MlExperimentReport | null>(null);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    let cancelled = false;
    fetchMlExperiments()
      .then((res) => {
        if (!cancelled) setReport(res);
      })
      .catch(() => {
        if (!cancelled) setReport(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-56 w-full rounded-xl" />
        <Skeleton className="h-56 w-full rounded-xl" />
      </div>
    );
  }

  if (!report) return null;

  const curveData = report.threshold_cost_curve.map((pt) => ({
    threshold: `${Math.round(pt.threshold * 100)}%`,
    netRecoveredInr: Math.round(pt.net_recovered_paise / 100),
    wastedInr: Math.round(pt.wasted_cost_paise / 100),
    accuracyPct: Math.round(pt.accuracy * 100),
  }));

  const maxShap = Math.max(
    0.001,
    ...report.global_shap_importance.map((g) => g.share_pct),
  );

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            ML Engineering Lab — Cost-Sensitive Benchmarking &amp; Explainability
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {report.selected_model.justification}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge className="border-status-recovered/30 bg-status-recovered/10 text-status-recovered">
            <ShieldCheck className="mr-1 size-3.5" />
            Zero-Leakage Audit: {report.leakage_audit.passed ? "PASSED" : "CHECK"}
          </Badge>
          {report.is_simulated_benchmark !== false ? (
            <Badge className="border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400">
              {report.benchmark_label ?? "Simulated Fintech Benchmark"}
            </Badge>
          ) : null}
          {report.ml_backend ? (
            <Badge variant="outline" className="font-mono text-xs">
              {report.ml_backend}
            </Badge>
          ) : null}
          <Badge variant="outline" className="text-xs">
            {report.leakage_audit.causal_features_count} Causal Features · {report.dataset.total_labeled_cases} Cases
          </Badge>
        </div>
      </div>

      {/* 1. Multi-Model Comparison Table */}
      <DataCard
        title="Model Comparison (Out-of-Time Chronological Split)"
        description={`${report.leakage_audit.temporal_split} · Train: ${report.dataset.train_window} · OOT Test: ${report.dataset.oot_window}`}
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b text-[11px] uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="py-2 pr-3 font-medium">Model</th>
                <th className="px-3 py-2 font-medium text-right">Cost Cutoff (t*)</th>
                <th className="px-3 py-2 font-medium text-right">OOT ROC-AUC</th>
                <th className="px-3 py-2 font-medium text-right">PR-AUC</th>
                <th className="px-3 py-2 font-medium text-right">F1</th>
                <th className="px-3 py-2 font-medium text-right">Net Recovered (t*)</th>
                <th className="px-3 py-2 font-medium text-right">Naive t=0.50</th>
                <th className="py-2 pl-3 font-medium text-right">Wasted Fatigue Cost</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {report.models.map((m) => {
                const isWinner = m.model_id === report.selected_model.model_id;
                const opt = m.oot_metrics_at_optimal;
                const def = m.oot_metrics_at_0_50;
                return (
                  <tr
                    key={m.model_id}
                    className={cn(isWinner && "bg-status-recovered/5 font-medium")}
                  >
                    <td className="py-2.5 pr-3">
                      <div className="flex items-center gap-2">
                        <span>{m.label}</span>
                        {isWinner ? (
                          <Badge className="border-status-recovered/30 bg-status-recovered/15 text-[10px] text-status-recovered">
                            <Award className="mr-1 size-3" /> Selected
                          </Badge>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {Math.round(m.optimal_threshold * 100)}%
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {opt.roc_auc.toFixed(3)}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {opt.pr_auc.toFixed(3)}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {opt.f1.toFixed(3)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-status-recovered">
                      {formatINR(opt.net_recovered_paise)}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-muted-foreground">
                      {formatINR(def.net_recovered_paise)}
                    </td>
                    <td className="py-2.5 pl-3 text-right tabular-nums text-status-failed">
                      {formatINR(opt.wasted_cost_paise)}
                    </td>
                  </tr>
                );
              })}
              <tr className="bg-muted/20 text-muted-foreground">
                <td className="py-2.5 pr-3">Naive Baseline (Retry All Cases)</td>
                <td className="px-3 py-2.5 text-right">0%</td>
                <td className="px-3 py-2.5 text-right">—</td>
                <td className="px-3 py-2.5 text-right">—</td>
                <td className="px-3 py-2.5 text-right">{report.naive_retry_all_baseline.f1.toFixed(3)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">
                  {formatINR(report.naive_retry_all_baseline.net_recovered_paise)}
                </td>
                <td className="px-3 py-2.5 text-right">—</td>
                <td className="py-2.5 pl-3 text-right tabular-nums text-status-failed">
                  {formatINR(report.naive_retry_all_baseline.wasted_cost_paise)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </DataCard>

      {/* 2. Threshold Cost Curve + Global SHAP */}
      <div className="grid gap-6 lg:grid-cols-2">
        <DataCard
          title={`Financial Cost Curve vs Probability Threshold (${report.curve_split === "oot_test" ? "OOT Test Split" : "Calibration"})`}
          description="Evaluated on Out-of-Time simulated cases; matches the selected model Net Recovered ₹ identically."
        >
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={curveData} margin={{ top: 8, right: 16, left: 8, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border/60" />
                <XAxis dataKey="threshold" tick={{ fontSize: 11 }} />
                <YAxis
                  tick={{ fontSize: 11 }}
                  tickFormatter={(v) => `₹${Math.round(Number(v) / 1000)}k`}
                />
                <Tooltip
                  formatter={(value: unknown, name: unknown) => {
                    const label = String(name ?? "");
                    if (label === "netRecoveredInr") return [`₹${Number(value).toLocaleString("en-IN")}`, "Net Recovered"];
                    return [`₹${Number(value).toLocaleString("en-IN")}`, "Retry/Fatigue Waste"];
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="netRecoveredInr"
                  name="netRecoveredInr"
                  stroke="#10b981"
                  strokeWidth={2.5}
                  dot={{ r: 3 }}
                />
                <Line
                  type="monotone"
                  dataKey="wastedInr"
                  name="wastedInr"
                  stroke="#ef4444"
                  strokeWidth={2}
                  strokeDasharray="4 3"
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </DataCard>

        <DataCard
          title="Global SHAP Feature Attribution"
          description="Mean |SHAP| share across the held-out Out-of-Time validation set."
        >
          <div className="space-y-2.5">
            {report.global_shap_importance.slice(0, 8).map((g) => (
              <div key={g.feature} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="truncate font-medium">{g.label}</span>
                  <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                    {g.share_pct.toFixed(1)}%
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-primary transition-all"
                    style={{ width: `${Math.min(100, Math.round((g.share_pct / maxShap) * 100))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </DataCard>
      </div>

      {/* 3. Failure Analysis, Stress Validation & Technical Honesty */}
      <div className="grid gap-6 lg:grid-cols-2">
        <DataCard
          title="Failure Analysis & Out-of-Distribution Stress Test"
          description="Empirical investigation of model degradation and policy fallbacks."
        >
          <div className="space-y-3 text-xs">
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3">
              <div className="flex items-center gap-2 font-semibold text-amber-700 dark:text-amber-400">
                <FlaskConical className="size-4" />
                Track A Audit: Synthetic DB Labels (ROC-AUC{" "}
                {report.synthetic_db_failure_audit.best_oot_roc_auc?.toFixed(3) ?? "0.50"})
              </div>
              <p className="mt-1 leading-relaxed text-muted-foreground">
                {report.synthetic_db_failure_audit.diagnosis}
              </p>
            </div>

            <div className="rounded-lg border border-rose-500/30 bg-rose-500/5 p-3">
              <div className="flex items-center gap-2 font-semibold text-rose-700 dark:text-rose-400">
                <ShieldAlert className="size-4" />
                {report.distribution_shift_stress.scenario}
              </div>
              <div className="mt-2 grid grid-cols-3 gap-2 text-center">
                <div className="rounded border bg-background p-1.5">
                  <p className="text-[10px] text-muted-foreground">Clean OOT AUC</p>
                  <p className="font-semibold tabular-nums">
                    {report.distribution_shift_stress.in_distribution_oot_auc.toFixed(3)}
                  </p>
                </div>
                <div className="rounded border bg-background p-1.5">
                  <p className="text-[10px] text-muted-foreground">Shifted AUC</p>
                  <p className="font-semibold tabular-nums text-status-failed">
                    {report.distribution_shift_stress.shifted_auc.toFixed(3)}
                  </p>
                </div>
                <div className="rounded border bg-background p-1.5">
                  <p className="text-[10px] text-muted-foreground">AUC Drop</p>
                  <p className="font-semibold tabular-nums text-amber-600">
                    -{report.distribution_shift_stress.auc_drop.toFixed(3)}
                  </p>
                </div>
              </div>
              <p className="mt-2 leading-relaxed text-muted-foreground">
                {report.distribution_shift_stress.finding}
              </p>
            </div>
          </div>
        </DataCard>

        <DataCard
          title="Cohort Performance & Honest Limitations"
          description="Transparent error slicing and documented modeling boundaries."
        >
          <div className="space-y-3 text-xs">
            <div className="max-h-36 overflow-y-auto rounded-lg border">
              <table className="w-full text-left text-[11px]">
                <thead className="sticky top-0 border-b bg-muted/60 text-muted-foreground">
                  <tr>
                    <th className="px-2.5 py-1.5 font-medium">Cohort Slice</th>
                    <th className="px-2 py-1.5 text-right font-medium">N</th>
                    <th className="px-2 py-1.5 text-right font-medium">AUC</th>
                    <th className="px-2.5 py-1.5 text-right font-medium">Net ₹</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {report.cohort_failure_analysis.slice(0, 7).map((c) => (
                    <tr key={c.slice}>
                      <td className="px-2.5 py-1.5 font-mono">{c.slice}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{c.samples}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{c.roc_auc.toFixed(3)}</td>
                      <td className="px-2.5 py-1.5 text-right tabular-nums">
                        {formatINR(c.net_recovered_paise)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="space-y-1.5">
              <p className="flex items-center gap-1.5 font-semibold text-foreground">
                <AlertTriangle className="size-3.5 text-amber-500" />
                Documented Limitations
              </p>
              <ul className="space-y-1 text-muted-foreground">
                {report.honest_limitations.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-1.5 leading-relaxed">
                    <CheckCircle2 className="mt-0.5 size-3 shrink-0 text-primary/70" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </DataCard>
      </div>
    </section>
  );
}
