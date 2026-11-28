import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { TransactionStatus } from "@/types/transactions";

const config: Record<TransactionStatus, { label: string; className: string }> = {
  captured: {
    label: "Captured",
    className: "border-transparent bg-status-recovered/15 text-status-recovered",
  },
  failed: {
    label: "Failed",
    className: "border-transparent bg-status-failed/15 text-status-failed",
  },
  pending: {
    label: "Pending",
    className: "border-transparent bg-status-pending/15 text-status-pending",
  },
  refunded: {
    label: "Refunded",
    className: "border-transparent bg-chart-2/15 text-chart-2",
  },
  cancelled: {
    label: "Cancelled",
    className: "border-transparent bg-muted text-muted-foreground",
  },
};

export function TransactionStatusBadge({
  status,
  className,
}: {
  status: TransactionStatus;
  className?: string;
}) {
  const c = config[status];
  return (
    <Badge className={cn(c.className, className)}>
      <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
      {c.label}
    </Badge>
  );
}
