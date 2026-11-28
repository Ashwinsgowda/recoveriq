import * as React from "react";
import { CircleAlert, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

interface ErrorStateProps
  extends Omit<React.HTMLAttributes<HTMLDivElement>, "title"> {
  icon?: LucideIcon;
  title?: string;
  description?: string;
  action?: React.ReactNode;
}

/**
 * ErrorState shows an accessible error block with an optional retry action.
 */
function ErrorState({
  icon: Icon,
  title = "Something went wrong",
  description = "Please try again.",
  action,
  className,
  ...props
}: ErrorStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-3 py-12 text-center",
        className
      )}
      role="alert"
      {...props}
    >
      <div className="flex size-12 items-center justify-center rounded-full bg-status-failed/15 text-status-failed">
        {Icon ? <Icon className="size-6" /> : <CircleAlert className="size-6" />}
      </div>
      <div className="space-y-1">
        <h3 className="text-sm font-semibold">{title}</h3>
        <p className="mx-auto max-w-sm text-sm text-muted-foreground">
          {description}
        </p>
      </div>
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

export { ErrorState, type ErrorStateProps };
