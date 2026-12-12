import { apiGet } from "@/lib/api-client";
import type { CaseExplainResponse, MlExperimentReport } from "@/types/ml";

export function fetchCaseExplanation(caseId: string): Promise<CaseExplainResponse> {
  return apiGet<CaseExplainResponse>(`/api/ml/explain/${encodeURIComponent(caseId)}`);
}

export function fetchMlExperiments(): Promise<MlExperimentReport> {
  return apiGet<MlExperimentReport>("/api/ml/experiments");
}
