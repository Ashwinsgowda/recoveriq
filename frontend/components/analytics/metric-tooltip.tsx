import { HelpCircle } from "lucide-react";
import { cn } from "@/lib/utils";

interface Props {
  definition: string;
  caution?: string;
  className?: string;
}

/**
 * Inline tooltip that shows a metric definition on hover.
 * Uses the native `title` attribute — no extra dependency needed.
 */
export function MetricTooltip({ definition, caution, className }: Props) {
  const text = caution ? `${definition}\n\n⚠ ${caution}` : definition;
  return (
    <span
      title={text}
      aria-label={text}
      className={cn("inline-flex cursor-help items-center text-muted-foreground", className)}
    >
      <HelpCircle className="size-3.5" />
    </span>
  );
}
