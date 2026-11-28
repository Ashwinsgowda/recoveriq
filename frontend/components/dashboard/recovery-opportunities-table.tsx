"use client";

import * as React from "react";
import { DataCard } from "@/components/ui/data-card";
import { SectionState } from "@/components/dashboard/section-state";
import { Skeleton } from "@/components/ui/skeleton";
import { PrimaryButton } from "@/components/ui/primary-button";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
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

  return (
    <DataCard
      title="Recovery opportunities"
      description="Prioritized by expected recovery value."
      className={className}
    >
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
                <th className="py-2 pr-4 font-medium">Merchant</th>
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
                <tr key={o.id}>
                  <td className="py-3 pr-4 font-medium">{o.merchant}</td>
                  <td className="py-3 pr-4 tabular-nums">{formatINR(o.amountPaise)}</td>
                  <td className="py-3 pr-4 text-muted-foreground">{o.reasonLabel}</td>
                  <td className="py-3 pr-4">
                    <div className="flex items-center gap-2">
                      <span className="tabular-nums">{o.aiScore}</span>
                      <span className="h-1.5 w-12 overflow-hidden rounded-full bg-muted">
                        <span
                          className="block h-full rounded-full bg-status-recovered"
                          style={{ width: `${o.aiScore}%` }}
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
        title="Run recovery now?"
        description={
          selected
            ? `Retry ${selected.merchant} for ${formatINR(selected.amountPaise)}? This sends one recovery attempt.`
            : ""
        }
        confirmLabel="Run recovery"
        onConfirm={() => setSelected(null)}
      />
    </DataCard>
  );
}
