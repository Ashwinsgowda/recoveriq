"use client";

import { motion } from "framer-motion";
import {
  Activity,
  ArrowLeftRight,
  BadgeCheck,
  CircleAlert,
  Percent,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";
import { MetricCard } from "@/components/ui/metric-card";
import { AnimatedNumber, EASE_OUT_EXPO } from "@/components/motion/primitives";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Button } from "@/components/ui/button";
import { formatINRCompact, formatNumber, formatPercent } from "@/lib/format";
import { computeRecoveredMomTrend } from "@/services/recovery-metrics";
import type { DashboardData } from "@/types/dashboard";

interface KpiCardsProps {
  data: DashboardData | null;
  loading: boolean;
  error: Error | null;
  onRetry: () => void;
}

function KpiSkeleton() {
  return (
    <div className="rounded-xl border bg-card p-6">
      <div className="flex items-center justify-between">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="size-9 rounded-lg" />
      </div>
      <div className="mt-5 space-y-2">
        <Skeleton className="h-8 w-32" />
        <Skeleton className="h-3 w-24" />
      </div>
    </div>
  );
}

export function KpiCards({ data, loading, error, onRetry }: KpiCardsProps) {
  if (loading) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <KpiSkeleton key={i} />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border bg-card p-6">
        <ErrorState
          title="Failed to load metrics"
          description={error.message}
          action={
            <Button size="sm" variant="outline" onClick={onRetry}>
              <RefreshCw /> Retry
            </Button>
          }
        />
      </div>
    );
  }

  if (!data) return null;

  const k = data.kpis;

  if (k.totalTransactionsCount === 0) {
    return (
      <div className="rounded-xl border bg-card p-6">
        <EmptyState
          title="No transactions in range"
          description="Try a wider date range."
        />
      </div>
    );
  }

  const recoveredTrend = computeRecoveredMomTrend(data.trend);

  const cards = [
    {
      key: "total",
      node: (
        <MetricCard
          title="Total transaction value"
          value={<AnimatedNumber value={k.totalTransactionValuePaise} formatter={formatINRCompact} />}
          icon={ArrowLeftRight}
          description={`${formatNumber(k.totalTransactionsCount)} transactions`}
        />
      ),
    },
    {
      key: "risk",
      node: (
        <MetricCard
          title="Revenue at risk"
          value={
            <span className="text-status-pending">
              <AnimatedNumber value={k.revenueAtRiskPaise} formatter={formatINRCompact} />
            </span>
          }
          icon={ShieldAlert}
          description="Awaiting recovery"
        />
      ),
    },
    {
      key: "recovered",
      node: (
        <MetricCard
          title="Verified recovered revenue"
          value={
            <span className="text-status-recovered">
              <AnimatedNumber value={k.verifiedRecoveredRevenuePaise} formatter={formatINRCompact} />
            </span>
          }
          icon={BadgeCheck}
          trend={recoveredTrend ?? undefined}
          description="Captured payments only"
        />
      ),
    },
    {
      key: "rate",
      node: (
        <MetricCard
          title="Recovery rate"
          value={<AnimatedNumber value={k.recoveryRate} formatter={formatPercent} />}
          icon={Percent}
          description="of at-risk revenue"
        />
      ),
    },
    {
      key: "active",
      node: (
        <MetricCard
          title="Active recovery cases"
          value={
            <span className="text-status-pending">
              <AnimatedNumber value={k.activeRecoveryCases} formatter={(n) => formatNumber(Math.round(n))} />
            </span>
          }
          icon={Activity}
          description="In progress"
        />
      ),
    },
    {
      key: "failed",
      node: (
        <MetricCard
          title="Failed payments"
          value={
            <span className="text-status-failed">
              <AnimatedNumber value={k.failedPaymentsCount} formatter={(n) => formatNumber(Math.round(n))} />
            </span>
          }
          icon={CircleAlert}
          description="in period"
        />
      ),
    },
  ];

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {cards.map((c, idx) => (
        <motion.div
          key={c.key}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, delay: idx * 0.045, ease: EASE_OUT_EXPO }}
        >
          {c.node}
        </motion.div>
      ))}
    </div>
  );
}
