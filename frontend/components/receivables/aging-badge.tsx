import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { AgingBucket } from "@/types/receivables";

const CONFIG: Record<AgingBucket, { label: string; className: string }> = {
  current:  { label: "Current",    className: "border-transparent bg-status-recovered/15 text-status-recovered" },
  "1_30":   { label: "1–30 days",  className: "border-transparent bg-status-pending/15 text-status-pending" },
  "31_60":  { label: "31–60 days", className: "border-transparent bg-status-failed/10 text-status-failed" },
  "61_90":  { label: "61–90 days", className: "border-transparent bg-status-failed/20 text-status-failed" },
  "90_plus":{ label: "90+ days",   className: "border-transparent bg-status-failed/30 text-status-failed font-semibold" },
};

export function AgingBadge({
  bucket, className,
}: { bucket: AgingBucket; className?: string }) {
  const { label, className: c } = CONFIG[bucket];
  return <Badge className={cn(c, className)}>{label}</Badge>;
}
