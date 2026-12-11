// Receivables — filter, sort, paginate, KPIs, backend action stubs.
// The frontend records intent; the backend validates and writes the audit log.
// An invoice is never marked paid here — only a verified PaymentRecord confirms it.

import type {
  Invoice,
  InvoiceFilters,
  InvoiceSort,
  InvoiceSortKey,
  ReceivablesActionResult,
  ReceivablesKpis,
  RecordPromisePayload,
  SendReminderPayload,
} from "@/types/receivables";

// ---- KPIs ----

export function computeReceivablesKpis(invoices: Invoice[]): ReceivablesKpis {
  const outstanding = invoices.filter((i) => !["paid", "void"].includes(i.status));
  const totalOutstandingPaise = outstanding.reduce((s, i) => s + i.balancePaise, 0);

  const overdue = invoices.filter((i) => i.daysOverdue > 0);
  const overdueAmountPaise = overdue.reduce((s, i) => s + i.balancePaise, 0);
  const overdueCount = overdue.length;

  const nowMs = Date.now();
  const weekMs = 7 * 86_400_000;
  const dueThisWeekPaise = outstanding
    .filter((i) => {
      const dueMs = new Date(i.dueDate).getTime();
      return dueMs >= nowMs && dueMs <= nowMs + weekMs;
    })
    .reduce((s, i) => s + i.balancePaise, 0);

  // Collected = sum of verified payment records received this calendar month
  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  const collectedPaise = invoices.flatMap((i) => i.paymentRecords ?? [])
    .filter((p) => new Date(p.verifiedAt) >= monthStart)
    .reduce((s, p) => s + p.amountPaise, 0);

  return {
    totalOutstandingPaise,
    overdueAmountPaise,
    dueThisWeekPaise,
    collectedPaise,
    overdueCount,
    invoiceCount: invoices.length,
  };
}

// ---- Filter ----

export function filterInvoices(invoices: Invoice[], f: InvoiceFilters): Invoice[] {
  const q = f.search.trim().toLowerCase();
  return invoices.filter((inv) => {
    if (q) {
      const hay = `${inv.invoiceNumber} ${inv.id} ${inv.customerName} ${inv.customerEmail}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (f.status !== "all" && inv.status !== f.status) return false;
    if (f.aging  !== "all" && inv.agingBucket !== f.aging) return false;
    return true;
  });
}

// ---- Sort ----

export function sortInvoices(invoices: Invoice[], sort: InvoiceSort): Invoice[] {
  const { key, dir } = sort;
  const mul = dir === "asc" ? 1 : -1;
  return [...invoices].sort((a, b) => {
    let cmp = 0;
    switch (key as InvoiceSortKey) {
      case "invoiceNumber": cmp = (a.invoiceNumber ?? "").localeCompare(b.invoiceNumber ?? ""); break;
      case "customer":      cmp = (a.customerName ?? "").localeCompare(b.customerName ?? "");   break;
      case "amount":        cmp = a.totalAmountPaise - b.totalAmountPaise;         break;
      case "dueDate":       cmp = (a.dueDate ?? "").localeCompare(b.dueDate ?? "");             break;
      case "daysOverdue":   cmp = a.daysOverdue - b.daysOverdue;                  break;
      case "status":        cmp = (a.status ?? "").localeCompare(b.status ?? "");               break;
      default:              cmp = 0;
    }
    return cmp * mul;
  });
}

// ---- Paginate ----

export interface PageResult<T> {
  items: T[];
  total: number;
  page: number;
  totalPages: number;
}

export function paginateInvoices(
  invoices: Invoice[],
  page: number,
  pageSize: number
): PageResult<Invoice> {
  const total = invoices.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize;
  return { items: invoices.slice(start, start + pageSize), total, page: safePage, totalPages };
}

// ---- Backend action stubs ----
// Replace each with a real fetch(). The backend writes the audit log entry.

export async function sendInvoiceReminder(
  invoiceId: string,
  payload: SendReminderPayload,
  demoMode: boolean
): Promise<ReceivablesActionResult> {
  await new Promise((r) => setTimeout(r, 500));
  if (demoMode) {
    return {
      outcome: "dry_run",
      message: `Dry run: Reminder via ${payload.channel} would be sent. No real message dispatched.`,
    };
  }
  // PRODUCTION:
  // const res = await fetch(`/api/receivables/${invoiceId}/reminder`, {
  //   method: "POST",
  //   headers: { "Content-Type": "application/json" },
  //   body: JSON.stringify(payload),
  // });
  // if (!res.ok) { const e = await res.json().catch(() => ({})); return { outcome: "error", message: e.message ?? "Backend error", errorCode: String(res.status) }; }
  // return res.json();
  return { outcome: "error", message: "Backend not connected.", errorCode: "NO_BACKEND" };
}

export async function recordPromiseToPay(
  invoiceId: string,
  payload: RecordPromisePayload,
  demoMode: boolean
): Promise<ReceivablesActionResult> {
  await new Promise((r) => setTimeout(r, 400));
  if (demoMode) {
    return {
      outcome: "dry_run",
      message: `Dry run: Promise to pay by ${payload.promisedDate.slice(0, 10)} would be recorded. No real API call made.`,
    };
  }
  // PRODUCTION:
  // const res = await fetch(`/api/receivables/${invoiceId}/promise`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
  // if (!res.ok) { const e = await res.json().catch(() => ({})); return { outcome: "error", message: e.message ?? "Backend error", errorCode: String(res.status) }; }
  // return res.json();
  return { outcome: "error", message: "Backend not connected.", errorCode: "NO_BACKEND" };
}

export async function markInvoiceResolved(
  invoiceId: string,
  demoMode: boolean
): Promise<ReceivablesActionResult> {
  await new Promise((r) => setTimeout(r, 400));
  if (demoMode) {
    return {
      outcome: "dry_run",
      message: "Dry run: Invoice would be marked resolved and audit log updated. No real API call made.",
    };
  }
  // PRODUCTION:
  // const res = await fetch(`/api/receivables/${invoiceId}/resolve`, { method: "POST" });
  // if (!res.ok) { const e = await res.json().catch(() => ({})); return { outcome: "error", message: e.message ?? "Backend error", errorCode: String(res.status) }; }
  // return res.json();
  return { outcome: "error", message: "Backend not connected.", errorCode: "NO_BACKEND" };
}
