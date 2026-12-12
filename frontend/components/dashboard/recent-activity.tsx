"use client";

import { motion } from "framer-motion";
import { BadgeCheck, Bot, CheckCircle2, CircleAlert, RefreshCw, type LucideIcon } from "lucide-react";
import { EASE_OUT_EXPO } from "@/components/motion/primitives";
import { DataCard } from "@/components/ui/data-card";
import { SectionState } from "@/components/dashboard/section-state";
import { Skeleton } from "@/components/ui/skeleton";
import { formatINR, formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ActivityType, DashboardData } from "@/types/dashboard";

interface ActivitySectionProps {
  data: DashboardData | null;
  loading: boolean;
  error: Error | null;
  onRetry: () => void;
  className?: string;
}

const config: Record<ActivityType, { icon: LucideIcon; className: string }> = {
  payment_failure: { icon: CircleAlert, className: "bg-status-failed/15 text-status-failed" },
  ai_diagnosis: { icon: Bot, className: "bg-chart-2/15 text-chart-2" },
  approval: { icon: CheckCircle2, className: "bg-status-recovered/15 text-status-recovered" },
  recovery_attempt: { icon: RefreshCw, className: "bg-status-pending/15 text-status-pending" },
  verified_capture: { icon: BadgeCheck, className: "bg-status-recovered/15 text-status-recovered" },
};

export function RecentActivity({
  data,
  loading,
  error,
  onRetry,
  className,
}: ActivitySectionProps) {
  const activity = data?.activity ?? [];
  const empty = !loading && !error && activity.length === 0;

  return (
    <DataCard
      title="Recent activity"
      description="Payment failures, AI diagnoses, approvals, attempts and verified captures."
      className={className}
    >
      <SectionState
        loading={loading}
        error={error}
        empty={empty}
        onRetry={onRetry}
        emptyTitle="No activity in range"
        emptyDescription="Pick a wider date range."
        skeleton={
          <div className="space-y-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        }
      >
        <ul className="divide-y">
          {activity.map((e, idx) => {
            const c = config[e.type];
            const Icon = c.icon;
            return (
              <motion.li
                key={e.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, delay: Math.min(idx * 0.03, 0.24), ease: EASE_OUT_EXPO }}
                className="flex gap-3 rounded-md px-1 py-3 transition-colors hover:bg-muted/30"
              >
                <span
                  className={cn(
                    "flex size-8 shrink-0 items-center justify-center rounded-full",
                    c.className
                  )}
                >
                  <Icon className="size-4" />
                </span>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-sm font-medium">{e.title}</p>
                    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                      {formatRelative(e.timestamp)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-xs text-muted-foreground">
                      {e.merchant}
                      {e.description ? ` · ${e.description}` : ""}
                    </p>
                    {e.amountPaise != null ? (
                      <span className="shrink-0 text-xs font-medium tabular-nums">
                        {formatINR(e.amountPaise)}
                      </span>
                    ) : null}
                  </div>
                </div>
              </motion.li>
            );
          })}
        </ul>
      </SectionState>
    </DataCard>
  );
}
