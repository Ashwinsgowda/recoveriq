import { apiGet, apiPost, type PaginatedResponse } from "@/lib/api-client";
import type {
  ActionResult,
  BatchRecoveryRequest,
  BatchRecoveryResponse,
  RecoveryAction,
  RecoveryCase,
  RecoveryCaseFilters,
  RecoveryCaseSort,
} from "@/types/recovery";

export type RecoveryCaseListItem = Omit<RecoveryCase, "diagnosis" | "policyEligibility" | "timeline">;

export interface RecoveryCasesApiParams {
  filters: RecoveryCaseFilters;
  sort: RecoveryCaseSort;
  page: number;
  pageSize: number;
}

export function fetchRecoveryCases(
  p: RecoveryCasesApiParams,
): Promise<PaginatedResponse<RecoveryCaseListItem>> {
  const { filters: f, sort, page, pageSize } = p;
  return apiGet<PaginatedResponse<RecoveryCaseListItem>>("/api/recovery-cases", {
    search: f.search || undefined,
    status: f.status !== "all" ? f.status : undefined,
    risk: f.risk !== "all" ? f.risk : undefined,
    minProbability: f.minProbability > 0 ? f.minProbability : undefined,
    minAmountPaise: f.minAmountPaise > 0 ? f.minAmountPaise : undefined,
    page,
    pageSize,
    sortBy: sort.key === "createdAt" ? "createdAt"
          : sort.key === "amount" ? "amount"
          : sort.key === "probability" ? "mlProbability"
          : "createdAt",
    sortDir: sort.dir,
  });
}

export function fetchRecoveryCase(id: string): Promise<RecoveryCase> {
  return apiGet<RecoveryCase>(`/api/recovery-cases/${id}`);
}

export function submitRecoveryAction(
  caseId: string,
  action: RecoveryAction,
  dryRun: boolean,
): Promise<ActionResult> {
  return apiPost<ActionResult>(
    `/api/recovery-cases/${caseId}/action`,
    { action },
    { dryRun },
  );
}

export function runBatchRecoveryApi(
  payload: BatchRecoveryRequest,
): Promise<BatchRecoveryResponse> {
  return apiPost<BatchRecoveryResponse>(
    "/api/recovery-cases/batch",
    payload,
  );
}
