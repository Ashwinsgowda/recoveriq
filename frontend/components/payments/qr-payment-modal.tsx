"use client";

import * as React from "react";
import {
  CheckCircle2,
  Clock,
  Copy,
  Download,
  QrCode,
  RefreshCw,
  XCircle,
  AlertTriangle,
  ExternalLink,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  fetchPaymentQrStatus,
  generatePaymentQr,
  type QrPaymentData,
  type QrPaymentStatus,
} from "@/lib/api-services/payments-api";
import { formatDateTime, formatINR } from "@/lib/format";
import { cn } from "@/lib/utils";

interface QrPaymentModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  transactionId: string;
  customerName: string;
  outstandingAmountPaise: number;
  recoveryCaseId?: string | null;
  onPaymentSuccess?: (qrData: QrPaymentData) => void;
}

const STATUS_BADGES: Record<
  QrPaymentStatus,
  { label: string; className: string }
> = {
  QR_GENERATED: {
    label: "QR Generated",
    className: "border-blue-500/30 bg-blue-500/10 text-blue-600",
  },
  PENDING: {
    label: "Awaiting Payment",
    className: "border-status-pending/30 bg-status-pending/10 text-status-pending",
  },
  PAID: {
    label: "Paid & Verified",
    className: "border-status-recovered/30 bg-status-recovered/10 text-status-recovered",
  },
  FAILED: {
    label: "Payment Failed",
    className: "border-status-failed/30 bg-status-failed/10 text-status-failed",
  },
  EXPIRED: {
    label: "QR Expired",
    className: "border-muted bg-muted text-muted-foreground",
  },
};

const POLL_INTERVAL_MS = 3000;

function resolveQrImageSrc(qr: QrPaymentData): string | null {
  if (qr.image_content) {
    if (qr.image_content.startsWith("data:")) return qr.image_content;
    if (qr.image_content.trim().startsWith("<svg")) {
      return `data:image/svg+xml;utf8,${encodeURIComponent(qr.image_content)}`;
    }
    return `data:image/png;base64,${qr.image_content}`;
  }
  return qr.qr_image_url;
}

