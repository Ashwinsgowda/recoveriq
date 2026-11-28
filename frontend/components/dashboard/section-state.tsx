import * as React from "react";
import { RefreshCw } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Button } from "@/components/ui/button";

interface SectionStateProps {
  loading?: boolean;
  error?: Error | null;
  empty?: boolean;
  onRetry?: () => void;
  emptyTitle?: string;
  emptyDescription?: string;
  skeleton?: React.ReactNode;
  children?: React.ReactNode;
}

/**
 * Switches a dashboard section between loading, error, empty and content.
 * The section title (in the surrounding DataCard) always stays visible.
 */
export function SectionState({
  loading,
  error,
  empty,
  onRetry,
  emptyTitle = "No data yet",
  emptyDescription,
  skeleton,
  children,
}: SectionStateProps) {
  if (loading) return <>{skeleton ?? null}</>;
  if (error)
    return (
      <ErrorState
        title="Failed to load"
        description={error.message || "Something went wrong."}
        action={
          onRetry ? (
            <Button size="sm" variant="outline" onClick={onRetry}>
              <RefreshCw /> Retry
            </Button>
          ) : null
        }
      />
    );
  if (empty)
    return <EmptyState title={emptyTitle} description={emptyDescription} />;
  return <>{children}</>;
}
