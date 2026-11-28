import * as React from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

interface LoadingStateProps extends React.HTMLAttributes<HTMLDivElement> {
  label?: string;
}

/**
 * LoadingState shows an accessible spinner with an optional label.
 */
function LoadingState({ label, className, ...props }: LoadingStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-3 py-12 text-center",
        className
      )}
      role="status"
      aria-live="polite"
      {...props}
    >
      <Loader2 className="size-6 animate-spin text-muted-foreground" />
      {label ? (
        <p className="text-sm text-muted-foreground">{label}</p>
      ) : null}
      <span className="sr-only">Loading</span>
    </div>
  );
}

export { LoadingState, type LoadingStateProps };
