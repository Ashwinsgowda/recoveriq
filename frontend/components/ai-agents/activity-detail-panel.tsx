"use client";

import { X, Info, CheckCircle2, AlertTriangle, Lock } from "lucide-react";
import {
  Dialog, DialogContent, DialogDescription, DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { DecisionKindChip } from "@/components/ai-agents/decision-kind-chip";
import { OutcomeBadge } from "@/components/ai-agents/outcome-badge";
import { formatDateTime, formatINR } from "@/lib/format";
import { cn } from "@/lib/utils";
import { DEMO_MODE } from "@/services/ai-agents-demo-data";
import type { AgentActivity, ValidationStatus } from "@/types/ai-agents";

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
      {children}
    </h3>
  );
}

function InfoRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-1.5">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="text-right text-sm font-medium">{children}</span>
    </div>
  );
}

function ValidationChip({ status, detail }: { status: ValidationStatus; detail?: string }) {
  const MAP: Record<ValidationStatus, { label: string; icon: React.ElementType; cls: string }> = {
    passed:      { label: "Validated",   icon: CheckCircle2,  cls: "bg-status-recovered/10 text-status-recovered border-status-recovered/20" },
    flagged:     { label: "Flagged",     icon: AlertTriangle, cls: "bg-status-failed/10 text-status-failed border-status-failed/20" },
    unvalidated: { label: "Unvalidated", icon: Info,          cls: "bg-muted text-muted-foreground border-border" },
  };
  const { label, icon: Icon, cls } = MAP[status];
  return (
    <div>
      <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium", cls)}>
        <Icon className="size-3.5" />
        {label}
      </span>
      {detail && <p className="mt-1 text-xs text-muted-foreground">{detail}</p>}
    </div>
  );
}

function durationLabel(ms: number): string {
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

interface Props {
  activity: AgentActivity | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ActivityDetailPanel({ activity: act, open, onOpenChange }: Props) {
  if (!act) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="left-auto right-0 top-0 flex h-dvh w-full max-w-xl translate-x-0 translate-y-0 flex-col gap-0 rounded-none border-0 border-l bg-background p-0">
        <DialogTitle className="sr-only">Activity detail — {act.id}</DialogTitle>
        <DialogDescription className="sr-only">
          Agent activity input, output, evidence and metadata.
        </DialogDescription>

        {/* Header */}
        <div className="flex h-16 shrink-0 items-center justify-between border-b px-6">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm font-semibold">{act.id}</span>
              <OutcomeBadge outcome={act.outcome} />
              {DEMO_MODE && (
                <Badge className="border-status-pending/30 bg-status-pending/10 text-status-pending text-xs">
                  Demo
                </Badge>
              )}
            </div>
            <p className="truncate text-xs text-muted-foreground">
              {act.agentName} · {act.caseId} · {formatDateTime(act.startedAt)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="ml-4 shrink-0 rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label="Close"
          >
            <X className="size-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-6 overflow-y-auto p-6">

          {/* Summary hero */}
          <div className="rounded-xl border bg-muted/30 p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs text-muted-foreground">Task</p>
                <p className="text-sm font-medium">{act.task}</p>
              </div>
              <DecisionKindChip kind={act.outputSummary.decisionKind} />
            </div>
            <div className="flex flex-wrap gap-6 text-sm">
              <div>
                <p className="text-xs text-muted-foreground">Duration</p>
                <p className="font-medium tabular-nums">{durationLabel(act.durationMs)}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Case</p>
                <p className="font-mono font-medium">{act.caseId}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Transaction</p>
                <p className="font-mono font-medium">{act.transactionId}</p>
              </div>
            </div>
          </div>

          {/* Input summary */}
          <section>
            <SectionTitle>Input summary</SectionTitle>
            <div className="rounded-lg border p-3">
              <InfoRow label="Case ID"><span className="font-mono">{act.inputSummary.caseId}</span></InfoRow>
              <InfoRow label="Transaction"><span className="font-mono">{act.inputSummary.transactionId}</span></InfoRow>
              {act.inputSummary.amountPaise !== undefined && (
                <InfoRow label="Amount">{formatINR(act.inputSummary.amountPaise)}</InfoRow>
              )}
              {act.inputSummary.failureCategory && (
                <InfoRow label="Failure category">{act.inputSummary.failureCategory}</InfoRow>
              )}
              {act.inputSummary.contextFields.map((f) => (
                <InfoRow key={f.label} label={f.label}>{f.value}</InfoRow>
              ))}
            </div>
          </section>

          {/* Output summary */}
          <section>
            <SectionTitle>Output summary</SectionTitle>
            <div className="rounded-lg border p-3 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-medium">{act.outputSummary.decisionLabel}</p>
                <DecisionKindChip kind={act.outputSummary.decisionKind} />
              </div>
              {act.outputSummary.confidence !== undefined && (
                <div>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">Confidence</span>
                    <span className="font-semibold">{act.outputSummary.confidence}%</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-muted">
                    <div
                      className={cn(
                        "h-full rounded-full",
                        act.outputSummary.confidence >= 65 ? "bg-status-recovered" :
                        act.outputSummary.confidence >= 40 ? "bg-status-pending" :
                        "bg-status-failed"
                      )}
                      style={{ width: `${act.outputSummary.confidence}%` }}
                    />
                  </div>
                </div>
              )}
              <ValidationChip
                status={act.outputSummary.validationStatus}
                detail={act.outputSummary.validationDetail}
              />
            </div>
          </section>

          {/* Supporting evidence */}
          <section>
            <SectionTitle>Supporting evidence</SectionTitle>
            <ul className="space-y-2">
              {act.outputSummary.evidencePoints.map((pt, i) => (
                <li key={i} className="flex items-start gap-2 text-sm">
                  <Info className="mt-0.5 size-3.5 shrink-0 text-primary" />
                  {pt}
                </li>
              ))}
            </ul>
            <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
              <Lock className="size-3.5 shrink-0" />
              Internal model reasoning is not exposed. Only validated decision summaries and evidence are shown.
            </p>
          </section>

          {/* Model / provider metadata */}
          {act.modelMetadata ? (
            <section>
              <SectionTitle>Model & provider metadata</SectionTitle>
              <div className="rounded-lg border p-3">
                <InfoRow label="Model">{act.modelMetadata.model}</InfoRow>
                <InfoRow label="Provider">{act.modelMetadata.provider}</InfoRow>
                {act.modelMetadata.promptTokens !== undefined && (
                  <InfoRow label="Prompt tokens">
                    {act.modelMetadata.promptTokens.toLocaleString("en-IN")}
                  </InfoRow>
                )}
                {act.modelMetadata.completionTokens !== undefined && (
                  <InfoRow label="Completion tokens">
                    {act.modelMetadata.completionTokens.toLocaleString("en-IN")}
                  </InfoRow>
                )}
                {act.modelMetadata.latencyMs !== undefined && (
                  <InfoRow label="Latency">{durationLabel(act.modelMetadata.latencyMs)}</InfoRow>
                )}
              </div>
            </section>
          ) : (
            <section>
              <SectionTitle>Model & provider metadata</SectionTitle>
              <div className="rounded-lg border bg-muted/30 p-3">
                <p className="text-sm text-muted-foreground">
                  No model metadata — this decision was made by a deterministic policy engine.
                </p>
              </div>
            </section>
          )}

          {/* Demo notice */}
          {act.dataSource === "demo" && (
            <div className="rounded-lg border border-status-pending/30 bg-status-pending/5 px-4 py-3">
              <p className="text-xs text-status-pending">
                This activity record is synthetic demo data. Connect the backend agent activity API to see live records.
              </p>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