export function QrPaymentModal({
  open,
  onOpenChange,
  transactionId,
  customerName,
  outstandingAmountPaise,
  recoveryCaseId,
  onPaymentSuccess,
}: QrPaymentModalProps) {
  const [amountInrInput, setAmountInrInput] = React.useState<string>(() =>
    (outstandingAmountPaise / 100).toFixed(2).replace(/\.00$/, "")
  );
  const [qrData, setQrData] = React.useState<QrPaymentData | null>(null);
  const [generating, setGenerating] = React.useState(false);
  const [refreshing, setRefreshing] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState(false);
  const notifiedPaidRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (open) {
      setAmountInrInput(
        (outstandingAmountPaise / 100).toFixed(2).replace(/\.00$/, "")
      );
      setQrData(null);
      setErrorMsg(null);
      setCopied(false);
      notifiedPaidRef.current = null;
    }
  }, [open, transactionId, outstandingAmountPaise]);

  const handlePaymentConfirmed = React.useCallback(
    (data: QrPaymentData) => {
      if (
        data.status === "PAID" &&
        notifiedPaidRef.current !== data.qr_code_id
      ) {
        notifiedPaidRef.current = data.qr_code_id;
        if (typeof window !== "undefined") {
          window.dispatchEvent(
            new CustomEvent("recoveriq:payment-captured", { detail: data })
          );
        }
        onPaymentSuccess?.(data);
      }
    },
    [onPaymentSuccess]
  );

  const handleGenerate = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setErrorMsg(null);

    const parsedInr = Number(amountInrInput);
    if (!Number.isFinite(parsedInr) || parsedInr <= 0) {
      setErrorMsg("Enter a valid positive amount in INR.");
      return;
    }
    const amountPaise = Math.round(parsedInr * 100);
    if (amountPaise <= 0 || amountPaise > outstandingAmountPaise) {
      setErrorMsg(
        `Amount must be between ₹0.01 and ${formatINR(outstandingAmountPaise)}.`
      );
      return;
    }

    setGenerating(true);
    try {
      const data = await generatePaymentQr({
        transaction_id: transactionId,
        amount: amountPaise,
        recovery_case_id: recoveryCaseId ?? undefined,
      });
      setQrData(data);
      handlePaymentConfirmed(data);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to generate Razorpay QR code."
      );
    } finally {
      setGenerating(false);
    }
  };

  const refreshStatus = React.useCallback(
    async (silent = false) => {
      if (!qrData) return;
      if (!silent) setRefreshing(true);
      try {
        const latest = await fetchPaymentQrStatus(qrData.qr_code_id);
        setQrData(latest);
        handlePaymentConfirmed(latest);
      } catch (err) {
        if (!silent) {
          setErrorMsg(
            err instanceof Error ? err.message : "Failed to refresh QR status."
          );
        }
      } finally {
        if (!silent) setRefreshing(false);
      }
    },
    [qrData, handlePaymentConfirmed]
  );

  // Automatic polling while QR is active / pending.
  React.useEffect(() => {
    if (!open || !qrData) return;
    if (qrData.status !== "QR_GENERATED" && qrData.status !== "PENDING") return;

    const timer = setInterval(() => {
      void refreshStatus(true);
    }, POLL_INTERVAL_MS);

    return () => clearInterval(timer);
  }, [open, qrData, refreshStatus]);

  const paymentLink = qrData?.short_url ?? qrData?.qr_image_url ?? "";
  const qrSrc = qrData ? resolveQrImageSrc(qrData) : null;

  const handleCopyLink = async () => {
    if (!paymentLink) return;
    try {
      await navigator.clipboard.writeText(paymentLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setErrorMsg("Unable to copy link to clipboard.");
    }
  };

  const handleDownloadQr = async () => {
    if (!qrSrc || !qrData) return;
    const filename = `recoveriq-${qrData.razorpay_qr_id}.png`;
    if (qrSrc.startsWith("data:")) {
      const a = document.createElement("a");
      a.href = qrSrc;
      a.download = qrSrc.startsWith("data:image/svg")
        ? `recoveriq-${qrData.razorpay_qr_id}.svg`
        : filename;
      a.click();
      return;
    }
    try {
      const res = await fetch(qrSrc);
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(blobUrl);
    } catch {
      window.open(qrSrc, "_blank", "noopener,noreferrer");
    }
  };

  const badge = qrData ? STATUS_BADGES[qrData.status] : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <QrCode className="size-5 text-primary" />
            Razorpay UPI QR Payment
          </DialogTitle>
          <DialogDescription>
            Generate a single-use UPI QR code scannable via Google Pay, PhonePe, Paytm, or any UPI app.
          </DialogDescription>
        </DialogHeader>

        {/* Transaction summary */}
        <div className="rounded-lg border bg-muted/30 p-3 text-sm space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-muted-foreground">Transaction ID</span>
            <span className="font-mono text-xs font-medium">{transactionId}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-muted-foreground">Customer</span>
            <span className="font-medium">{customerName}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-muted-foreground">Outstanding amount</span>
            <span className="font-semibold tabular-nums">
              {formatINR(outstandingAmountPaise)}
            </span>
          </div>
          {qrData && badge && (
            <div className="flex items-center justify-between gap-2 pt-1 border-t">
              <span className="text-muted-foreground">Payment status</span>
              <Badge className={badge.className}>{badge.label}</Badge>
            </div>
          )}
        </div>

        {errorMsg && (
          <div className="flex items-start gap-2 rounded-lg border border-status-failed/30 bg-status-failed/10 p-3 text-xs text-status-failed">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <p>{errorMsg}</p>
          </div>
        )}

        {/* Step 1: Confirm amount & generate */}
        {!qrData && (
          <form onSubmit={handleGenerate} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="qr-amount-inr"
                className="text-xs font-medium text-muted-foreground"
              >
                Confirm collection amount (INR)
              </label>
              <Input
                id="qr-amount-inr"
                type="number"
                step="0.01"
                min="0.01"
                max={(outstandingAmountPaise / 100).toFixed(2)}
                value={amountInrInput}
                onChange={(e) => setAmountInrInput(e.target.value)}
                disabled={generating}
              />
              <p className="text-xs text-muted-foreground">
                Fixed single-use UPI QR capped at {formatINR(outstandingAmountPaise)}.
              </p>
            </div>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={generating}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={generating}>
                <QrCode className="size-4" />
                {generating ? "Generating QR…" : "Generate Payment QR"}
              </Button>
            </div>
          </form>
        )}

        {/* Step 2: Active / Completed / Failed / Expired QR view */}
        {qrData && (
          <div className="space-y-4">
            {/* Paid confirmation */}
            {qrData.status === "PAID" && (
              <div className="flex items-start gap-3 rounded-lg border border-status-recovered/30 bg-status-recovered/10 p-3 text-sm text-status-recovered">
                <CheckCircle2 className="mt-0.5 size-5 shrink-0" />
                <div className="space-y-0.5">
                  <p className="font-semibold">
                    Payment verified — {formatINR(qrData.amount)} captured
                  </p>
                  <p className="text-xs opacity-90">
                    Payment ID:{" "}
                    <span className="font-mono">{qrData.razorpay_payment_id ?? "—"}</span>
                    {qrData.paid_at ? ` · ${formatDateTime(qrData.paid_at)}` : ""}
                  </p>
                </div>
              </div>
            )}

            {/* Failed state */}
            {qrData.status === "FAILED" && (
              <div className="flex items-start gap-3 rounded-lg border border-status-failed/30 bg-status-failed/10 p-3 text-sm text-status-failed">
                <XCircle className="mt-0.5 size-5 shrink-0" />
                <div className="space-y-1">
                  <p className="font-semibold">Payment failed</p>
                  <p className="text-xs opacity-90">
                    {qrData.failure_reason ?? "Customer payment attempt failed. Transaction remains unpaid."}
                  </p>
                </div>
              </div>
            )}

            {/* Expired state */}
            {qrData.status === "EXPIRED" && (
              <div className="flex items-start gap-3 rounded-lg border bg-muted p-3 text-sm text-muted-foreground">
                <Clock className="mt-0.5 size-5 shrink-0" />
                <div className="space-y-1">
                  <p className="font-semibold text-foreground">QR code expired</p>
                  <p className="text-xs">
                    This single-use QR expired without receiving payment. Generate a new QR code to retry collection.
                  </p>
                </div>
              </div>
            )}

            {/* QR visual when generated or pending */}
            {(qrData.status === "QR_GENERATED" || qrData.status === "PENDING") &&
              qrSrc && (
                <div className="flex flex-col items-center justify-center rounded-xl border bg-white p-4">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={qrSrc}
                    alt={`Razorpay UPI QR ${qrData.razorpay_qr_id}`}
                    className="h-56 w-56 object-contain"
                  />
                  <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-600">
                    <span className="size-2 animate-pulse rounded-full bg-amber-500" />
                    Listening for payment confirmation (auto-refreshing every 3s)…
                  </p>
                </div>
              )}

            {/* Reference & expiry details */}
            <div className="rounded-lg border p-3 text-xs space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Razorpay QR Reference</span>
                <span className="font-mono font-medium">{qrData.razorpay_qr_id}</span>
              </div>
              {qrData.razorpay_payment_id && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Razorpay Payment ID</span>
                  <span className="font-mono font-medium">
                    {qrData.razorpay_payment_id}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Amount</span>
                <span className="font-medium tabular-nums">
                  {formatINR(qrData.amount)} ({qrData.currency})
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Expires at</span>
                <span className="font-medium">
                  {qrData.expires_at ? formatDateTime(qrData.expires_at) : "—"}
                </span>
              </div>
            </div>

            {/* Action buttons */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                {paymentLink && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleCopyLink}
                  >
                    <Copy className="size-3.5" />
                    {copied ? "Copied!" : "Copy payment link"}
                  </Button>
                )}
                {qrSrc && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleDownloadQr}
                  >
                    <Download className="size-3.5" />
                    Download QR code
                  </Button>
                )}
                {paymentLink && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    asChild
                  >
                    <a
                      href={paymentLink}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <ExternalLink className="size-3.5" />
                      Open
                    </a>
                  </Button>
                )}
              </div>

              <div className="flex gap-2">
                {(qrData.status === "FAILED" || qrData.status === "EXPIRED") && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      setQrData(null);
                      setErrorMsg(null);
                    }}
                  >
                    <QrCode className="size-3.5" />
                    New QR
                  </Button>
                )}
                <Button
                  type="button"
                  variant={qrData.status === "PAID" ? "default" : "outline"}
                  size="sm"
                  disabled={refreshing}
                  onClick={() => void refreshStatus(false)}
                >
                  <RefreshCw
                    className={cn("size-3.5", refreshing && "animate-spin")}
                  />
                  Refresh status
                </Button>
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
