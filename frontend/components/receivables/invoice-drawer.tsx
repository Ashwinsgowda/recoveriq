"use client";

import * as React from "react";
import {
  X, Mail, MessageSquare, CheckCircle2, XCircle,
  AlertTriangle, Info, Clock, FileText, ChevronDown, ChevronUp,
} from "lucide-react";
import {
  Dialog, DialogContent, DialogDescription, DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { InvoiceStatusBadge } from "@/components/receivables/invoice-status-badge";
import { AgingBadge } from "@/components/receivables/aging-badge";
import {
  sendInvoiceReminder,
  recordPromiseToPay,
  markInvoiceResolved,
} from "@/services/receivables-service";
import { DEMO_MODE } from "@/lib/api-client";
import {
  sendReminderApi,
  recordPromiseApi,
  markResolvedApi,
} from "@/lib/api-services/receivables-api";
import { formatINR, formatDate, formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import type {
  Invoice,
  ReceivablesActionOutcome,
  ReceivablesActionResult,
  ReminderChannel,
} from "@/types/receivables";

// ---- Helpers ----

function SectionTitle({
  children, toggle, expanded,
}: { children: React.ReactNode; toggle?: () => void; expanded?: boolean }) {
  if (toggle !== undefined) {
    return (
      <button type="button" onClick={toggle}
        className="mb-3 flex w-full items-center justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{children}</h3>
        {expanded ? <ChevronUp className="size-4 text-muted-foreground" /> : <ChevronDown className="size-4 text-muted-foreground" />}
      </button>
    );
  }
  return <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{children}</h3>;
}

function InfoRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-1.5">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="text-right text-sm font-medium">{children}</span>
    </div>
  );
}

