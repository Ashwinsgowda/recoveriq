"use client";

import * as React from "react";
import { Calendar } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface DateRangeFilterProps extends React.HTMLAttributes<HTMLDivElement> {
  from?: string;
  to?: string;
  onFromChange?: (value: string) => void;
  onToChange?: (value: string) => void;
  onClear?: () => void;
}

/**
 * DateRangeFilter provides accessible "From" and "To" date inputs plus a
 * clear control. Backed by native date inputs for keyboard and SR support.
 */
function DateRangeFilter({
  from,
  to,
  onFromChange,
  onToChange,
  onClear,
  className,
  ...props
}: DateRangeFilterProps) {
  const hasValue = Boolean(from || to);

  return (
    <div className={cn("flex flex-wrap items-end gap-3", className)} {...props}>
      <label className="block space-y-1.5">
        <span className="text-xs font-medium text-muted-foreground">From</span>
        <span className="relative block">
          <Calendar className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="date"
            value={from}
            onChange={(e) => onFromChange?.(e.target.value)}
            className="pl-9"
          />
        </span>
      </label>
      <label className="block space-y-1.5">
        <span className="text-xs font-medium text-muted-foreground">To</span>
        <span className="relative block">
          <Calendar className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="date"
            value={to}
            onChange={(e) => onToChange?.(e.target.value)}
            className="pl-9"
          />
        </span>
      </label>
      {hasValue && onClear ? (
        <Button type="button" variant="outline" size="sm" onClick={onClear}>
          Clear
        </Button>
      ) : null}
    </div>
  );
}

export { DateRangeFilter, type DateRangeFilterProps };
