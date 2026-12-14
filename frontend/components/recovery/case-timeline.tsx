"use client";

import * as React from "react";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Info,
  ShieldCheck,
  X,
  XCircle,
  Zap,
} from "lucide-react";
import { EASE_OUT_EXPO } from "@/components/motion/primitives";
import { formatDateTime, formatINR } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ActionOutcome, ActionResult, TimelineEvent } from "@/types/recovery";

export function ActorKindChip({ kind }: { kind: TimelineEvent["actorKind"] }) {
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

export function CaseTimeline({ events }: { events: TimelineEvent[] }) {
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

export function CaseActionBanner({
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
