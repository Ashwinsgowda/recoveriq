"use client";

import { cn } from "@/lib/utils";
import type { AuditResult } from "@/types/audit";

const CONFIGS: Record<AuditResult, { label: string; className: string }> = {
  success: { label: "Success", className: "bg-emerald-100 text-emerald-800 border-emerald-200" },
  failure: { label: "Failure", className: "bg-red-100 text-red-800 border-red-200" },
  pending: { label: "Pending", className: "bg-amber-100 text-amber-800 border-amber-200" },
  skipped: { label: "Skipped", className: "bg-slate-100 text-slate-600 border-slate-200" },
  error:   { label: "Error",   className: "bg-rose-100 text-rose-800 border-rose-200" },
};

export function AuditResultBadge({ result }: { result: AuditResult }) {
  const cfg = CONFIGS[result];
  return (
    <span className={cn("inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border", cfg.className)}>
      {cfg.label}
    </span>
  );
}
