import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { SubscriptionRecoveryStatus } from "@/types/subscriptions";

const CONFIG: Record<SubscriptionRecoveryStatus, { label: string; className: string }> = {
  not_applicable:  { label: "N/A",             className: "border-transparent bg-muted/50 text-muted-foreground" },
  open:            { label: "Open",            className: "border-transparent bg-blue-500/15 text-blue-600" },
  analysing:       { label: "Analysing",       className: "border-transparent bg-primary/15 text-primary" },
  retry_scheduled: { label: "Retry scheduled", className: "border-transparent bg-status-pending/15 text-status-pending" },
  reminder_sent:   { label: "Reminder sent",   className: "border-transparent bg-status-pending/20 text-status-pending" },
  recovered:       { label: "Recovered",       className: "border-transparent bg-status-recovered/15 text-status-recovered" },
  failed:          { label: "Failed",          className: "border-transparent bg-status-failed/15 text-status-failed" },
  stopped:         { label: "Stopped",         className: "border-transparent bg-muted text-muted-foreground" },
};

export function SubscriptionRecoveryBadge({
  status,
  className,
}: {
  status: SubscriptionRecoveryStatus;
  className?: string;
}) {
  const { label, className: c } = CONFIG[status];
  return (
    <Badge className={cn(c, className)}>
      <span className="size-1.5 rounded-full bg-current" aria-hidden />
      {label}
    </Badge>
  );
}
