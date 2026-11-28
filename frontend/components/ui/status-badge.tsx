import * as React from "react";
import type { LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { Status } from "@/config/tokens";

const statusVariantMap = {
  recovered: "recovered",
  failed: "failed",
  pending: "pending",
  neutral: "neutral",
} as const;

interface StatusBadgeProps extends React.ComponentProps<"span"> {
  status: Status;
  label?: string;
  icon?: LucideIcon;
}

function capitalize(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

/**
 * StatusBadge maps a recovery state (recovered, failed, pending, neutral)
 * to the centralized status color tokens and a readable label.
 */
function StatusBadge({
  status,
  label,
  icon: Icon,
  className,
  ...props
}: StatusBadgeProps) {
  const text = label ?? capitalize(status);

  return (
    <Badge
      variant={statusVariantMap[status]}
      className={cn(className)}
      {...props}
    >
      {Icon ? (
        <Icon />
      ) : (
        <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
      )}
      {text}
    </Badge>
  );
}

export { StatusBadge, type StatusBadgeProps };
