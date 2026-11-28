"use client";

import * as React from "react";
import { Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface SearchInputProps extends Omit<React.ComponentProps<"input">, "type"> {
  onClear?: () => void;
}

/**
 * SearchInput is a controlled text input with a leading search icon and a
 * clear button. Pass `value`, `onChange` and `onClear` to use it.
 */
function SearchInput({
  className,
  value,
  onClear,
  ...props
}: SearchInputProps) {
  const showClear =
    typeof value === "string" && value.length > 0 && Boolean(onClear);

  return (
    <div className={cn("relative flex items-center", className)}>
      <Search className="pointer-events-none absolute left-3 size-4 text-muted-foreground" />
      <Input type="search" value={value} className="pl-9 pr-9" {...props} />
      {showClear ? (
        <button
          type="button"
          onClick={onClear}
          aria-label="Clear search"
          className="absolute right-3 inline-flex size-5 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        >
          <X className="size-4" />
        </button>
      ) : null}
    </div>
  );
}

export { SearchInput, type SearchInputProps };
