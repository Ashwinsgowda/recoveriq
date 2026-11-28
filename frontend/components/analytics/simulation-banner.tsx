import { AlertTriangle, Info } from "lucide-react";
import { cn } from "@/lib/utils";
import type { SimulationStatus } from "@/types/analytics";

interface Props {
  status: SimulationStatus;
  sampleSize: number;
  computedAt: string;
  assumptions: string[];
}

export function SimulationBanner({ status, sampleSize, computedAt, assumptions }: Props) {
  const isDemo = status === "demo" || status === "simulated";
  return (
    <div className={cn(
      "rounded-xl border px-5 py-4 space-y-3",
      isDemo
        ? "border-status-pending/30 bg-status-pending/5"
        : "border-status-recovered/30 bg-status-recovered/5"
    )}>
      <div className="flex items-start gap-2">
        {isDemo
          ? <AlertTriangle className="mt-0.5 size-4 shrink-0 text-status-pending" />
          : <Info className="mt-0.5 size-4 shrink-0 text-status-recovered" />}
        <div>
          <p className={cn("text-sm font-semibold", isDemo ? "text-status-pending" : "text-status-recovered")}>
            {status === "demo"
              ? "Synthetic demo data — not real-world results"
              : status === "simulated"
              ? "Simulated results — computed over real transactions, not a live experiment"
              : "Live experiment results"}
          </p>
          <p className="text-xs text-muted-foreground mt-0.5">
            Sample size: {sampleSize.toLocaleString("en-IN")} eligible transactions ·
            Computed {new Date(computedAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}
          </p>
        </div>
      </div>

      <ul className="space-y-1">
        {assumptions.map((a, i) => (
          <li key={i} className="flex items-start gap-2 text-xs text-muted-foreground">
            <span className="mt-0.5 shrink-0 text-muted-foreground/60">·</span>
            {a}
          </li>
        ))}
      </ul>
    </div>
  );
}
