import { AlertOctagon, TrendingDown, TrendingUp } from "lucide-react";
import { MetricTooltip } from "@/components/analytics/metric-tooltip";
import { METRIC_DEFINITIONS } from "@/services/analytics-demo-data";
import { formatINRCompact, formatPercent, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ComparisonResult } from "@/types/analytics";

function metricDef(key: string) {
  return METRIC_DEFINITIONS.find((m) => m.key === key);
}

function formatValue(key: string, value: number): string {
  const def = metricDef(key);
  if (!def) return String(value);
  switch (def.unit) {
    case "paise":   return formatINRCompact(value);
    case "percent": return formatPercent(value);
    case "hours":   return `${value.toFixed(1)} h`;
    default:        return formatNumber(value);
  }
}

interface RowDef {
  key: string;
  baselineVal: number;
  recoveriqVal: number;
  higherIsBetter: boolean; // false for falseRetryRate, timeToRecovery, duplicateChargeCount
  deltaVal: number;
}

interface Props { result: ComparisonResult }

export function ComparisonTable({ result }: Props) {
  const { baseline: b, recoveriq: r, incremental: inc } = result;

  const rows: RowDef[] = [
    { key: "eligibleCount",    baselineVal: b.eligibleCount,          recoveriqVal: r.eligibleCount,          higherIsBetter: true,  deltaVal: 0 },
    { key: "eligibleValue",    baselineVal: b.eligibleValuePaise,     recoveriqVal: r.eligibleValuePaise,     higherIsBetter: true,  deltaVal: 0 },
    { key: "verifiedRecovered",baselineVal: b.verifiedRecoveredPaise, recoveriqVal: r.verifiedRecoveredPaise, higherIsBetter: true,  deltaVal: inc.incrementalRecoveredPaise },
    { key: "grossRecoveryRate",baselineVal: b.grossRecoveryRate,      recoveriqVal: r.grossRecoveryRate,      higherIsBetter: true,  deltaVal: inc.recoveryRateLift },
    { key: "incrementalRecovered", baselineVal: 0,                    recoveriqVal: inc.incrementalRecoveredPaise, higherIsBetter: true, deltaVal: inc.incrementalRecoveredPaise },
    { key: "timeToRecovery",   baselineVal: b.avgTimeToRecoveryHours, recoveriqVal: r.avgTimeToRecoveryHours, higherIsBetter: false, deltaVal: inc.timeToRecoveryDelta },
    { key: "falseRetryRate",   baselineVal: b.falseRetryRate,         recoveriqVal: r.falseRetryRate,         higherIsBetter: false, deltaVal: r.falseRetryRate - b.falseRetryRate },
    { key: "duplicateChargeCount", baselineVal: b.duplicateChargeCount, recoveriqVal: r.duplicateChargeCount, higherIsBetter: false, deltaVal: r.duplicateChargeCount - b.duplicateChargeCount },
  ];

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-left">
            <th className="py-2 pr-6 text-xs font-medium uppercase tracking-wide text-muted-foreground w-[36%]">Metric</th>
            <th className="py-2 pr-6 text-right text-xs font-medium uppercase tracking-wide text-muted-foreground">Baseline</th>
            <th className="py-2 pr-6 text-right text-xs font-medium uppercase tracking-wide text-muted-foreground">RecoverIQ</th>
            <th className="py-2 text-right text-xs font-medium uppercase tracking-wide text-muted-foreground">Δ</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((row) => {
            const def  = metricDef(row.key);
            if (!def) return null;
            const isIncremental = row.key === "incrementalRecovered";
            const better = row.deltaVal === 0
              ? null
              : (row.higherIsBetter ? row.deltaVal > 0 : row.deltaVal < 0);
            const isDuplicate = row.key === "duplicateChargeCount";
            const dupNonZero  = isDuplicate && row.recoveriqVal !== 0;

            return (
              <tr key={row.key} className={cn(dupNonZero && "bg-status-failed/5")}>
                <td className="py-3 pr-6">
                  <div className="flex items-center gap-1.5">
                    <span className="font-medium">{def.label}</span>
                    <MetricTooltip definition={def.definition} caution={def.caution} />
                    {isDuplicate && row.recoveriqVal === 0 && (
                      <span className="text-xs text-status-recovered">✓ Zero</span>
                    )}
                    {dupNonZero && (
                      <span className="inline-flex items-center gap-1 text-xs text-status-failed font-semibold">
                        <AlertOctagon className="size-3.5" /> NON-ZERO
                      </span>
                    )}
                  </div>
                </td>
                <td className="py-3 pr-6 text-right tabular-nums text-muted-foreground">
                  {isIncremental ? "—" : formatValue(row.key, row.baselineVal)}
                </td>
                <td className={cn(
                  "py-3 pr-6 text-right tabular-nums font-medium",
                  isIncremental ? "text-status-recovered" : ""
                )}>
                  {formatValue(row.key, row.recoveriqVal)}
                </td>
                <td className="py-3 text-right">
                  {row.deltaVal !== 0 && !isIncremental ? (
                    <span className={cn(
                      "inline-flex items-center justify-end gap-1 tabular-nums text-xs font-medium",
                      better === true  ? "text-status-recovered" :
                      better === false ? "text-status-failed" :
                      "text-muted-foreground"
                    )}>
                      {better === true  ? <TrendingUp className="size-3.5" /> :
                       better === false ? <TrendingDown className="size-3.5" /> : null}
                      {row.key === "grossRecoveryRate" || row.key === "falseRetryRate"
                        ? `${row.deltaVal > 0 ? "+" : ""}${row.deltaVal.toFixed(1)} pp`
                        : row.key === "timeToRecovery"
                        ? `${row.deltaVal > 0 ? "+" : ""}${row.deltaVal.toFixed(1)} h`
                        : formatValue(row.key, Math.abs(row.deltaVal))}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
