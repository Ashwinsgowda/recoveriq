import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export function AppShell({
  className,
  children,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn("flex min-h-svh flex-col", className)} {...props}>
      {children}
    </div>
  );
}
