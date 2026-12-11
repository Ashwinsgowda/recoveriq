"use client";

import * as React from "react";
import {
  X, Bot, ShieldCheck, Zap, Mail, MessageSquare, Info,
  CheckCircle2, XCircle, AlertTriangle, Clock,
} from "lucide-react";
import {
  Dialog, DialogContent, DialogDescription, DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { SubscriptionStatusBadge } from "@/components/subscriptions/subscription-status-badge";
import { SubscriptionRecoveryBadge } from "@/components/subscriptions/subscription-recovery-badge";
import { submitSubscriptionAction } from "@/services/subscriptions-service";
import { DEMO_MODE } from "@/lib/api-client";
import { submitSubscriptionActionApi } from "@/lib/api-services/subscriptions-api";
import { formatINR, formatDate, formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import type {
  SubActionKind,
  SubActionOutcome,
  SubActionResult,
  Subscription,
} from "@/types/subscriptions";

// ---- Helpers ----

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

function ActorChip({ kind }: { kind: "ai" | "policy" | "human" | "gateway" }) {
  const MAP = {
    ai:      { label: "AI",      icon: Bot,         cls: "bg-primary/15 text-primary" },
    policy:  { label: "Policy",  icon: ShieldCheck, cls: "bg-status-pending/15 text-status-pending" },
    gateway: { label: "Gateway", icon: Zap,         cls: "bg-blue-500/15 text-blue-600" },
    human:   { label: "Human",   icon: CheckCircle2, cls: "bg-muted text-muted-foreground" },
  };
  const { label, icon: Icon, cls } = MAP[kind];
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium", cls)}>
      <Icon className="size-3" />{label}
    </span>
  );
}

const CHANNEL_ICONS: Record<string, React.ElementType> = {
  email: Mail, sms: MessageSquare, whatsapp: MessageSquare, in_app: Info,
};

const COMM_STATUS_CLASSES: Record<string, string> = {
  sent:      "text-muted-foreground",
  delivered: "text-status-pending",
  opened:    "text-primary",
  clicked:   "text-status-recovered",
  failed:    "text-status-failed",
};

// ---- Action banner ----

function ActionBanner({ result, onDismiss }: { result: SubActionResult; onDismiss: () => void }) {
  const MAP: Record<SubActionOutcome, { icon: React.ElementType; cls: string }> = {
    success:  { icon: CheckCircle2,  cls: "bg-status-recovered/10 border-status-recovered/30 text-status-recovered" },
    dry_run:  { icon: Info,          cls: "bg-blue-500/10 border-blue-500/30 text-blue-600" },
    error:    { icon: XCircle,       cls: "bg-status-failed/10 border-status-failed/30 text-status-failed" },
    rejected: { icon: AlertTriangle, cls: "bg-status-pending/10 border-status-pending/30 text-status-pending" },
  };
  const { icon: Icon, cls } = MAP[result.outcome];
  return (
    <div className={cn("flex items-start gap-2 rounded-lg border px-4 py-3 text-sm", cls)}>
      <Icon className="mt-0.5 size-4 shrink-0" />
      <p className="flex-1">{result.message}</p>
      <button type="button" onClick={onDismiss} className="shrink-0 opacity-60 hover:opacity-100" aria-label="Dismiss">
        <X className="size-4" />
      </button>
    </div>
  );
}

// ---- Confirm config ----

const CONFIRM: Record<SubActionKind, { title: string; description: string; label: string; variant: "default" | "danger" }> = {
  analyse_renewal:  { title: "Analyse failed renewal?",    description: "AI analysis will be queued for this subscription's failed renewal.", label: "Start analysis", variant: "default" },
  schedule_retry:   { title: "Schedule eligible retry?",   description: "A retry will be queued after cooldown validation on the backend. The backend enforces retry limits and idempotency.", label: "Schedule retry",  variant: "default" },
  send_reminder:    { title: "Send approved reminder?",    description: "A payment reminder will be dispatched via the configured dunning channel. Backend validates consent and send limits.", label: "Send reminder",   variant: "default" },
  stop_recovery:    { title: "Stop recovery for this subscription?", description: "All pending recovery actions will be halted. This cannot be undone.", label: "Stop recovery",   variant: "danger" },
};

// ---- Main ----

interface Props {
  subscription: Subscription | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onActionComplete?: (subId: string) => void;
}

export function SubscriptionDrawer({ subscription: sub, open, onOpenChange, onActionComplete }: Props) {
  const [pendingAction, setPendingAction] = React.useState<SubActionKind | null>(null);
  const [actionLoading, setActionLoading] = React.useState(false);
  const [actionResult,  setActionResult]  = React.useState<SubActionResult | null>(null);

  React.useEffect(() => { setActionResult(null); }, [sub?.id]);

  const handleAction = React.useCallback(async (action: SubActionKind) => {
    if (!sub) return;
    setActionLoading(true);
    setActionResult(null);
    try {
      const result = DEMO_MODE
        ? await submitSubscriptionAction(sub.id, action, true)
        : await submitSubscriptionActionApi(sub.id, action, false);
      setActionResult(result);
      onActionComplete?.(sub.id);
    } catch (err) {
      const message = err instanceof Error ? err.message : "An unexpected error occurred.";
      setActionResult({ outcome: "error", message });
    } finally {
      setActionLoading(false);
      setPendingAction(null);
    }
  }, [sub, onActionComplete]);

  if (!sub) return null;

  const INTERVAL_LABELS: Record<string, string> = {
    monthly: "Monthly", quarterly: "Quarterly",
    half_yearly: "Half-yearly", yearly: "Yearly",
  };

  const BILLING_STATUS_CLASSES: Record<string, string> = {
    paid:     "text-status-recovered",
    failed:   "text-status-failed",
    pending:  "text-status-pending",
    refunded: "text-muted-foreground",
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="left-auto right-0 top-0 flex h-dvh w-full max-w-xl translate-x-0 translate-y-0 flex-col gap-0 rounded-none border-0 border-l bg-background p-0">
          <DialogTitle className="sr-only">Subscription details — {sub.id}</DialogTitle>
          <DialogDescription className="sr-only">
            Billing history, failed renewal events, recovery actions and communications.
          </DialogDescription>

          {/* Header */}
          <div className="flex h-16 shrink-0 items-center justify-between border-b px-6">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-sm font-semibold">{sub.id}</span>
                <SubscriptionStatusBadge status={sub.status} />
                <SubscriptionRecoveryBadge status={sub.recoveryStatus} />
                {DEMO_MODE && (
                  <Badge className="border-status-pending/30 bg-status-pending/10 text-status-pending text-xs">
                    Demo
                  </Badge>
                )}
              </div>
              <p className="truncate text-xs text-muted-foreground">
                {sub.customerName} · {sub.planName} {INTERVAL_LABELS[sub.interval]}
              </p>
            </div>
            <button type="button" onClick={() => onOpenChange(false)}
              className="ml-4 shrink-0 rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Close">
              <X className="size-5" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 space-y-6 overflow-y-auto p-6">
            {actionResult && (
              <ActionBanner result={actionResult} onDismiss={() => setActionResult(null)} />
            )}

            {/* Amount hero */}
            <div className="rounded-xl border bg-muted/30 p-4">
              <p className="text-2xl font-semibold tabular-nums">{formatINR(sub.amountPaise)}</p>
              <p className="text-xs text-muted-foreground">
                per {INTERVAL_LABELS[sub.interval].toLowerCase()} · {sub.planName} plan
              </p>
              <div className="mt-3 flex flex-wrap gap-6 text-sm">
                <div>
                  <p className="text-xs text-muted-foreground">Next billing</p>
                  <p className="font-medium">{sub.nextBillingDate ? formatDate(sub.nextBillingDate) : "—"}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Started</p>
                  <p className="font-medium">{sub.startedAt ? formatDate(sub.startedAt) : "—"}</p>
                </div>
                {sub.retryCount > 0 && (
                  <div>
                    <p className="text-xs text-muted-foreground">Retries used</p>
                    <p className="font-medium text-status-failed">{sub.retryCount} / {sub.maxRetries}</p>
                  </div>
                )}
              </div>
            </div>

            {/* Subscription details */}
            <section>
              <SectionTitle>Subscription details</SectionTitle>
              <div className="rounded-lg border p-3">
                <InfoRow label="Subscription ID"><span className="font-mono">{sub.id}</span></InfoRow>
                <InfoRow label="Customer">{sub.customerName}</InfoRow>
                <InfoRow label="Email">{sub.customerEmail ?? "—"}</InfoRow>
                <InfoRow label="Plan">{sub.planName}{sub.planDescription ? ` · ${sub.planDescription}` : ""}</InfoRow>
                <InfoRow label="Interval">{INTERVAL_LABELS[sub.interval]}</InfoRow>
                {sub.failedRenewalReasonLabel && (
                  <InfoRow label="Failure reason">
                    <span className="text-status-failed">{sub.failedRenewalReasonLabel}</span>
                  </InfoRow>
                )}
                {sub.dataSource && (
                  <InfoRow label="Data source">
                    <Badge className={cn(
                      "text-xs",
                      sub.dataSource === "demo"
                        ? "border-status-pending/30 bg-status-pending/10 text-status-pending"
                        : sub.dataSource === "razorpay_test"
                        ? "border-blue-500/30 bg-blue-500/10 text-blue-600"
                        : "border-status-recovered/30 bg-status-recovered/10 text-status-recovered"
                    )}>
                      {sub.dataSource === "demo" ? "Demo data" :
                       sub.dataSource === "razorpay_test" ? "Razorpay Test Mode" : "Razorpay Live"}
                    </Badge>
                  </InfoRow>
                )}
              </div>
            </section>

            {/* Billing history */}
            <section>
              <SectionTitle>Billing history</SectionTitle>
              {(sub.billingHistory ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">No billing history.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b text-left">
                        <th className="py-2 pr-4 text-xs font-medium uppercase tracking-wide text-muted-foreground">Date</th>
                        <th className="py-2 pr-4 text-xs font-medium uppercase tracking-wide text-muted-foreground">Amount</th>
                        <th className="py-2 pr-4 text-xs font-medium uppercase tracking-wide text-muted-foreground">Status</th>
                        <th className="py-2 pr-4 text-xs font-medium uppercase tracking-wide text-muted-foreground">Invoice</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {(sub.billingHistory ?? []).map((h) => (
                        <tr key={h.id}>
                          <td className="py-2 pr-4 text-muted-foreground">{formatDate(h.date)}</td>
                          <td className="py-2 pr-4 tabular-nums">{formatINR(h.amountPaise)}</td>
                          <td className={cn("py-2 pr-4 capitalize", BILLING_STATUS_CLASSES[h.status])}>{h.status}</td>
                          <td className="py-2 pr-4 font-mono text-xs text-muted-foreground">{h.invoiceId ?? "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Failed renewal events */}
            {(sub.failedRenewalEvents ?? []).length > 0 && (
              <section>
                <SectionTitle>Failed renewal events</SectionTitle>
                <ul className="space-y-2">
                  {(sub.failedRenewalEvents ?? []).map((e) => (
                    <li key={e.id} className="rounded-lg border border-status-failed/20 bg-status-failed/5 p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-medium text-status-failed">
                            Attempt {e.retryNumber} — {e.reasonLabel}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {formatDateTime(e.date)} · {formatINR(e.amountPaise)}
                            {e.gatewayCode ? ` · ${e.gatewayCode}` : ""}
                          </p>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {/* Recovery timeline */}
            {(sub.recoveryActions ?? []).length > 0 && (
              <section>
                <SectionTitle>Recovery timeline</SectionTitle>
                <ol className="space-y-4">
                  {(sub.recoveryActions ?? []).map((a, i) => (
                    <li key={a.id} className="flex gap-3">
                      <div className="flex flex-col items-center">
                        <span className="mt-1 size-2 shrink-0 rounded-full bg-foreground/30" />
                        {i < (sub.recoveryActions ?? []).length - 1 && (
                          <span className="w-px flex-1 bg-border" />
                        )}
                      </div>
                      <div className="-mt-0.5 pb-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium">{a.label}</span>
                          <ActorChip kind={a.actorKind} />
                          {a.isDemoAction && (
                            <span className="text-xs text-muted-foreground">(demo)</span>
                          )}
                        </div>
                        {a.detail && <p className="text-xs text-muted-foreground">{a.detail}</p>}
                        <p className="text-xs text-muted-foreground">
                          {formatDateTime(a.timestamp)} · {a.actor}
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
            )}

            {/* Customer communications */}
            {(sub.communications ?? []).length > 0 && (
              <section>
                <SectionTitle>Customer communication history</SectionTitle>
                <ul className="space-y-2">
                  {(sub.communications ?? []).map((c) => {
                    const ChanIcon = CHANNEL_ICONS[c.channel] ?? Info;
                    return (
                      <li key={c.id} className="flex items-start gap-3 rounded-lg border p-3">
                        <ChanIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                        <div className="flex-1 min-w-0">
                          <p className="truncate text-sm font-medium">{c.subject}</p>
                          <p className="text-xs text-muted-foreground">
                            {c.channel.toUpperCase()} · {formatDateTime(c.sentAt)}
                            {c.templateId ? ` · ${c.templateId}` : ""}
                          </p>
                        </div>
                        <span className={cn("text-xs font-medium capitalize", COMM_STATUS_CLASSES[c.status])}>
                          {c.status}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
          </div>

          {/* Action bar */}
          <div className="shrink-0 border-t bg-background p-4">
            {DEMO_MODE ? (
              <p className="mb-3 flex items-center gap-1.5 text-xs text-blue-600">
                <Info className="size-3.5 shrink-0" />
                Dry-run mode. All actions are simulated — no real API calls.
              </p>
            ) : (
              <p className="mb-3 text-xs text-muted-foreground">
                All actions are validated server-side. Retry limits, cooldowns and consent are
                enforced by the backend.
              </p>
            )}

            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" disabled={!sub.canAnalyse || actionLoading}
                title={!sub.canAnalyse ? "Analysis not available for this case" : undefined}
                onClick={() => setPendingAction("analyse_renewal")}>
                <Bot className="size-4" /> Analyse failed renewal
              </Button>

              <Button variant="outline" size="sm" disabled={!sub.canScheduleRetry || actionLoading}
                title={!sub.canScheduleRetry ? "Retry not available" : undefined}
                onClick={() => setPendingAction("schedule_retry")}>
                <Clock className="size-4" /> Schedule eligible retry
              </Button>

              <Button variant="outline" size="sm" disabled={!sub.canSendReminder || actionLoading}
                title={!sub.canSendReminder ? "Reminder not available for this state" : undefined}
                onClick={() => setPendingAction("send_reminder")}>
                <Mail className="size-4" /> Send approved reminder
              </Button>

              <Button variant="outline" size="sm"
                className="text-status-failed hover:border-status-failed/50 hover:text-status-failed"
                disabled={!sub.canStopRecovery || actionLoading}
                title={!sub.canStopRecovery ? "No active recovery to stop" : undefined}
                onClick={() => setPendingAction("stop_recovery")}>
                <XCircle className="size-4" /> Stop recovery
              </Button>
            </div>

            {!sub.canAnalyse && !sub.canScheduleRetry && !sub.canSendReminder && (
              <p className="mt-2 text-xs text-muted-foreground">
                Actions disabled — subscription status: <strong>{sub.status}</strong>, recovery: <strong>{sub.recoveryStatus}</strong>.
              </p>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {pendingAction && (
        <ConfirmationDialog
          open={pendingAction !== null}
          onOpenChange={(o) => { if (!o) setPendingAction(null); }}
          title={CONFIRM[pendingAction].title}
          description={CONFIRM[pendingAction].description}
          confirmLabel={CONFIRM[pendingAction].label}
          variant={CONFIRM[pendingAction].variant}
          loading={actionLoading}
          onConfirm={() => handleAction(pendingAction)}
        />
      )}
    </>
  );
}
