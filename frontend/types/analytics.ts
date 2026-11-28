// Analytics page types.
// Calculations are always backend-owned. The frontend renders results only.
// Synthetic results are never presented as real-world outcomes.

export type CohortId = "all" | "card" | "upi" | "netbanking" | "wallet" | "emandate";

export type SimulationStatus =
  | "demo"       // Fully synthetic — no real transactions
  | "simulated"  // Backend simulation over real transaction data
  | "live";      // Live backend results from real recovery runs

// ---- Experiment config ----

export interface ExperimentConfig {
  cohort: CohortId;
  from: string;    // ISO date
  to: string;      // ISO date
  includeDemo: boolean;
}

// ---- Metric definitions (shown in tooltips) ----

export interface MetricDef {
  key: string;
  label: string;
  definition: string;
  unit: "count" | "paise" | "percent" | "hours";
  caution?: string;
}

// ---- Baseline vs RecoverIQ comparison ----

export interface ArmMetrics {
  label: "Baseline" | "RecoverIQ";
  eligibleCount: number;
  eligibleValuePaise: number;
  verifiedRecoveredPaise: number;    // Verified captures ONLY
  grossRecoveryRate: number;         // 0–100
  falseRetryRate: number;            // 0–100; retries that failed unnecessarily
  duplicateChargeCount: number;      // Must be 0 in any valid run
  avgTimeToRecoveryHours: number;
}

export interface IncrementalMetrics {
  incrementalRecoveredPaise: number; // RecoverIQ minus Baseline — verified captures only
  recoveryRateLift: number;          // percentage points
  timeToRecoveryDelta: number;       // hours; negative = faster
}

export interface ComparisonResult {
  baseline: ArmMetrics;
  recoveriq: ArmMetrics;
  incremental: IncrementalMetrics;
  sampleSize: number;
  assumptions: string[];
  status: SimulationStatus;
  computedAt: string;                // ISO
}

// ---- Chart data ----

export interface RecoveryRatePoint {
  period: string;        // e.g. "Nov"
  baselineRate: number;
  recoveriqRate: number;
}

export interface CategoryBreakdown {
  category: string;
  baselinePaise: number;
  recoveriqPaise: number;
}

export interface MethodBreakdown {
  method: string;
  recoveriqRate: number;
  sampleSize: number;
}

export interface AnalyticsData {
  comparison: ComparisonResult;
  recoveryRateTimeline: RecoveryRatePoint[];
  categoryBreakdown: CategoryBreakdown[];
  methodBreakdown: MethodBreakdown[];
}
