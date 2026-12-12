import * as React from "react";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface DataCardProps extends React.ComponentProps<typeof Card> {
  title?: string;
  description?: string;
  action?: React.ReactNode;
  contentClassName?: string;
  children: React.ReactNode;
}

/**
 * DataCard is the standard container for tables, lists and chart sections.
 */
function DataCard({
  title,
  description,
  action,
  contentClassName,
  className,
  children,
  ...props
}: DataCardProps) {
  const showHeader = Boolean(title || description || action);

  return (
    <Card className={cn("transition-shadow duration-200 hover:shadow-md", className)} {...props}>
      {showHeader ? (
        <CardHeader className="flex-row items-start justify-between gap-4">
          <div className="space-y-1">
            {title ? <CardTitle>{title}</CardTitle> : null}
            {description ? (
              <CardDescription>{description}</CardDescription>
            ) : null}
          </div>
          {action ? <CardAction>{action}</CardAction> : null}
        </CardHeader>
      ) : null}
      <CardContent className={cn(contentClassName)}>{children}</CardContent>
    </Card>
  );
}

export { DataCard, type DataCardProps };
