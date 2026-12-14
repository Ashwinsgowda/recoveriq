export interface ShapContribution {
  feature: string;
  label: string;
  feature_value: number;
  shap_pct: number;
  direction: "positive" | "negative" | string;
}

export interface CaseExplainResponse {
  case_id: string;
  transaction_id: string;
  amount_paise: number;
  failure_category: string;
  payment_method: string;
  model_id: string;
  model_available: boolean;
  probability: number;
  base_probability: number;
  optimal_threshold: number;
  expected_net_recovery_paise: number;
  intervention_cost_paise: number;
  decision: string;
  policy_separation_note: string;
  leakage_checked: boolean;
  prior_tx_used_count: number;
  shap_contributions: ShapContribution[];
  shap_sum_check: number;
}

export interface ModelMetricsSummary {
  accuracy: number;
  precision: number;
  recall: number;
  f1: number;
  roc_auc: number;
  pr_auc: number;
  brier_score: number;
  net_recovered_paise: number;
  gross_recovered_paise: number;
  wasted_cost_paise: number;
  missed_opportunity_paise: number;
  oracle_net_paise: number;
  capture_efficiency_pct: number;
  selected_count: number;
}

export interface ExperimentModelEntry {
  model_id: string;
  label: string;
  optimal_threshold: number;
  oot_metrics_at_optimal: ModelMetricsSummary;
  oot_metrics_at_0_50: ModelMetricsSummary;
  cost_lift_vs_0_50_paise: number;
}

export interface ThresholdCurvePoint {
  threshold: number;
  net_recovered_paise: number;
  wasted_cost_paise: number;
  precision: number;
  recall: number;
  accuracy: number;
  selected_count: number;
}

export interface GlobalShapEntry {
  feature: string;
  label: string;
  mean_abs_shap: number;
  share_pct: number;
}

export interface CohortFailureSlice {
  slice: string;
  samples: number;
  positive_rate: number;
  roc_auc: number;
  precision: number;
  recall: number;
  brier_score: number;
  net_recovered_paise: number;
}

export interface MlExperimentReport {
  generated_at: string;
  ml_backend?: string;
  is_simulated_benchmark?: boolean;
  benchmark_origin?: string;
  benchmark_label?: string;
  curve_split?: string;
  dataset: {
    total_labeled_cases: number;
    train_count: number;
    calibration_count: number;
    oot_test_count: number;
    train_window: string;
    oot_window: string;
    positive_rate_pct: number;
  };
  leakage_audit: {
    passed: boolean;
    causal_features_count: number;
    temporal_split: string;
    guardrail: string;
  };
  selected_model: {
    model_id: string;
    label: string;
    optimal_threshold: number;
    justification: string;
  };
  models: ExperimentModelEntry[];
  naive_retry_all_baseline: ModelMetricsSummary;
  threshold_cost_curve: ThresholdCurvePoint[];
  global_shap_importance: GlobalShapEntry[];
  synthetic_db_failure_audit: {
    dataset: string;
    cases: number;
    best_oot_roc_auc?: number;
    diagnosis: string;
  };
  cohort_failure_analysis: CohortFailureSlice[];
  distribution_shift_stress: {
    scenario: string;
    in_distribution_oot_auc: number;
    shifted_auc: number;
    auc_drop: number;
    in_distribution_brier: number;
    shifted_brier: number;
    shifted_net_recovered_paise: number;
    finding: string;
  };
  honest_limitations: string[];
}
