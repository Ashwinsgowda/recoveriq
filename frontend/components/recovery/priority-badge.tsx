import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { RecoveryCase } from "@/types/recovery";

const CONFIG: Record<
  RecoveryCase["priority"],
  { label: string; className: string }
> = {
  critical: { label: "Critical", className: "border-transparent bg-status-failed/15 text-status-failed font-semibold" },
  high:     { label: "High",     className: "border-transparent bg-status-pending/20 text-status-pending" },
  medium:   { label: "Medium",   className: "border-transparent bg-primary/15 text-primary" },
  low:      { label: "Low",      className: "border-transparent bg-muted text-muted-foreground" },
};

export function PriorityBadge({
  priority,
  className,
}: {
  priority: RecoveryCase["priority"];
  className?: string;
}) {
  const { label, className: c } = CONFIG[priority];
  return <Badge className={cn(c, className)}>{label}</Badge>;
}
