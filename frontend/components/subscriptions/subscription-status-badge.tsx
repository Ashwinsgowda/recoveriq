import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { SubscriptionStatus } from "@/types/subscriptions";

const CONFIG: Record<SubscriptionStatus, { label: string; className: string }> = {
  active:    { label: "Active",    className: "border-transparent bg-status-recovered/15 text-status-recovered" },
  past_due:  { label: "Past due",  className: "border-transparent bg-status-failed/15 text-status-failed" },
  unpaid:    { label: "Unpaid",    className: "border-transparent bg-status-failed/20 text-status-failed font-semibold" },
  paused:    { label: "Paused",    className: "border-transparent bg-muted text-muted-foreground" },
  cancelled: { label: "Cancelled", className: "border-transparent bg-muted text-muted-foreground" },
  trialing:  { label: "Trialing",  className: "border-transparent bg-primary/15 text-primary" },
};

export function SubscriptionStatusBadge({
  status,
  className,
}: {
  status: SubscriptionStatus;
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
