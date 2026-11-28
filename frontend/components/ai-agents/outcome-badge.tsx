import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { ActivityOutcome } from "@/types/ai-agents";

const CONFIG: Record<ActivityOutcome, { label: string; className: string }> = {
  success:  { label: "Success",  className: "border-transparent bg-status-recovered/15 text-status-recovered" },
  partial:  { label: "Partial",  className: "border-transparent bg-status-pending/15 text-status-pending" },
  skipped:  { label: "Skipped",  className: "border-transparent bg-muted text-muted-foreground" },
  failed:   { label: "Failed",   className: "border-transparent bg-status-failed/15 text-status-failed" },
  pending:  { label: "Pending",  className: "border-transparent bg-blue-500/15 text-blue-600" },
};

export function OutcomeBadge({ outcome, className }: { outcome: ActivityOutcome; className?: string }) {
  const { label, className: c } = CONFIG[outcome];
  return (
    <Badge className={cn(c, className)}>
      <span className="size-1.5 rounded-full bg-current" aria-hidden />
      {label}
    </Badge>
  );
}
