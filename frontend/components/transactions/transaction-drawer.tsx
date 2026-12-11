"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { CheckCircle2, QrCode } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TransactionStatusBadge } from "@/components/transactions/transaction-status-badge";
import { QrPaymentModal } from "@/components/payments/qr-payment-modal";
import { failureCategoryLabel } from "@/services/transactions-demo-data";
import { formatDateTime, formatINR } from "@/lib/format";
import { DEMO_MODE } from "@/lib/api-client";
import type { QrPaymentData } from "@/lib/api-services/payments-api";
import type { Transaction } from "@/types/transactions";

interface Props {
  transaction: Transaction | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPaymentSuccess?: (txId: string) => void;
}

type ActionState = "idle" | "loading" | "done" | "error";

function TransactionActions({
  transaction,
  onClose,
  onOpenQr,
}: {
  transaction: Transaction;
  onClose: () => void;
  onOpenQr: () => void;
}) {
  const [recoverState, setRecoverState] = useState<ActionState>("idle");
  const [recoverMsg, setRecoverMsg] = useState("");

  if (DEMO_MODE) {
    return (
      <div className="border-t p-4">
        <p className="mb-2 text-xs text-muted-foreground">
          Switch to live API mode to run real recovery actions or Razorpay QR payments.
        </p>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" className="flex-1" disabled>
            Run recovery
          </Button>
          <Button variant="outline" size="sm" className="flex-1" disabled>
            <QrCode className="size-3.5" /> Generate Payment QR
          </Button>
        </div>
      </div>
    );
  }

  const canRecover =
    transaction.status === "failed" && !recoverMsg;
  const canGenerateQr =
    transaction.status !== "captured" &&
    transaction.status !== "refunded" &&
    transaction.status !== "cancelled";

  async function handleRunRecovery() {
    setRecoverState("loading");
    setRecoverMsg("");
    try {
      const apiBase =
        process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, "") ??
        "http://127.0.0.1:8000";
      const res = await fetch(
        `${apiBase}/api/recovery-cases`,
        { method: "GET", headers: { "Content-Type": "application/json" } }
      );
      // Find the case for this transaction
      const data = await res.json();
      const match = (data.items ?? []).find(
        (c: { transactionId: string }) => c.transactionId === transaction.id
      );
      if (!match) {
        setRecoverMsg("No recovery case found for this transaction.");
        setRecoverState("error");
        return;
      }
      // Trigger analyse action (live mode executes with dryRun=false)
      const actionRes = await fetch(
        `${apiBase}/api/recovery-cases/${match.id}/action?dryRun=false`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "analyse" }),
        }
      );
      if (!actionRes.ok) {
        const err = await actionRes.json().catch(() => ({}));
        setRecoverMsg(
          err?.error?.message ??
            err?.detail?.error?.message ??
            "Recovery action failed."
        );
        setRecoverState("error");
        return;
      }
      setRecoverMsg("Recovery case analysed. Open Recovery Center to review.");
      setRecoverState("done");
    } catch {
      setRecoverMsg("Could not reach the backend. Is it running?");
      setRecoverState("error");
    }
  }

  return (
    <div className="border-t p-4 space-y-2">
      {recoverMsg && (
        <p
          className={`text-xs ${
            recoverState === "error"
              ? "text-destructive"
              : "text-muted-foreground"
          }`}
        >
          {recoverMsg}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          variant="default"
          size="sm"
          className="flex-1"
          disabled={!canGenerateQr}
          title={
            !canGenerateQr
              ? "Transaction is already settled"
              : "Generate Razorpay UPI QR"
          }
          onClick={onOpenQr}
        >
          <QrCode className="size-3.5" />
          Generate Payment QR
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="flex-1"
          disabled={!canRecover || recoverState === "loading"}
          onClick={handleRunRecovery}
        >
          {recoverState === "loading" ? "Analysing…" : "Run recovery"}
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled
          title="Refunds require Razorpay integration"
        >
          Refund
        </Button>
      </div>
      {recoverState === "done" && (
        <Button variant="ghost" size="sm" className="w-full text-xs" onClick={onClose}>
          Close
        </Button>
      )}
    </div>
  );
}

const METHOD_LABELS: Record<string, string> = {
  card: "Card",
  upi: "UPI",
  netbanking: "Net banking",
  wallet: "Wallet",
  emandate: "eMandate",
};

const RETRY_OUTCOME: Record<string, { label: string; className: string }> = {
  success: {
    label: "Success",
    className: "border-transparent bg-status-recovered/15 text-status-recovered",
  },
  failed: {
    label: "Failed",
    className: "border-transparent bg-status-failed/15 text-status-failed",
  },
  pending: {
    label: "Pending",
    className: "border-transparent bg-status-pending/15 text-status-pending",
  },
};

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {title}
      </h3>
      {children}
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-1">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="text-right text-sm font-medium">{children}</span>
    </div>
  );
}

