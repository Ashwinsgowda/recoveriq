"use client";

import * as React from "react";
import { AnimatePresence, motion } from "framer-motion";
import { EASE_OUT_EXPO } from "@/components/motion/primitives";
import {
  X,
  Bot,
  ShieldCheck,
  Zap,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Info,
  FileText,
  ChevronDown,
  ChevronUp,
  QrCode,
  Languages,
  Repeat,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { RecoveryStatusBadge } from "@/components/recovery/recovery-status-badge";
import { PriorityBadge } from "@/components/recovery/priority-badge";
import { QrPaymentModal } from "@/components/payments/qr-payment-modal";
import { ShapExplanationPanel } from "@/components/recovery/shap-explanation-panel";
import { submitAction } from "@/services/recovery-service";
import { DEMO_MODE } from "@/lib/api-client";
import { submitRecoveryAction } from "@/lib/api-services/recovery-api";
import { formatINR, formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import type {
  ActionOutcome,
  ActionResult,
  RecoveryAction,
  RecoveryCase,
  TimelineEvent,
} from "@/types/recovery";

// ---- Sub-components ----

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

// ---- Actor kind chip ----

function ActorKindChip({ kind }: { kind: TimelineEvent["actorKind"] }) {
  const MAP: Record<
    TimelineEvent["actorKind"],
    { label: string; icon: React.ElementType; className: string }
  > = {
    ai:      { label: "AI",      icon: Bot,         className: "bg-primary/15 text-primary" },
    policy:  { label: "Policy",  icon: ShieldCheck,  className: "bg-status-pending/15 text-status-pending" },
    gateway: { label: "Gateway", icon: Zap,          className: "bg-blue-500/15 text-blue-600" },
    human:   { label: "Human",   icon: CheckCircle2, className: "bg-muted text-muted-foreground" },
  };
  const { label, icon: Icon, className } = MAP[kind];
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium", className)}>
      <Icon className="size-3" />
      {label}
    </span>
  );
}

// ---- Timeline ----

function Timeline({ events }: { events: TimelineEvent[] }) {
  return (
    <ol className="space-y-4">
      {events.map((e, i) => (
        <motion.li
          key={e.id}
          initial={{ opacity: 0, x: -6 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.22, delay: Math.min(i * 0.035, 0.25), ease: EASE_OUT_EXPO }}
          className="flex gap-3"
        >
          <div className="flex flex-col items-center">
            <span className="mt-1 size-2 shrink-0 rounded-full bg-foreground/30" />
            {i < events.length - 1 ? <span className="w-px flex-1 bg-border" /> : null}
          </div>
          <div className="-mt-0.5 pb-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-medium">{e.label}</span>
              <ActorKindChip kind={e.actorKind} />
            </div>
            {e.detail ? (
              <p className="text-xs text-muted-foreground">{e.detail}</p>
            ) : null}
            {e.amountPaise !== undefined ? (
              <p className="text-xs font-medium text-status-recovered">
                {formatINR(e.amountPaise)}
              </p>
            ) : null}
            <p className="text-xs text-muted-foreground">
              {formatDateTime(e.timestamp)} · {e.actor}
            </p>
          </div>
        </motion.li>
      ))}
    </ol>
  );
}

// ---- Action result banner ----

function ActionBanner({
  result,
  onDismiss,
}: {
  result: ActionResult;
  onDismiss: () => void;
}) {
  const MAP: Record<ActionOutcome, { icon: React.ElementType; className: string }> = {
    success:  { icon: CheckCircle2,  className: "bg-status-recovered/10 border-status-recovered/30 text-status-recovered" },
    dry_run:  { icon: Info,          className: "bg-blue-500/10 border-blue-500/30 text-blue-600" },
    error:    { icon: XCircle,       className: "bg-status-failed/10 border-status-failed/30 text-status-failed" },
    rejected: { icon: AlertTriangle, className: "bg-status-pending/10 border-status-pending/30 text-status-pending" },
  };
  const { icon: Icon, className } = MAP[result.outcome];
  return (
    <motion.div
      initial={{ opacity: 0, y: -8, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -4 }}
      transition={{ duration: 0.25, ease: EASE_OUT_EXPO }}
      className={cn("flex items-start gap-2 rounded-lg border px-4 py-3 text-sm", className)}
    >
      <motion.span
        initial={result.outcome === "success" ? { scale: 0.5, rotate: -15 } : false}
        animate={{ scale: 1, rotate: 0 }}
        transition={{ type: "spring", stiffness: 420, damping: 20 }}
      >
        <Icon className="mt-0.5 size-4 shrink-0" />
      </motion.span>
      <p className="flex-1">{result.message}</p>
      <button
        type="button"
        onClick={onDismiss}
        className="shrink-0 opacity-60 transition-opacity hover:opacity-100"
        aria-label="Dismiss"
      >
        <X className="size-4" />
      </button>
    </motion.div>
  );
}

// ---- Confirm config ----

const CONFIRM_CONFIG: Record<
  RecoveryAction,
  { title: string; description: string; confirmLabel: string; variant: "default" | "danger" }
> = {
  analyse: {
    title:        "Start AI analysis?",
    description:  "This will queue an AI root-cause analysis for this case.",
    confirmLabel: "Start analysis",
    variant:      "default",
  },
  approve: {
    title:        "Approve recovery action?",
    description:  "Policy approval will be recorded. Execution requires a separate confirm step.",
    confirmLabel: "Approve",
    variant:      "default",
  },
  execute: {
    title:        "Execute recovery?",
    description:  "This will submit a recovery request to the payment gateway. The backend validates retry limits, cooldowns and idempotency before execution.",
    confirmLabel: "Execute recovery",
    variant:      "default",
  },
  stop: {
    title:        "Stop recovery?",
    description:  "In-flight execution will be halted. This cannot be undone.",
    confirmLabel: "Stop recovery",
    variant:      "danger",
  },
  hinglish_outreach: {
    title:        "Dispatch Hinglish Voice / WhatsApp nudge?",
    description:  "Sends a localized Hinglish payment recovery script with UPI QR link, gated by customer consent & reminder caps.",
    confirmLabel: "Send Hinglish nudge",
    variant:      "default",
  },
  mandate_retry: {
    title:        "Execute Mandate Retry Sequencer?",
    description:  "Triggers a policy-bounded smart retry aligned with NPCI/bank health windows.",
    confirmLabel: "Run Mandate Retry",
    variant:      "default",
  },
  checkout_nudge: {
    title:        "Send Checkout Drop-off Recovery link?",
    description:  "Dispatches a single-use UPI checkout recovery prompt to complete the abandoned payment.",
    confirmLabel: "Send checkout link",
    variant:      "default",
  },
};

// ---- Main component ----

interface Props {
  recoveryCase: RecoveryCase | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onActionComplete?: (caseId?: string) => void;
}

export function CaseWorkspace({ recoveryCase: initialCase, open, onOpenChange, onActionComplete }: Props) {
  const [pendingAction, setPendingAction] = React.useState<RecoveryAction | null>(null);
  const [actionLoading, setActionLoading] = React.useState(false);
  const [actionResult, setActionResult] = React.useState<ActionResult | null>(null);
  const [timelineExpanded, setTimelineExpanded] = React.useState(true);
  const [liveCase, setLiveCase] = React.useState<RecoveryCase | null>(initialCase);
  const [qrOpen, setQrOpen] = React.useState(false);

  // Sync liveCase when the selected case changes (including detail hydration)
  React.useEffect(() => {
    setLiveCase(initialCase);
  }, [initialCase]);

  React.useEffect(() => {
    setActionResult(null);
    setTimelineExpanded(true);
  }, [initialCase?.id]);

  const handleAction = React.useCallback(
    async (action: RecoveryAction) => {
      if (!liveCase) return;
      setActionLoading(true);
      setActionResult(null);
      try {
        const result = DEMO_MODE
          ? await submitAction(liveCase.id, action, true)
          : await submitRecoveryAction(liveCase.id, action, false);
        setActionResult(result);
        // Update the displayed case with fresh data from the response
        if (result.updatedCase) {
          setLiveCase(result.updatedCase as RecoveryCase);
        }
        onActionComplete?.(liveCase.id);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "An unexpected error occurred.";
        setActionResult({ outcome: "error", message });
      } finally {
        setActionLoading(false);
        setPendingAction(null);
      }
    },
    [liveCase, onActionComplete]
  );

  if (!liveCase) return null;
  // liveCase is non-null from here; shadow the prop name for the rest of the component
  const rc = liveCase as RecoveryCase;

  const diag = rc.diagnosis;
  const policy = rc.policyEligibility;

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="left-auto right-0 top-0 flex h-dvh w-full max-w-2xl translate-x-0 translate-y-0 flex-col gap-0 rounded-none border-0 border-l bg-background p-0">
          <DialogTitle className="sr-only">Case workspace — {rc.id}</DialogTitle>
          <DialogDescription className="sr-only">
            Recovery case details, AI diagnosis, policy eligibility and action controls.
          </DialogDescription>

          {/* Header */}
          <div className="flex h-16 shrink-0 items-center justify-between border-b px-6">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-mono text-sm font-semibold">{rc.id}</span>
                <RecoveryStatusBadge status={rc.status} />
                <PriorityBadge priority={rc.priority} />
                {DEMO_MODE ? (
                  <Badge className="border-status-pending/30 bg-status-pending/10 text-status-pending text-xs">
                    Demo mode
                  </Badge>
                ) : null}
              </div>
              <p className="truncate text-xs text-muted-foreground">
                {rc.customerName} · {rc.transactionId}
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

          {/* Scrollable body */}
          <div className="flex-1 space-y-6 overflow-y-auto p-6">
            <AnimatePresence>
              {actionResult ? (
                <ActionBanner
                  result={actionResult}
                  onDismiss={() => setActionResult(null)}
                />
              ) : null}
            </AnimatePresence>

            {/* Amount hero */}
            <div className="rounded-xl border bg-muted/30 p-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-2xl font-semibold tabular-nums">
                    {formatINR(rc.amountPaise)}
                  </p>
                  <p className="text-xs text-muted-foreground">Amount at risk</p>
                </div>
                <div className="text-right">
                  <p className="text-xl font-semibold tabular-nums text-status-recovered">
                    {formatINR(rc.expectedRecoveryPaise)}
                  </p>
                  <p className="text-xs text-muted-foreground">Expected recovery</p>
                </div>
              </div>

              {/* ML probability bar */}
              <div className="mt-4">
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">ML recovery probability</span>
                  <span className="font-semibold">{rc.mlProbability}%</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-muted">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${rc.mlProbability}%` }}
                    transition={{ duration: 0.6, ease: EASE_OUT_EXPO }}
                    className={cn(
                      "h-full rounded-full",
                      rc.mlProbability >= 70
                        ? "bg-status-recovered"
                        : rc.mlProbability >= 40
                        ? "bg-status-pending"
                        : "bg-status-failed"
                    )}
                  />
                </div>
              </div>
            </div>

            {/* Bounded 5-stage workflow stepper */}
            <section className="rounded-xl border bg-muted/20 p-3">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                Bounded Recovery Pipeline
              </p>
              <div className="grid grid-cols-5 gap-1.5 text-center text-[11px]">
                {[
                  { label: "Detected", done: true },
                  { label: "Diagnosed", done: Boolean(diag) },
                  { label: "Policy Gate", done: Boolean(policy?.eligible) },
                  { label: "Intervened", done: ["approved", "executing", "recovered"].includes(rc.status) },
                  { label: "Captured", done: rc.status === "recovered" },
                ].map((step) => (
                  <div
                    key={step.label}
                    className={cn(
                      "rounded-md border px-1.5 py-1.5 font-medium",
                      step.done
                        ? "border-status-recovered/40 bg-status-recovered/10 text-status-recovered"
                        : "bg-background text-muted-foreground",
                    )}
                  >
                    {step.label}
                  </div>
                ))}
              </div>
            </section>

            {/* Causal SHAP Attribution & Cost-Benefit Optimization */}
            <ShapExplanationPanel caseId={rc.id} />

            {/* 1. Transaction details */}
            <section>
              <SectionTitle>1 · Transaction details</SectionTitle>
              <div className="rounded-lg border p-3">
                <InfoRow label="Transaction ID">
                  <span className="font-mono">{rc.transactionId}</span>
                </InfoRow>
                <InfoRow label="Customer">{rc.customerName}</InfoRow>
                <InfoRow label="Email">{rc.customerEmail ?? "—"}</InfoRow>
                <InfoRow label="Failure category">{rc.failureCategoryLabel}</InfoRow>
                <InfoRow label="Created">{formatDateTime(rc.createdAt)}</InfoRow>
                <InfoRow label="Last updated">{rc.updatedAt ? formatDateTime(rc.updatedAt) : "—"}</InfoRow>
              </div>
            </section>

            {/* 2 + 3. AI root-cause diagnosis & evidence */}
            <section>
              <div className="mb-3 flex items-center gap-2">
                <SectionTitle>2 · AI root-cause diagnosis</SectionTitle>
                <Bot className="mb-3 size-4 text-primary" aria-hidden />
                {diag?.isDemoResponse ? (
                  <Badge className="mb-3 border-status-pending/30 bg-status-pending/10 text-status-pending text-xs">
                    Demo response — not a real AI result
                  </Badge>
                ) : null}
              </div>

              {diag ? (
                <div className="space-y-3">
                  <div className="rounded-lg border p-3">
                    <InfoRow label="Root cause">{diag.rootCause}</InfoRow>
                    <InfoRow label="AI confidence">
                      <span
                        className={
                          diag.confidence >= 70
                            ? "text-status-recovered"
                            : diag.confidence >= 45
                            ? "text-status-pending"
                            : "text-status-failed"
                        }
                      >
                        {diag.confidence}%
                      </span>
                    </InfoRow>
                    <InfoRow label="Recovery window closes">
                      {formatDateTime(diag.estimatedWindowClose)}
                    </InfoRow>
                  </div>

                  {/* Supporting evidence */}
                  <div>
                    <SectionTitle>3 · Supporting evidence</SectionTitle>
                    <ul className="space-y-1.5">
                      {(diag.evidencePoints ?? []).map((pt, i) => (
                        <li key={i} className="flex items-start gap-2 text-sm">
                          <Info className="mt-0.5 size-3.5 shrink-0 text-primary" />
                          {pt}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No diagnosis available. Use &ldquo;Analyse Case&rdquo; to trigger AI analysis.
                </p>
              )}
            </section>

            {/* 6. Recommended next-best action */}
            {diag ? (
              <section>
                <SectionTitle>6 · Recommended next-best action</SectionTitle>
                <div className="rounded-lg border border-primary/30 bg-primary/5 p-4">
                  <div className="flex items-start gap-3">
                    <Bot className="mt-0.5 size-5 shrink-0 text-primary" />
                    <div>
                      <p className="font-medium">{diag.recommendedActionLabel}</p>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {diag.recommendation}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        AI recommendation · confidence {diag.confidence}% ·{" "}
                        {diag.isDemoResponse ? "demo response" : "live model"}
                      </p>
                    </div>
                  </div>
                </div>
              </section>
            ) : null}

            {/* Hinglish Voice & WhatsApp Recovery Card */}
            {rc.status !== "recovered" && rc.status !== "ineligible" && rc.status !== "stopped" ? (
              <section>
                <div className="mb-3 flex items-center gap-2">
                  <SectionTitle>Hinglish Voice / WhatsApp Intervention</SectionTitle>
                  <Languages className="mb-3 size-4 text-primary" aria-hidden />
                </div>
                <div className="rounded-lg border border-primary/25 bg-primary/5 p-3.5 space-y-2.5">
                  <p className="text-xs italic text-foreground/90">
                    &ldquo;Namaste {rc.customerName.split(" ")[0]} ji, RecoverIQ merchant ki taraf se reminder hai — aapka {formatINR(rc.amountPaise)} ka payment ({rc.failureCategoryLabel.toLowerCase()}) complete nahi ho paya tha. Neeche diye Razorpay UPI link se 10 second mein pay kar sakte hain.&rdquo;
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={actionLoading}
                      onClick={() => setPendingAction("hinglish_outreach")}
                    >
                      <Languages className="size-3.5" />
                      Dispatch Hinglish Nudge
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={actionLoading}
                      onClick={() => setPendingAction("mandate_retry")}
                    >
                      <Repeat className="size-3.5" />
                      Mandate Retry Sequencer
                    </Button>
                  </div>
                </div>
              </section>
            ) : null}

            {/* 7. Policy eligibility */}
            <section>
              <div className="mb-3 flex items-center gap-2">
                <SectionTitle>7 · Policy eligibility</SectionTitle>
                <ShieldCheck className="mb-3 size-4 text-status-pending" aria-hidden />
              </div>
              {policy ? (
                <div
                  className={cn(
                    "rounded-lg border p-3",
                    policy.eligible
                      ? "border-status-recovered/30 bg-status-recovered/5"
                      : "border-status-failed/30 bg-status-failed/5"
                  )}
                >
                  <InfoRow label="Eligible">
                    {policy.eligible ? (
                      <span className="text-status-recovered">Yes</span>
                    ) : (
                      <span className="text-status-failed">No</span>
                    )}
                  </InfoRow>
                  <InfoRow label="Rule">{policy.ruleName}</InfoRow>
                  <InfoRow label="Reason">{policy.reason}</InfoRow>
                  <InfoRow label="Retries used">
                    {policy.retriesUsed} / {policy.maxRetries}
                  </InfoRow>
                  {policy.cooldownRemainingMs > 0 ? (
                    <InfoRow label="Cooldown remaining">
                      {Math.ceil(policy.cooldownRemainingMs / 60_000)} min
                    </InfoRow>
                  ) : null}
                  <InfoRow label="Requires manual approval">
                    {policy.requiresManualApproval ? "Yes" : "No"}
                  </InfoRow>
                  <p className="mt-2 text-xs text-muted-foreground">
                    Policy check · deterministic rule engine · not AI
                  </p>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">Policy check pending.</p>
              )}
            </section>

            {/* 8. Complete action timeline */}
            <section>
              <button
                type="button"
                className="mb-3 flex w-full items-center justify-between"
                onClick={() => setTimelineExpanded((v) => !v)}
              >
                <SectionTitle>8 · Complete action timeline</SectionTitle>
                {timelineExpanded ? (
                  <ChevronUp className="size-4 text-muted-foreground" />
                ) : (
                  <ChevronDown className="size-4 text-muted-foreground" />
                )}
              </button>
              {timelineExpanded ? (
                (rc.timeline ?? []).length > 0 ? (
                  <Timeline events={rc.timeline ?? []} />
                ) : (
                  <p className="text-sm text-muted-foreground">No timeline events yet.</p>
                )
              ) : null}
            </section>
          </div>

          {/* Action bar */}
          <div className="shrink-0 border-t bg-background p-4">
            {DEMO_MODE ? (
              <p className="mb-3 flex items-center gap-1.5 text-xs text-blue-600">
                <Info className="size-3.5 shrink-0" />
                Dry-run mode active. All actions are simulated — no real API calls are made.
              </p>
            ) : (
              <p className="mb-3 text-xs text-muted-foreground">
                All financial operations are validated server-side. This UI does not
                authorise payments independently.
              </p>
            )}

            <div className="flex flex-wrap gap-2">
              {/* Analyse */}
              <Button
                variant="outline"
                size="sm"
                disabled={actionLoading}
                onClick={() => setPendingAction("analyse")}
              >
                <Bot className="size-4" />
                Analyse case
              </Button>

              {/* Approve */}
              <Button
                variant="outline"
                size="sm"
                disabled={!rc.canApprove || actionLoading}
                title={!rc.canApprove ? "Case is not in an approvable state" : undefined}
                onClick={() => setPendingAction("approve")}
              >
                <ShieldCheck className="size-4" />
                Approve
              </Button>

              {/* Execute */}
              <Button
                variant="default"
                size="sm"
                disabled={!rc.canExecute || actionLoading}
                title={!rc.canExecute ? "Case must be approved before execution" : undefined}
                onClick={() => setPendingAction("execute")}
              >
                <Zap className="size-4" />
                Execute recovery
              </Button>

              {/* Stop */}
              <Button
                variant="outline"
                size="sm"
                className="text-status-failed hover:border-status-failed/50 hover:text-status-failed"
                disabled={!rc.canStop || actionLoading}
                title={!rc.canStop ? "No active recovery to stop" : undefined}
                onClick={() => setPendingAction("stop")}
              >
                <XCircle className="size-4" />
                Stop recovery
              </Button>

              {/* Generate Payment QR */}
              {!DEMO_MODE && rc.status !== "recovered" ? (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={actionLoading}
                  onClick={() => setQrOpen(true)}
                >
                  <QrCode className="size-4" />
                  Generate Payment QR
                </Button>
              ) : null}

              {/* Audit trail (placeholder — backend feature) */}
              <Button
                variant="ghost"
                size="sm"
                disabled
                title="Audit trail requires backend connection"
              >
                <FileText className="size-4" />
                View audit trail
              </Button>
            </div>

            {!rc.canExecute && !rc.canApprove && rc.status !== "open" ? (
              <p className="mt-2 text-xs text-muted-foreground">
                Actions disabled — case status: <strong>{rc.status}</strong>.
                {["captured", "pending", "refunded", "cancelled", "ineligible"].includes(rc.status)
                  ? " Payment is not eligible for recovery actions."
                  : null}
              </p>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>

      {/* Confirmation dialog — shown for the pending action */}
      {pendingAction ? (
        <ConfirmationDialog
          open={pendingAction !== null}
          onOpenChange={(o) => { if (!o) setPendingAction(null); }}
          title={CONFIRM_CONFIG[pendingAction].title}
          description={CONFIRM_CONFIG[pendingAction].description}
          confirmLabel={CONFIRM_CONFIG[pendingAction].confirmLabel}
          variant={CONFIRM_CONFIG[pendingAction].variant}
          loading={actionLoading}
          onConfirm={() => handleAction(pendingAction)}
        />
      ) : null}

      <QrPaymentModal
        open={qrOpen}
        onOpenChange={setQrOpen}
        transactionId={rc.transactionId}
        customerName={rc.customerName}
        outstandingAmountPaise={rc.amountPaise}
        recoveryCaseId={rc.id}
        onPaymentSuccess={(qrData) => {
          setActionResult({
            outcome: "success",
            message: `UPI QR payment verified (${formatINR(qrData.amount)} · ${qrData.razorpay_payment_id ?? "captured"}). Case marked recovered.`,
          });
          onActionComplete?.(rc.id);
        }}
      />
    </>
  );
}
