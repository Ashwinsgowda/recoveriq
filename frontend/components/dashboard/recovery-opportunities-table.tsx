"use client";

import * as React from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, XCircle } from "lucide-react";
import { EASE_OUT_EXPO } from "@/components/motion/primitives";
import { DataCard } from "@/components/ui/data-card";
import { SectionState } from "@/components/dashboard/section-state";
import { Skeleton } from "@/components/ui/skeleton";
import { PrimaryButton } from "@/components/ui/primary-button";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { submitRecoveryAction } from "@/lib/api-services/recovery-api";
import { DEMO_MODE } from "@/lib/api-client";
import { formatINR, formatINRCompact } from "@/lib/format";
import type { DashboardData, RecoveryOpportunity } from "@/types/dashboard";

interface TableSectionProps {
  data: DashboardData | null;
  loading: boolean;
  error: Error | null;
  onRetry: () => void;
  className?: string;
}

export function RecoveryOpportunitiesTable({
  data,
  loading,
  error,
  onRetry,
  className,
}: TableSectionProps) {
  const opportunities = data?.opportunities ?? [];
  const empty = !loading && !error && opportunities.length === 0;
  const [selected, setSelected] = React.useState<RecoveryOpportunity | null>(null);
  const [running, setRunning] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{ ok: boolean; msg: string } | null>(null);

  const handleConfirmRun = async () => {
    if (!selected) return;
    setRunning(true);
    setFeedback(null);
    try {
      if (DEMO_MODE) {
        setFeedback({ ok: true, msg: `Simulated recovery for ${selected.merchant}.` });
      } else {
        if (selected.status === "open") {
          await submitRecoveryAction(selected.id, "approve", false);
        }
        const res = await submitRecoveryAction(selected.id, "execute", false);
        setFeedback({ ok: res.outcome === "success", msg: res.message });
        onRetry();
      }
    } catch (err) {
      setFeedback({
        ok: false,
        msg: err instanceof Error ? err.message : "Failed to run recovery.",
      });
    } finally {
      setRunning(false);
      setSelected(null);
    }
  };

  return (
    <DataCard
      title="Recovery opportunities"
      description="Prioritized by expected recovery value."
      className={className}
    >
      <AnimatePresence>
        {feedback && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
            className={`mb-3 flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
              feedback.ok
                ? "border-status-recovered/30 bg-status-recovered/10 text-status-recovered"
                : "border-status-failed/30 bg-status-failed/10 text-status-failed"
            }`}
          >
            {feedback.ok ? <CheckCircle2 className="size-4 shrink-0" /> : <XCircle className="size-4 shrink-0" />}
            <span>{feedback.msg}</span>
          </motion.div>
        )}
      </AnimatePresence>

      <SectionState
        loading={loading}
        error={error}
        empty={empty}
        onRetry={onRetry}
        emptyTitle="No open opportunities"
        emptyDescription="All recoveries are handled in this range."
        skeleton={
          <div className="space-y-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="py-2 pr-4 font-medium">Customer</th>
                <th className="py-2 pr-4 font-medium">Amount</th>
                <th className="py-2 pr-4 font-medium">Reason</th>
                <th className="py-2 pr-4 font-medium">AI score</th>
                <th className="py-2 pr-4 font-medium">Expected</th>
                <th className="py-2 pr-4 font-medium">Suggested action</th>
                <th className="py-2 pr-4" />
              </tr>
            </thead>
            <tbody className="divide-y">
              {opportunities.map((o) => (
                <tr key={o.id} className="hover:bg-muted/30 transition-colors">
                  <td className="py-3 pr-4 font-medium">{o.merchant}</td>
                  <td className="py-3 pr-4 tabular-nums">{formatINR(o.amountPaise)}</td>
                  <td className="py-3 pr-4 text-muted-foreground">{o.reasonLabel}</td>
                  <td className="py-3 pr-4">
                    <div className="flex items-center gap-2">
                      <span className="tabular-nums">{o.aiScore}%</span>
                      <span className="h-1.5 w-12 overflow-hidden rounded-full bg-muted">
                        <motion.span
                          initial={{ width: 0 }}
                          animate={{ width: `${o.aiScore}%` }}
                          transition={{ duration: 0.55, ease: EASE_OUT_EXPO }}
                          className="block h-full rounded-full bg-status-recovered"
                        />
                      </span>
                    </div>
                  </td>
                  <td className="py-3 pr-4 font-medium tabular-nums">
                    {formatINRCompact(o.expectedRecoveryPaise)}
                  </td>
                  <td className="py-3 pr-4 text-muted-foreground">{o.suggestedAction}</td>
                  <td className="py-3 pr-4 text-right">
                    <PrimaryButton size="sm" onClick={() => setSelected(o)}>
                      Run
                    </PrimaryButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionState>

      <ConfirmationDialog
        open={selected !== null}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
        title="Execute bounded recovery?"
        description={
          selected
            ? `Approve and run recovery for ${selected.merchant} (${formatINR(selected.amountPaise)})? Policy guardrails and audit logging are enforced server-side.`
            : ""
        }
        confirmLabel="Run recovery"
        loading={running}
        onConfirm={handleConfirmRun}
      />
    </DataCard>
  );
}
