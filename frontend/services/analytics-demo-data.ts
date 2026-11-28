// DEMO DATA — synthetic simulation only.
// Results are labelled status = "demo" and must never be presented as
// real-world performance or guaranteed outcomes.
// Calculations are intentionally conservative and reproducible.
// Duplicate charge count is always 0 — any non-zero value indicates a bug.

import type {
  AnalyticsData,
  ArmMetrics,
  CategoryBreakdown,
  ComparisonResult,
  ExperimentConfig,
  MethodBreakdown,
  RecoveryRatePoint,
} from "@/types/analytics";

export const DEMO_MODE = true;

// ---- Metric definitions (shown in tooltips) ----

export const METRIC_DEFINITIONS = [
  {
    key: "eligibleCount",
    label: "Eligible transactions",
    definition: "Failed transactions that meet policy criteria for recovery (within window, not fraud-blocked, within retry budget).",
    unit: "count" as const,
  },
  {
    key: "eligibleValue",
    label: "Eligible transaction value",
    definition: "Total paise value of eligible failed transactions.",
    unit: "paise" as const,
  },
  {
    key: "verifiedRecovered",
    label: "Verified recovered revenue",
    definition: "Sum of payment captures confirmed by the payment gateway. Retries and dunning messages are NEVER counted as recovered revenue.",
    unit: "paise" as const,
    caution: "Only gateway-confirmed captures count. Pending retries are excluded.",
  },
  {
    key: "grossRecoveryRate",
    label: "Gross recovery rate",
    definition: "Verified recovered revenue ÷ eligible transaction value × 100.",
    unit: "percent" as const,
    caution: "Measured only on the eligible cohort, not all failed transactions.",
  },
  {
    key: "incrementalRecovered",
    label: "Incremental verified recovered revenue",
    definition: "RecoverIQ verified recovered revenue minus Baseline verified recovered revenue, over the same eligible cohort.",
    unit: "paise" as const,
    caution: "Requires a matched or randomised cohort split to be meaningful.",
  },
  {
    key: "timeToRecovery",
    label: "Time to recovery",
    definition: "Median elapsed hours from payment failure to verified gateway capture.",
    unit: "hours" as const,
  },
  {
    key: "falseRetryRate",
    label: "False retry rate",
    definition: "Retries attempted on transactions with a hard-decline code where retry is known to be futile, as a percentage of all retries.",
    unit: "percent" as const,
    caution: "High false retry rate wastes merchant retry budget and increases issuer friction.",
  },
  {
    key: "duplicateChargeCount",
    label: "Duplicate charge count",
    definition: "Number of transactions charged more than once for the same recovery attempt. Must be zero in any valid run. A non-zero value indicates an idempotency failure.",
    unit: "count" as const,
    caution: "MUST be zero. Non-zero values require immediate investigation.",
  },
];

// ---- Demo dataset ----

