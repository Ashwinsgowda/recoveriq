"use client";

import * as React from "react";
import { motion } from "framer-motion";
import { ChevronDown, ChevronRight, User, Bot, Settings2, Webhook } from "lucide-react";
import { EASE_OUT_EXPO } from "@/components/motion/primitives";
import { AuditEventBadge } from "./audit-event-badge";
import { AuditResultBadge } from "./audit-result-badge";
import { formatRelative, formatDateTime } from "@/lib/format";
import type { AuditActorKind, AuditRecord } from "@/types/audit";
import { cn } from "@/lib/utils";

const ACTOR_ICONS: Record<AuditActorKind, React.ElementType> = {
  user:    User,
  agent:   Bot,
  system:  Settings2,
  webhook: Webhook,
};

interface Props {
  record: AuditRecord;
}

export function AuditRecordRow({ record }: Props) {
  const [expanded, setExpanded] = React.useState(false);
  const ActorIcon = ACTOR_ICONS[record.actor.kind];

  return (
    <>
      <motion.tr
        initial={{ opacity: 0, y: 3 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
        className={cn(
          "border-b border-[var(--color-border)] hover:bg-[var(--color-muted)]/30 cursor-pointer transition-colors",
          expanded && "bg-[var(--color-muted)]/20",
        )}
        onClick={() => setExpanded((v) => !v)}
      >
        <td className="px-3 py-2.5 w-5">
          {expanded
            ? <ChevronDown className="h-4 w-4 text-[var(--color-muted-foreground)]" />
            : <ChevronRight className="h-4 w-4 text-[var(--color-muted-foreground)]" />}
        </td>
        <td className="px-3 py-2.5 text-xs text-[var(--color-muted-foreground)] whitespace-nowrap">
          <span title={formatDateTime(record.timestamp)}>{formatRelative(record.timestamp)}</span>
        </td>
        <td className="px-3 py-2.5">
          <div className="flex items-center gap-1.5">
            <ActorIcon className="h-3.5 w-3.5 text-[var(--color-muted-foreground)] shrink-0" />
            <span className="text-xs font-medium">{record.actor.displayName}</span>
          </div>
        </td>
        <td className="px-3 py-2.5">
          <AuditEventBadge type={record.eventType} />
        </td>
        <td className="px-3 py-2.5 text-xs text-[var(--color-muted-foreground)] font-mono">
          {record.caseId ?? record.transactionId ?? "—"}
        </td>
        <td className="px-3 py-2.5">
          <AuditResultBadge result={record.result} />
        </td>
        <td className="px-3 py-2.5 text-xs text-[var(--color-muted-foreground)] max-w-xs truncate hidden lg:table-cell">
          {record.summary}
        </td>
      </motion.tr>

      {expanded && (
        <tr className="border-b border-[var(--color-border)] bg-[var(--color-muted)]/10">
          <td />
          <td colSpan={6} className="px-4 pb-4 pt-2">
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
              className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs"
            >

              <div className="space-y-1.5">
                <p className="font-semibold text-[var(--color-foreground)]">Event details</p>
                <Row label="Audit ID"       value={record.id} mono />
                <Row label="Timestamp"      value={formatDateTime(record.timestamp)} />
                <Row label="Actor"          value={`${record.actor.displayName} (${record.actor.kind})`} />
                <Row label="Actor ID"       value={record.actor.id} mono />
                {record.caseId        && <Row label="Case ID"        value={record.caseId}        mono />}
                {record.transactionId && <Row label="Transaction ID" value={record.transactionId} mono />}
                {record.actionId      && <Row label="Action ID"      value={record.actionId}      mono />}
                {record.durationMs !== undefined && (
                  <Row label="Duration" value={`${record.durationMs} ms`} />
                )}
                <Row
                  label="Data source"
                  value={record.dataSource === "demo" ? "⚠ Demo data" : record.dataSource === "razorpay_test" ? "Razorpay Test Mode" : "Razorpay Live"}
                />
              </div>

              <div className="space-y-1.5">
                <p className="font-semibold text-[var(--color-foreground)]">Metadata</p>
                {Object.entries(record.metadata).map(([k, v]) => (
                  <Row key={k} label={k} value={String(v ?? "—")} mono={typeof v === "string" && v.length > 10} />
                ))}
                {Object.keys(record.metadata).length === 0 && (
                  <p className="text-[var(--color-muted-foreground)]">No metadata</p>
                )}
              </div>
            </motion.div>

            <div className="mt-3 p-2 rounded bg-[var(--color-muted)]/30 text-xs text-[var(--color-muted-foreground)]">
              {record.summary}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

function Row({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex gap-2">
      <span className="shrink-0 w-32 text-[var(--color-muted-foreground)]">{label}</span>
      <span className={cn("text-[var(--color-foreground)] break-all", mono && "font-mono")}>{value}</span>
    </div>
  );
}