function ActionBanner({ result, onDismiss }: { result: ReceivablesActionResult; onDismiss: () => void }) {
  const MAP: Record<ReceivablesActionOutcome, { icon: React.ElementType; cls: string }> = {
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

const CHANNEL_ICONS: Record<ReminderChannel, React.ElementType> = {
  email: Mail, sms: MessageSquare, whatsapp: MessageSquare,
};

const COMM_STATUS_CLS: Record<string, string> = {
  sent: "text-muted-foreground", delivered: "text-status-pending",
  opened: "text-primary", clicked: "text-status-recovered", failed: "text-status-failed",
};

const PROMISE_STATUS_CLS: Record<string, string> = {
  promised: "text-status-pending", kept: "text-status-recovered",
  broken: "text-status-failed", partial: "text-status-pending",
};

// ---- Reminder composer ----

const DEFAULT_BODY = (inv: Invoice) =>
  `Dear ${inv.customerName},\n\nThis is a reminder that invoice ${inv.invoiceNumber} for ${formatINR(inv.balancePaise)} is outstanding.\n\nPlease arrange payment at your earliest convenience. If you have already made the payment, please disregard this message.\n\nThank you,\nCollections team`;

function ReminderComposer({
  invoice,
  onSend,
  onCancel,
  loading,
}: {
  invoice: Invoice;
  onSend: (channel: ReminderChannel, subject: string, body: string) => void;
  onCancel: () => void;
  loading: boolean;
}) {
  const [channel, setChannel] = React.useState<ReminderChannel>("email");
  const [subject, setSubject] = React.useState(
    `Payment reminder — ${invoice.invoiceNumber}`
  );
  const [body, setBody] = React.useState(DEFAULT_BODY(invoice));

  return (
    <div className="space-y-3 rounded-xl border p-4">
      <p className="text-sm font-medium">Compose reminder</p>

      <div className="flex gap-2">
        {(["email", "sms", "whatsapp"] as ReminderChannel[]).map((ch) => {
          const Icon = CHANNEL_ICONS[ch];
          return (
            <button
              key={ch}
              type="button"
              onClick={() => setChannel(ch)}
              className={cn(
                "flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors",
                channel === ch
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border text-muted-foreground hover:text-foreground"
              )}
            >
              <Icon className="size-3.5" />
              {ch.charAt(0).toUpperCase() + ch.slice(1)}
            </button>
          );
        })}
      </div>

      {channel === "email" && (
        <div>
          <label className="mb-1 block text-xs text-muted-foreground">Subject</label>
          <Input value={subject} onChange={(e) => setSubject(e.target.value)} />
        </div>
      )}

      <div>
        <label className="mb-1 block text-xs text-muted-foreground">
          Message preview{DEMO_MODE ? " (demo — not sent)" : ""}
        </label>
        <textarea
          className="h-36 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] resize-none"
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
      </div>

      <div className="flex gap-2">
        <Button size="sm" disabled={loading || !body.trim()}
          onClick={() => onSend(channel, subject, body)}>
          <Mail className="size-4" /> Send reminder
        </Button>
        <Button variant="ghost" size="sm" onClick={onCancel} disabled={loading}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

// ---- Promise to Pay form ----

function PromiseForm({
  invoice,
  onRecord,
  onCancel,
  loading,
}: {
  invoice: Invoice;
  onRecord: (date: string, amountPaise: number, notes: string) => void;
  onCancel: () => void;
  loading: boolean;
}) {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 7);
  const [date,   setDate]   = React.useState(tomorrow.toISOString().slice(0, 10));
  const [amount, setAmount] = React.useState(String(invoice.balancePaise / 100));
  const [notes,  setNotes]  = React.useState("");
  const amountPaise = Math.round(parseFloat(amount || "0") * 100);

  return (
    <div className="space-y-3 rounded-xl border p-4">
      <p className="text-sm font-medium">Record promise to pay</p>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="mb-1 block text-xs text-muted-foreground">Promise date</label>
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div>
          <label className="mb-1 block text-xs text-muted-foreground">Amount (₹)</label>
          <Input
            type="number" min="0" step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </div>
      </div>

      <div>
        <label className="mb-1 block text-xs text-muted-foreground">Notes (optional)</label>
        <Input value={notes} onChange={(e) => setNotes(e.target.value)}
          placeholder="e.g. Customer confirmed via phone" />
      </div>

      <div className="flex gap-2">
        <Button size="sm" disabled={loading || !date || amountPaise <= 0}
          onClick={() => onRecord(date, amountPaise, notes)}>
          <Clock className="size-4" /> Record promise
        </Button>
        <Button variant="ghost" size="sm" onClick={onCancel} disabled={loading}>Cancel</Button>
      </div>
    </div>
  );
}

// ---- Main drawer ----

type ActivePanel = null | "reminder" | "promise" | "confirm_resolve";

interface Props {
  invoice: Invoice | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onActionComplete?: (invoiceId: string) => void;
}

export function InvoiceDrawer({ invoice: inv, open, onOpenChange, onActionComplete }: Props) {
  const [activePanel,  setActivePanel]  = React.useState<ActivePanel>(null);
  const [actionLoading, setActionLoading] = React.useState(false);
  const [actionResult,  setActionResult]  = React.useState<ReceivablesActionResult | null>(null);
  const [auditExpanded, setAuditExpanded] = React.useState(false);

  React.useEffect(() => { setActionResult(null); setActivePanel(null); setAuditExpanded(false); }, [inv?.id]);

  const wrap = async (fn: () => Promise<ReceivablesActionResult>) => {
    setActionLoading(true);
    setActionResult(null);
    try {
      const res = await fn();
      setActionResult(res);
      if (inv) onActionComplete?.(inv.id);
    }
    catch (err) {
      const message = err instanceof Error ? err.message : "An unexpected error occurred.";
      setActionResult({ outcome: "error", message });
    }
    finally { setActionLoading(false); setActivePanel(null); }
  };

  if (!inv) return null;

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="left-auto right-0 top-0 flex h-dvh w-full max-w-xl translate-x-0 translate-y-0 flex-col gap-0 rounded-none border-0 border-l bg-background p-0">
          <DialogTitle className="sr-only">Invoice — {inv.invoiceNumber}</DialogTitle>
          <DialogDescription className="sr-only">Invoice details, payment records, reminders and actions.</DialogDescription>

          {/* Header */}
          <div className="flex h-16 shrink-0 items-center justify-between border-b px-6">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-sm font-semibold">{inv.invoiceNumber}</span>
                <InvoiceStatusBadge status={inv.status} />
                <AgingBadge bucket={inv.agingBucket} />
                {DEMO_MODE && (
                  <Badge className="border-status-pending/30 bg-status-pending/10 text-status-pending text-xs">Demo</Badge>
                )}
              </div>
              <p className="truncate text-xs text-muted-foreground">{inv.customerName}{inv.customerEmail ? ` · ${inv.customerEmail}` : ""}</p>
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
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-2xl font-semibold tabular-nums">{formatINR(inv.totalAmountPaise)}</p>
                  <p className="text-xs text-muted-foreground">Total invoice amount</p>
                </div>
                {inv.balancePaise > 0 && (
                  <div className="text-right">
                    <p className="text-xl font-semibold tabular-nums text-status-failed">{formatINR(inv.balancePaise)}</p>
                    <p className="text-xs text-muted-foreground">Outstanding balance</p>
                  </div>
                )}
              </div>
              {inv.paidAmountPaise > 0 && (
                <div className="mt-3">
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="text-muted-foreground">Paid</span>
                    <span className="font-medium text-status-recovered">{formatINR(inv.paidAmountPaise)}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-status-recovered transition-all"
                      style={{ width: `${Math.round((inv.paidAmountPaise / inv.totalAmountPaise) * 100)}%` }} />
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Paid amount is based on verified payment records only.
                  </p>
                </div>
              )}
            </div>

            {/* Invoice details */}
            <section>
              <SectionTitle>Invoice details</SectionTitle>
              <div className="rounded-lg border p-3">
                <InfoRow label="Invoice number"><span className="font-mono">{inv.invoiceNumber}</span></InfoRow>
                <InfoRow label="Customer">{inv.customerName}</InfoRow>
                <InfoRow label="Email">{inv.customerEmail ?? "—"}</InfoRow>
                {inv.customerPhone && <InfoRow label="Phone">{inv.customerPhone}</InfoRow>}
                <InfoRow label="Issued">{inv.issuedDate ? formatDate(inv.issuedDate) : "—"}</InfoRow>
                <InfoRow label="Due date">{formatDate(inv.dueDate)}</InfoRow>
                {inv.daysOverdue > 0 && (
                  <InfoRow label="Days overdue">
                    <span className="text-status-failed">{inv.daysOverdue} days</span>
                  </InfoRow>
                )}
              </div>

              {/* Line items */}
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left">
                      <th className="py-1.5 pr-4 text-xs font-medium uppercase tracking-wide text-muted-foreground">Description</th>
                      <th className="py-1.5 text-right text-xs font-medium uppercase tracking-wide text-muted-foreground">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {(inv.lineItems ?? []).map((li, i) => (
                      <tr key={i}>
                        <td className="py-2 pr-4 text-muted-foreground">{li.description}</td>
                        <td className="py-2 text-right tabular-nums">{formatINR(li.amountPaise)}</td>
                      </tr>
                    ))}
                    <tr className="font-semibold">
                      <td className="pt-2 pr-4">Total</td>
                      <td className="pt-2 text-right tabular-nums">{formatINR(inv.totalAmountPaise)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>

            {/* Payment records */}
            <section>
              <SectionTitle>Payment records</SectionTitle>
              {(inv.paymentRecords ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No verified payment records. Invoice status will only change to Paid after a confirmed record is received from the backend.
                </p>
              ) : (
                <ul className="space-y-2">
                  {(inv.paymentRecords ?? []).map((p) => (
                    <li key={p.id} className="rounded-lg border border-status-recovered/30 bg-status-recovered/5 p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-medium text-status-recovered">{formatINR(p.amountPaise)} · {p.method}</p>
                          <p className="text-xs text-muted-foreground">
                            Received {formatDate(p.date)} · Ref: {p.reference}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Verified at {formatDateTime(p.verifiedAt)} by {p.recordedBy}
                          </p>
                        </div>
                        <Badge className="border-status-recovered/30 bg-status-recovered/10 text-status-recovered text-xs">Verified</Badge>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Reminder history */}
            {(inv.reminders ?? []).length > 0 && (
              <section>
                <SectionTitle>Reminder history</SectionTitle>
                <ul className="space-y-2">
                  {(inv.reminders ?? []).map((r) => {
                    const ChanIcon = CHANNEL_ICONS[r.channel];
                    return (
                      <li key={r.id} className="flex items-start gap-3 rounded-lg border p-3">
                        <ChanIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                        <div className="flex-1 min-w-0">
                          <p className="truncate text-sm font-medium">{r.subject}</p>
                          <p className="text-xs text-muted-foreground">
                            {r.channel.toUpperCase()} · {formatDateTime(r.sentAt)} · {r.sentBy}
                          </p>
                        </div>
                        <span className={cn("text-xs font-medium capitalize", COMM_STATUS_CLS[r.status])}>
                          {r.status}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            {/* Promises to pay */}
            {(inv.promisesToPay ?? []).length > 0 && (
              <section>
                <SectionTitle>Promised payment dates</SectionTitle>
                <ul className="space-y-2">
                  {(inv.promisesToPay ?? []).map((p) => (
                    <li key={p.id} className="rounded-lg border p-3">
                      <InfoRow label="Promised date">{formatDate(p.promisedDate)}</InfoRow>
                      <InfoRow label="Amount">{formatINR(p.amountPaise)}</InfoRow>
                      <InfoRow label="Status">
                        <span className={cn("capitalize", PROMISE_STATUS_CLS[p.status])}>{p.status}</span>
                      </InfoRow>
                      {p.notes && <InfoRow label="Notes">{p.notes}</InfoRow>}
                      <InfoRow label="Recorded by">{p.recordedBy} · {formatDate(p.recordedAt)}</InfoRow>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {/* Notes */}
            {(inv.notes ?? []).length > 0 && (
              <section>
                <SectionTitle>Notes</SectionTitle>
                <ul className="space-y-2">
                  {(inv.notes ?? []).map((n) => (
                    <li key={n.id} className="rounded-lg border bg-muted/30 p-3">
                      <p className="text-sm">{n.text}</p>
                      <p className="mt-1 text-xs text-muted-foreground">{n.author} · {formatDateTime(n.createdAt)}</p>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {/* Reminder composer */}
            {activePanel === "reminder" && (
              <section>
                <ReminderComposer
                  invoice={inv}
                  loading={actionLoading}
                  onCancel={() => setActivePanel(null)}
                  onSend={(channel, subject, body) =>
                    wrap(() => DEMO_MODE
                      ? sendInvoiceReminder(inv.id, { channel, subject, body }, true)
                      : sendReminderApi(inv.id, { channel, subject, body }, false))
                  }
                />
              </section>
            )}

            {/* Promise form */}
            {activePanel === "promise" && (
              <section>
                <PromiseForm
                  invoice={inv}
                  loading={actionLoading}
                  onCancel={() => setActivePanel(null)}
                  onRecord={(date, amountPaise, notes) =>
                    wrap(() => DEMO_MODE
                      ? recordPromiseToPay(inv.id, { promisedDate: date, amountPaise, notes }, true)
                      : recordPromiseApi(inv.id, { promisedDate: date, amountPaise, notes }, false))
                  }
                />
              </section>
            )}

            {/* Audit log */}
            <section>
              <SectionTitle toggle={() => setAuditExpanded((v) => !v)} expanded={auditExpanded}>
                Audit log ({(inv.auditLog ?? []).length})
              </SectionTitle>
              {auditExpanded && (
                (inv.auditLog ?? []).length === 0 ? (
                  <p className="text-sm text-muted-foreground">No audit entries for this invoice yet.</p>
                ) : (
                  <ol className="space-y-3">
                    {(inv.auditLog ?? []).map((e, i) => (
                      <li key={e.id} className="flex gap-3">
                        <div className="flex flex-col items-center">
                          <span className="mt-1 size-2 shrink-0 rounded-full bg-foreground/30" />
                          {i < (inv.auditLog ?? []).length - 1 && <span className="w-px flex-1 bg-border" />}
                        </div>
                        <div className="-mt-0.5 pb-1">
                          <p className="text-sm font-medium">{e.label}</p>
                          {e.detail && <p className="text-xs text-muted-foreground">{e.detail}</p>}
                          <p className="text-xs text-muted-foreground">{formatDateTime(e.timestamp)} · {e.actor}</p>
                        </div>
                      </li>
                    ))}
                  </ol>
                )
              )}
            </section>
          </div>

          {/* Action bar */}
          <div className="shrink-0 border-t bg-background p-4">
            {DEMO_MODE ? (
              <p className="mb-3 flex items-center gap-1.5 text-xs text-blue-600">
                <Info className="size-3.5 shrink-0" />
                Dry-run mode — no real messages or records are created.
              </p>
            ) : (
              <p className="mb-3 text-xs text-muted-foreground">
                All actions are recorded server-side. The invoice status changes only after a verified payment record is received.
              </p>
            )}

            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm"
                disabled={!inv.canSendReminder || actionLoading}
                title={!inv.canSendReminder ? "Reminders not available for this status" : undefined}
                onClick={() => setActivePanel(activePanel === "reminder" ? null : "reminder")}>
                <Mail className="size-4" /> Send reminder
              </Button>

              <Button variant="outline" size="sm"
                disabled={!inv.canRecordPromise || actionLoading}
                title={!inv.canRecordPromise ? "Promise to pay not available for this status" : undefined}
                onClick={() => setActivePanel(activePanel === "promise" ? null : "promise")}>
                <Clock className="size-4" /> Record promise to pay
              </Button>

              <Button variant="outline" size="sm"
                disabled={!inv.canMarkResolved || actionLoading}
                title={!inv.canMarkResolved ? "Cannot resolve in this state" : undefined}
                onClick={() => setActivePanel("confirm_resolve")}>
                <CheckCircle2 className="size-4" /> Mark as resolved
              </Button>

              <Button variant="ghost" size="sm" disabled title="Audit trail export requires backend connection">
                <FileText className="size-4" /> Export audit trail
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Resolve confirm */}
      <ConfirmationDialog
        open={activePanel === "confirm_resolve"}
        onOpenChange={(o) => { if (!o) setActivePanel(null); }}
        title="Mark invoice as resolved?"
        description="This will record a resolution event in the audit log. The invoice status changes to Paid only after a verified payment record is confirmed by the backend."
        confirmLabel="Mark as resolved"
        loading={actionLoading}
        onConfirm={() => wrap(() => DEMO_MODE
          ? markInvoiceResolved(inv.id, true)
          : markResolvedApi(inv.id, false))}
      />
    </>
  );
}