export function TransactionDrawer({ transaction, open, onOpenChange, onPaymentSuccess }: Props) {
  const [qrOpen, setQrOpen] = useState(false);
  const [paidBanner, setPaidBanner] = useState<QrPaymentData | null>(null);

  return (
    <>
    <Dialog open={open} onOpenChange={(o) => { if (!o) setPaidBanner(null); onOpenChange(o); }}>
      <DialogContent className="left-auto right-0 top-0 flex h-dvh w-full max-w-md translate-x-0 translate-y-0 flex-col gap-0 rounded-none border-0 border-l bg-background p-0 sm:max-w-lg">
        <DialogTitle className="sr-only">Transaction details</DialogTitle>
        <DialogDescription className="sr-only">
          Payment information, event timeline and recovery details.
        </DialogDescription>

        {transaction ? (
          <>
            <div className="flex h-16 items-center border-b px-6">
              <div className="min-w-0 pr-8">
                <p className="truncate font-mono text-sm font-medium">
                  {transaction.id}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {transaction.customerName} · {transaction.customerEmail}
                </p>
              </div>
            </div>

            <div className="flex-1 space-y-6 overflow-y-auto p-6">
              {paidBanner && paidBanner.transaction_id === transaction.id && (
                <div className="flex items-start gap-2 rounded-lg border border-status-recovered/30 bg-status-recovered/10 p-3 text-xs text-status-recovered">
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
                  <div>
                    <p className="font-semibold">
                      UPI QR Payment verified ({formatINR(paidBanner.amount)})
                    </p>
                    <p>
                      Payment ID: {paidBanner.razorpay_payment_id ?? "—"} · Timeline & recovery case updated.
                    </p>
                  </div>
                </div>
              )}

              <div className="rounded-lg bg-muted/40 p-4">
                <p className="text-2xl font-semibold tabular-nums">
                  {formatINR(transaction.amountPaise)}
                </p>
                <p className="text-xs text-muted-foreground">
                  {METHOD_LABELS[transaction.paymentMethod]} payment
                </p>
              </div>

              <Section title="Payment information">
                <div className="rounded-lg border p-3">
                  <Row label="Status">
                    <TransactionStatusBadge status={transaction.status} />
                  </Row>
                  <Row label="Amount">{formatINR(transaction.amountPaise)}</Row>
                  <Row label="Payment method">
                    {METHOD_LABELS[transaction.paymentMethod]}
                  </Row>
                  <Row label="Customer">{transaction.customerName}</Row>
                  <Row label="Email">{transaction.customerEmail}</Row>
                  <Row label="Created">{formatDateTime(transaction.createdAt)}</Row>
                </div>
              </Section>

              {transaction.failureReason ? (
                <Section title="Failure & recovery">
                  <div className="rounded-lg border p-3">
                    <Row label="Failure reason">
                      {failureCategoryLabel(transaction.failureReason)}
                    </Row>
                    <Row label="Recovery eligible">
                      {transaction.recoveryEligible ? (
                        <Badge className="border-transparent bg-status-recovered/15 text-status-recovered">
                          Eligible
                        </Badge>
                      ) : (
                        <Badge className="border-transparent bg-status-failed/15 text-status-failed">
                          Not eligible
                        </Badge>
                      )}
                    </Row>
                    {!transaction.recoveryEligible &&
                    transaction.recoveryIneligibleReason ? (
                      <Row label="Why">
                        {transaction.recoveryIneligibleReason}
                      </Row>
                    ) : null}
                    <Row label="Linked case">
                      {transaction.recoveryCaseId ? (
                        <Link
                          href="/recovery-center"
                          className="font-mono text-status-recovered hover:underline"
                        >
                          {transaction.recoveryCaseId}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </Row>
                  </div>
                </Section>
              ) : null}

              <Section title="Event timeline">
                {(transaction.events ?? []).length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No timeline events yet.
                  </p>
                ) : (
                  <ol className="space-y-3">
                    {(transaction.events ?? []).map((e) => (
                      <li key={e.id} className="flex gap-3">
                        <div className="flex flex-col items-center">
                          <span className="mt-1 size-2 rounded-full bg-foreground/30" />
                          <span className="w-px flex-1 bg-border" />
                        </div>
                        <div className="-mt-0.5 pb-1">
                          <p className="text-sm font-medium">{e.label}</p>
                          {e.description ? (
                            <p className="text-xs text-muted-foreground">
                              {e.description}
                            </p>
                          ) : null}
                          <p className="text-xs text-muted-foreground">
                            {formatDateTime(e.timestamp)} · {e.actor}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
              </Section>

              <Section title="Retry history">
                {(transaction.retryHistory ?? []).length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No retry attempts yet.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {(transaction.retryHistory ?? []).map((r) => {
                      const o = RETRY_OUTCOME[r.outcome] ?? RETRY_OUTCOME.pending;
                      return (
                        <li
                          key={r.id}
                          className="flex items-center justify-between gap-2 rounded-lg border p-2.5"
                        >
                          <div>
                            <p className="text-sm font-medium">
                              {r.method === "retry"
                                ? "Charge retry"
                                : "Dunning message"}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {formatDateTime(r.timestamp)} · {r.actor}
                            </p>
                          </div>
                          <Badge className={o.className}>{o.label}</Badge>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Section>
            </div>

            <TransactionActions
              transaction={transaction}
              onClose={() => onOpenChange(false)}
              onOpenQr={() => setQrOpen(true)}
            />
          </>
        ) : null}
      </DialogContent>
    </Dialog>
    {transaction && (
      <QrPaymentModal
        open={qrOpen}
        onOpenChange={setQrOpen}
        transactionId={transaction.id}
        customerName={transaction.customerName}
        outstandingAmountPaise={transaction.amountPaise}
        recoveryCaseId={transaction.recoveryCaseId}
        onPaymentSuccess={(qrData) => {
          setPaidBanner(qrData);
          onPaymentSuccess?.(transaction.id);
        }}
      />
    )}
    </>
  );
}
