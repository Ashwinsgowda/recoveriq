import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { InvoiceStatus } from "@/types/receivables";

const CONFIG: Record<InvoiceStatus, { label: string; className: string }> = {
  draft:    { label: "Draft",    className: "border-transparent bg-muted/60 text-muted-foreground" },
  sent:     { label: "Sent",     className: "border-transparent bg-blue-500/15 text-blue-600" },
  partial:  { label: "Partial",  className: "border-transparent bg-status-pending/15 text-status-pending" },
  overdue:  { label: "Overdue",  className: "border-transparent bg-status-failed/15 text-status-failed" },
  paid:     { label: "Paid",     className: "border-transparent bg-status-recovered/15 text-status-recovered" },
  disputed: { label: "Disputed", className: "border-transparent bg-status-pending/25 text-status-pending font-semibold" },
  void:     { label: "Void",     className: "border-transparent bg-muted text-muted-foreground line-through" },
};

export function InvoiceStatusBadge({
  status, className,
}: { status: InvoiceStatus; className?: string }) {
  const { label, className: c } = CONFIG[status];
  return (
    <Badge className={cn(c, className)}>
      <span className="size-1.5 rounded-full bg-current" aria-hidden />
      {label}
    </Badge>
  );
}
