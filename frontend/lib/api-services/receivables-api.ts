import { apiGet, apiPost, type PaginatedResponse } from "@/lib/api-client";
import type {
  Invoice,
  InvoiceFilters,
  InvoiceSort,
  ReceivablesActionResult,
  ReceivablesKpis,
  RecordPromisePayload,
  SendReminderPayload,
} from "@/types/receivables";

export interface ReceivablesPageResponse {
  kpis: ReceivablesKpis;
  page: PaginatedResponse<Invoice>;
}

export function fetchInvoices(
  filters: InvoiceFilters,
  sort: InvoiceSort,
  page: number,
  pageSize: number,
): Promise<ReceivablesPageResponse> {
  return apiGet<ReceivablesPageResponse>("/api/invoices", {
    search: filters.search || undefined,
    status: filters.status !== "all" ? filters.status : undefined,
    aging: filters.aging !== "all" ? filters.aging : undefined,
    page,
    pageSize,
    sortBy: sort.key === "dueDate" ? "dueDate"
          : sort.key === "amount" ? "amount"
          : sort.key === "status" ? "status"
          : "dueDate",
    sortDir: sort.dir,
  });
}

export function fetchInvoice(id: string): Promise<Invoice> {
  return apiGet<Invoice>(`/api/invoices/${id}`);
}

export function sendReminderApi(
  invId: string,
  payload: SendReminderPayload,
  dryRun: boolean,
): Promise<ReceivablesActionResult> {
  return apiPost<ReceivablesActionResult>(
    `/api/invoices/${invId}/remind`,
    payload,
    { dryRun },
  );
}

export function recordPromiseApi(
  invId: string,
  payload: RecordPromisePayload,
  dryRun: boolean,
): Promise<ReceivablesActionResult> {
  return apiPost<ReceivablesActionResult>(
    `/api/invoices/${invId}/promise`,
    { promised_date: payload.promisedDate, amount_paise: payload.amountPaise, notes: payload.notes },
    { dryRun },
  );
}

export function markResolvedApi(
  invId: string,
  dryRun: boolean,
): Promise<ReceivablesActionResult> {
  return apiPost<ReceivablesActionResult>(
    `/api/invoices/${invId}/resolve`,
    {},
    { dryRun },
  );
}
