import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { RecoveryCaseStatus } from "@/types/recovery";

const CONFIG: Record<
  RecoveryCaseStatus,
  { label: string; className: string }
> = {
  open:        { label: "Open",        className: "border-transparent bg-blue-500/15 text-blue-600" },
  approved:    { label: "Approved",    className: "border-transparent bg-status-pending/15 text-status-pending" },
  executing:   { label: "Executing",   className: "border-transparent bg-primary/15 text-primary" },
  recovered:   { label: "Recovered",   className: "border-transparent bg-status-recovered/15 text-status-recovered" },
  failed:      { label: "Failed",      className: "border-transparent bg-status-failed/15 text-status-failed" },
  stopped:     { label: "Stopped",     className: "border-transparent bg-muted text-muted-foreground" },
  ineligible:  { label: "Ineligible",  className: "border-transparent bg-muted text-muted-foreground" },
};

export function RecoveryStatusBadge({
  status,
  className,
}: {
  status: RecoveryCaseStatus;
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
