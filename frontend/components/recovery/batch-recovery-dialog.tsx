"use client";

import * as React from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Play,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  AlertTriangle,
  ScrollText,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { runBatchRecoveryApi } from "@/lib/api-services/recovery-api";
import { formatINR, formatINRCompact } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { BatchRecoveryResponse } from "@/types/recovery";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onBatchComplete?: (res: BatchRecoveryResponse) => void;
}

export function BatchRecoveryDialog({ open, onOpenChange, onBatchComplete }: Props) {
  const [maxCases, setMaxCases] = React.useState(10);
  const [minProbability, setMinProbability] = React.useState(60);
  const [autoApprove, setAutoApprove] = React.useState(true);
  const [respectStoppingRules, setRespectStoppingRules] = React.useState(true);
  const [channel, setChannel] = React.useState<"auto" | "hinglish_voice">("auto");
  const [running, setRunning] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<BatchRecoveryResponse | null>(null);

  React.useEffect(() => {
    if (open) {
      setError(null);
      setResult(null);
    }
  }, [open]);

  const handleRun = async () => {
    setRunning(true);
    setError(null);
    try {
      const res = await runBatchRecoveryApi({
        maxCases,
        minProbability,
        autoApprove,
        respectStoppingRules,
        channel,
      });
      setResult(res);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("recoveriq:payment-captured", { detail: res }));
      }
      onBatchComplete?.(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Batch execution failed.");
    } finally {
      setRunning(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[90dvh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="size-5 text-primary" />
            Bounded AI Batch Recovery
          </DialogTitle>
          <DialogDescription>
            Detects top revenue at risk, enforces policy stopping rules, executes interventions, and records measured recovery in the audit trail.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto space-y-5 pr-1">
          {!result && (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5 rounded-lg border p-3">
                  <label className="text-xs font-medium text-muted-foreground">
                    Batch size (max cases)
                  </label>
                  <div className="flex gap-2">
                    {[5, 10, 15, 25].map((n) => (
                      <Button
                        key={n}
                        type="button"
                        size="sm"
                        variant={maxCases === n ? "default" : "outline"}
                        onClick={() => setMaxCases(n)}
                      >
                        {n}
                      </Button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5 rounded-lg border p-3">
                  <label className="text-xs font-medium text-muted-foreground">
                    Min AI probability floor
                  </label>
                  <div className="flex gap-2">
                    {[40, 60, 75].map((p) => (
                      <Button
                        key={p}
                        type="button"
                        size="sm"
                        variant={minProbability === p ? "default" : "outline"}
                        onClick={() => setMinProbability(p)}
                      >
                        {p}%+
                      </Button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-2 rounded-lg border p-3">
                <p className="text-xs font-medium text-muted-foreground">
                  Intervention strategy
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant={channel === "auto" ? "default" : "outline"}
                    onClick={() => setChannel("auto")}
                  >
                    Auto-route (AI best rail: Mandate Retry / Hinglish / UPI)
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={channel === "hinglish_voice" ? "default" : "outline"}
                    onClick={() => setChannel("hinglish_voice")}
                  >
                    Hinglish Voice & WhatsApp Outreach
                  </Button>
                </div>
              </div>

              <div className="space-y-2 rounded-lg border bg-muted/20 p-3 text-sm">
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <p className="font-medium">Enforce compliant stopping rules</p>
                    <p className="text-xs text-muted-foreground">
                      Automatically halt fraud_block, incorrect_cvv, exhausted retry budgets, and low-confidence cases.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={respectStoppingRules}
                    onChange={(e) => setRespectStoppingRules(e.target.checked)}
                    className="size-4 accent-emerald-600"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 pt-2 border-t cursor-pointer">
                  <div>
                    <p className="font-medium">Policy auto-approval for eligible open cases</p>
                    <p className="text-xs text-muted-foreground">
                      When unchecked, open cases stop at the manual-approval guardrail.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={autoApprove}
                    onChange={(e) => setAutoApprove(e.target.checked)}
                    className="size-4 accent-emerald-600"
                  />
                </label>
              </div>
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-status-failed/30 bg-status-failed/10 p-3 text-xs text-status-failed">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <p>{error}</p>
            </div>
          )}

          {result && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-lg border p-3">
                  <p className="text-xs text-muted-foreground">Evaluated</p>
                  <p className="text-xl font-semibold tabular-nums">{result.evaluatedCount}</p>
                </div>
                <div className="rounded-lg border border-status-recovered/30 bg-status-recovered/10 p-3">
                  <p className="text-xs text-status-recovered">Recovered</p>
                  <p className="text-xl font-semibold tabular-nums text-status-recovered">
                    {result.recoveredCount}
                  </p>
                </div>
                <div className="rounded-lg border border-status-pending/30 bg-status-pending/10 p-3">
                  <p className="text-xs text-status-pending">Stopped by rule</p>
                  <p className="text-xl font-semibold tabular-nums text-status-pending">
                    {result.stoppedCount}
                  </p>
                </div>
                <div className="rounded-lg border border-primary/30 bg-primary/5 p-3">
                  <p className="text-xs text-muted-foreground">Measured recovered</p>
                  <p className="text-xl font-semibold tabular-nums text-primary">
                    {formatINRCompact(result.totalRecoveredPaise)}
                  </p>
                </div>
              </div>

              <div className="rounded-lg border bg-muted/20 p-3 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground flex items-center gap-1.5">
                    <ShieldCheck className="size-3.5 text-primary" />
                    Stopping rules applied
                  </p>
                  <Link
                    href="/audit-logs"
                    className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                    onClick={() => onOpenChange(false)}
                  >
                    <ScrollText className="size-3" />
                    Audit ID: {result.batchAuditId}
                  </Link>
                </div>
                <ul className="flex flex-wrap gap-1.5">
                  {result.stoppingRulesApplied.map((rule, i) => (
                    <Badge key={i} variant="secondary" className="text-xs font-normal">
                      {rule}
                    </Badge>
                  ))}
                </ul>
              </div>

              <div className="rounded-lg border overflow-hidden">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b bg-muted/40 text-left text-muted-foreground">
                      <th className="px-3 py-2 font-medium">Case</th>
                      <th className="px-3 py-2 font-medium">Customer</th>
                      <th className="px-3 py-2 font-medium">Amount</th>
                      <th className="px-3 py-2 font-medium">Outcome</th>
                      <th className="px-3 py-2 font-medium">Detail</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {result.results.map((item) => (
                      <tr key={item.caseId}>
                        <td className="px-3 py-2 font-mono">{item.caseId}</td>
                        <td className="px-3 py-2 font-medium">{item.customerName}</td>
                        <td className="px-3 py-2 tabular-nums">{formatINR(item.amountPaise)}</td>
                        <td className="px-3 py-2">
                          <Badge
                            className={cn(
                              "text-[11px]",
                              item.outcome === "recovered"
                                ? "border-status-recovered/30 bg-status-recovered/10 text-status-recovered"
                                : "border-status-pending/30 bg-status-pending/10 text-status-pending",
                            )}
                          >
                            {item.outcome === "recovered" ? (
                              <CheckCircle2 className="mr-1 size-3" />
                            ) : (
                              <ShieldAlert className="mr-1 size-3" />
                            )}
                            {item.outcome}
                          </Badge>
                        </td>
                        <td className="px-3 py-2 text-muted-foreground">{item.reason}</td>
                      </tr>
                    ))}
                    {result.results.length === 0 && (
                      <tr>
                        <td colSpan={5} className="px-3 py-6 text-center text-muted-foreground">
                          No open or approved cases left to process in this batch.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-3 border-t">
          {result ? (
            <>
              <Button type="button" variant="outline" onClick={() => setResult(null)}>
                Run another batch
              </Button>
              <Button type="button" onClick={() => onOpenChange(false)}>
                Done
              </Button>
            </>
          ) : (
            <>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={running}>
                Cancel
              </Button>
              <Button type="button" onClick={handleRun} disabled={running}>
                <Play className="size-4" />
                {running ? "Executing bounded batch…" : "Run Batch Recovery"}
              </Button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