function buildDemoData(config: ExperimentConfig): AnalyticsData {
  // Baseline: manual / no-system recovery (industry-typical ~8-12%)
  const eligible = 240;
  const eligiblePaise = 48_000_000_00; // ₹4.8 Cr

  const baselineRate    = 9.2;
  const recoveriqRate   = 31.4;
  // Both are intentionally conservative demo figures.
  // Real results depend on the merchant's failure profile and cohort.

  const baselineRecovered  = Math.round(eligiblePaise * baselineRate  / 100);
  const recoveriqRecovered = Math.round(eligiblePaise * recoveriqRate / 100);
  const incrementalPaise   = recoveriqRecovered - baselineRecovered;
  const rateLift           = recoveriqRate - baselineRate;

  const baseline: ArmMetrics = {
    label:                    "Baseline",
    eligibleCount:            eligible,
    eligibleValuePaise:       eligiblePaise,
    verifiedRecoveredPaise:   baselineRecovered,
    grossRecoveryRate:        baselineRate,
    falseRetryRate:           34.1,
    duplicateChargeCount:     0,
    avgTimeToRecoveryHours:   61.4,
  };

  const recoveriq: ArmMetrics = {
    label:                    "RecoverIQ",
    eligibleCount:            eligible,
    eligibleValuePaise:       eligiblePaise,
    verifiedRecoveredPaise:   recoveriqRecovered,
    grossRecoveryRate:        recoveriqRate,
    falseRetryRate:           6.8,
    duplicateChargeCount:     0,          // Always 0 in a valid run
    avgTimeToRecoveryHours:   18.2,
  };

  const comparison: ComparisonResult = {
    baseline,
    recoveriq,
    incremental: {
      incrementalRecoveredPaise: incrementalPaise,
      recoveryRateLift:          rateLift,
      timeToRecoveryDelta:       recoveriq.avgTimeToRecoveryHours - baseline.avgTimeToRecoveryHours,
    },
    sampleSize: eligible,
    assumptions: [
      "Cohort is a random 50/50 split of eligible failed transactions.",
      "Baseline represents manual retry with no AI optimisation.",
      "Verified recovered revenue counts gateway captures only.",
      "Duplicate charge count is always 0; non-zero indicates idempotency failure.",
      "These are synthetic demo figures. Connect the backend API for real results.",
    ],
    status:      "demo",
    computedAt:  new Date().toISOString(),
  };

  // Recovery rate over time (last 6 months)
  const months = ["Jun", "Jul", "Aug", "Sep", "Oct", "Nov"];
  const baseRates    = [7.1, 8.3, 9.0, 8.8, 9.5, 9.2];
  const riqRates     = [14.2, 19.6, 24.1, 27.8, 30.0, 31.4];
  const recoveryRateTimeline: RecoveryRatePoint[] = months.map((m, i) => ({
    period:        m,
    baselineRate:  baseRates[i],
    recoveriqRate: riqRates[i],
  }));

  // Category breakdown
  const categoryBreakdown: CategoryBreakdown[] = [
    { category: "Insufficient funds", baselinePaise: 1_80_00_000, recoveriqPaise: 7_20_00_000 },
    { category: "Expired card",       baselinePaise:   90_00_000, recoveriqPaise: 3_60_00_000 },
    { category: "Card declined",      baselinePaise:   60_00_000, recoveriqPaise: 1_80_00_000 },
    { category: "Network error",      baselinePaise:   36_00_000, recoveriqPaise: 1_08_00_000 },
    { category: "eMandate revoked",   baselinePaise:   18_00_000, recoveriqPaise:   36_00_000 },
  ];

  // Method breakdown
  const methodBreakdown: MethodBreakdown[] = [
    { method: "Card",        recoveriqRate: 34.2, sampleSize: 98 },
    { method: "UPI",         recoveriqRate: 28.7, sampleSize: 61 },
    { method: "Net banking", recoveriqRate: 22.1, sampleSize: 42 },
    { method: "eMandate",    recoveriqRate: 38.9, sampleSize: 24 },
    { method: "Wallet",      recoveriqRate: 19.4, sampleSize: 15 },
  ];

  return { comparison, recoveryRateTimeline, categoryBreakdown, methodBreakdown };
}

// ---- Public API ----
// Replace with real fetch() to get live backend results.

export async function getAnalyticsData(config: ExperimentConfig): Promise<AnalyticsData> {
  await new Promise((r) => setTimeout(r, 400));

  if (!DEMO_MODE) {
    // PRODUCTION:
    // const res = await fetch(`/api/analytics/comparison?` + new URLSearchParams({
    //   cohort: config.cohort,
    //   from:   config.from,
    //   to:     config.to,
    // }));
    // if (!res.ok) throw new Error("Failed to load analytics data");
    // return res.json();
    throw new Error("Backend not connected. Enable demo mode or connect a backend.");
  }

  return buildDemoData(config);
}
