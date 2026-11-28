"use client";

import { cn } from "@/lib/utils";
import type { AuditEventType } from "@/types/audit";

const CONFIGS: Record<AuditEventType, { label: string; className: string }> = {
  payment_state_change: { label: "Payment State",      className: "bg-blue-100 text-blue-800 border-blue-200" },
  ai_analysis:          { label: "AI Analysis",        className: "bg-purple-100 text-purple-800 border-purple-200" },
  policy_decision:      { label: "Policy Decision",    className: "bg-amber-100 text-amber-800 border-amber-200" },
  approval:             { label: "Approval",           className: "bg-emerald-100 text-emerald-800 border-emerald-200" },
  recovery_execution:   { label: "Recovery Execution", className: "bg-cyan-100 text-cyan-800 border-cyan-200" },
  webhook_processing:   { label: "Webhook",            className: "bg-slate-100 text-slate-700 border-slate-200" },
  reconciliation:       { label: "Reconciliation",     className: "bg-indigo-100 text-indigo-800 border-indigo-200" },
  setting_change:       { label: "Setting Change",     className: "bg-orange-100 text-orange-800 border-orange-200" },
  user_action:          { label: "User Action",        className: "bg-gray-100 text-gray-700 border-gray-200" },
};

export function AuditEventBadge({ type }: { type: AuditEventType }) {
  const cfg = CONFIGS[type];
  return (
    <span className={cn("inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border", cfg.className)}>
      {cfg.label}
    </span>
  );
}
