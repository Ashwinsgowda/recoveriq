import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { AgentStatus } from "@/types/ai-agents";

const CONFIG: Record<AgentStatus, { label: string; className: string; pulse?: boolean }> = {
  running:  { label: "Running",  className: "border-transparent bg-status-recovered/15 text-status-recovered", pulse: true },
  idle:     { label: "Idle",     className: "border-transparent bg-muted text-muted-foreground" },
  paused:   { label: "Paused",   className: "border-transparent bg-status-pending/15 text-status-pending" },
  error:    { label: "Error",    className: "border-transparent bg-status-failed/15 text-status-failed" },
  disabled: { label: "Disabled", className: "border-transparent bg-muted/60 text-muted-foreground" },
};

export function AgentStatusBadge({ status, className }: { status: AgentStatus; className?: string }) {
  const { label, className: c, pulse } = CONFIG[status];
  return (
    <Badge className={cn(c, className)}>
      <span className={cn("size-1.5 rounded-full bg-current", pulse && "animate-pulse")} aria-hidden />
      {label}
    </Badge>
  );
}
