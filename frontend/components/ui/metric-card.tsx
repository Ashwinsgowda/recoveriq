import * as React from "react";
import type { LucideIcon } from "lucide-react";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

type TrendDirection = "up" | "down" | "neutral";

interface MetricCardProps extends React.ComponentProps<typeof Card> {
  title: string;
  value: React.ReactNode;
  icon?: LucideIcon;
  trend?: { value: string; direction: TrendDirection; label?: string };
  description?: string;
}

const trendConfig: Record<
  TrendDirection,
  { icon: LucideIcon; className: string }
> = {
  up: { icon: ArrowUpRight, className: "text-status-recovered" },
  down: { icon: ArrowDownRight, className: "text-status-failed" },
  neutral: { icon: Minus, className: "text-muted-foreground" },
};

function MetricCard({
  title,
  value,
  icon: Icon,
  trend,
  description,
  className,
  ...props
}: MetricCardProps) {
  const TrendIcon = trend ? trendConfig[trend.direction].icon : null;

  return (
    <Card className={cn("group/metric gap-0 py-0 transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-md", className)} {...props}>
      <CardHeader className="flex-row items-center justify-between gap-2 py-5">
        <CardTitle className="text-sm font-medium text-muted-foreground">
          {title}
        </CardTitle>
        {Icon ? (
          <span className="flex size-9 items-center justify-center rounded-lg bg-muted text-muted-foreground transition-transform duration-200 group-hover/metric:scale-105 group-hover/metric:text-foreground">
            <Icon className="size-4" />
          </span>
        ) : null}
      </CardHeader>
      <CardContent className="pb-5">
        <div className="text-3xl font-semibold tracking-tight tabular-nums">
          {value}
        </div>
        {(trend || description) && (
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            {trend && TrendIcon ? (
              <span
                className={cn(
                  "inline-flex items-center gap-1 font-medium",
                  trendConfig[trend.direction].className
                )}
              >
                <TrendIcon className="size-3.5" />
                {trend.value}
              </span>
            ) : null}
            {(trend?.label || description) && (
              <span className="text-muted-foreground">
                {trend?.label ?? description}
              </span>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export { MetricCard, type MetricCardProps, type TrendDirection };
