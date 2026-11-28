// DEMO DATA — synthetic, deterministic, clearly labelled as demo.
// dataSource = "demo" on every record.
// Payment records carry verifiedAt — an invoice is never "paid" without one.
// Money is integer paise.

import type {
  AgingBucket,
  AuditLogEntry,
  Invoice,
  InvoiceNote,
  InvoiceStatus,
  PaymentRecord,
  PromiseToPay,
  ReminderRecord,
} from "@/types/receivables";

export const DEMO_MODE = true;

function mulberry32(seed: number) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CUSTOMERS = [
  { name: "Globex Corp",       email: "billing@globex.example.com",   phone: "+91 98765 43210", id: "CUS-2001" },
  { name: "Initech LLC",       email: "accounts@initech.example.com", phone: "+91 99887 65432", id: "CUS-2002" },
  { name: "Umbrella Retail",   email: "finance@umbrella.example.in",  phone: "+91 91234 56789", id: "CUS-2003" },
  { name: "Acme Supplies",     email: "ar@acme.example.in",           phone: "+91 90000 11111", id: "CUS-2004" },
  { name: "Dunder Mifflin",    email: "accounts@dunder.example.in",   phone: undefined,         id: "CUS-2005" },
  { name: "Prestige Direct",   email: "pay@prestige.example.com",     phone: "+91 88888 00000", id: "CUS-2006" },
  { name: "Bluth Company",     email: "michael@bluth.example.com",    phone: undefined,         id: "CUS-2007" },
  { name: "Krusty Krab Ltd",   email: "ar@krustykrab.example.in",     phone: "+91 77777 99999", id: "CUS-2008" },
];

const LINE_ITEM_DESCS = [
  "Platform subscription fee",
  "Recovery orchestration service",
  "API usage overage",
  "Onboarding & setup fee",
  "Professional services",
  "Support package (Gold)",
  "Data analytics module",
];

const PAYMENT_METHODS = ["bank_transfer", "upi", "neft", "rtgs", "cheque"];

function aging(daysOverdue: number): AgingBucket {
  if (daysOverdue <= 0) return "current";
  if (daysOverdue <= 30) return "1_30";
  if (daysOverdue <= 60) return "31_60";
  if (daysOverdue <= 90) return "61_90";
  return "90_plus";
}

function buildInvoice(idx: number, rand: () => number): Invoice {
  const pick = <T>(arr: T[]) => arr[Math.floor(rand() * arr.length)];
  const NOW = Date.now();
  const issuedMs = NOW - Math.floor(rand() * 120) * 86_400_000;
  const dueDaysFromIssued = [14, 30, 45, 60][Math.floor(rand() * 4)];
  const dueMs = issuedMs + dueDaysFromIssued * 86_400_000;
  const at = (ms: number) => new Date(ms).toISOString();

  const customer   = pick(CUSTOMERS);
  const id         = `INV-${30001 + idx}`;
  const invoiceNum = `RIQ-2026-${String(30001 + idx).padStart(5, "0")}`;

  // Amount: 2–4 line items
  const lineCount = 2 + Math.floor(rand() * 3);
  const lineItems = Array.from({ length: lineCount }, () => ({
    description: pick(LINE_ITEM_DESCS),
    amountPaise: Math.round((50_000 + rand() * 4_950_000) / 100) * 100,
  }));
  const totalAmountPaise = lineItems.reduce((s, l) => s + l.amountPaise, 0);

  // Status distribution
  const sv = rand();
  let status: InvoiceStatus;
  if      (sv < 0.25) status = "paid";
  else if (sv < 0.45) status = "overdue";
  else if (sv < 0.60) status = "sent";
  else if (sv < 0.68) status = "partial";
  else if (sv < 0.74) status = "disputed";
  else if (sv < 0.78) status = "void";
  else                status = "draft";

  const daysOverdue = status === "overdue" || status === "partial" || status === "disputed"
    ? Math.max(1, Math.floor((NOW - dueMs) / 86_400_000))
    : 0;

  // Payment records — ONLY for paid / partial (verified captures only)
  const paymentRecords: PaymentRecord[] = [];
  let paidAmountPaise = 0;

  if (status === "paid") {
    const payMs = dueMs - Math.floor(rand() * 5) * 86_400_000;
    paymentRecords.push({
      id:          `PAY-${String(idx).padStart(6, "0")}`,
      date:        at(payMs),
      amountPaise: totalAmountPaise,
      method:      pick(PAYMENT_METHODS),
      reference:   `UTR${Math.floor(rand() * 1_000_000_000_000)}`,
      verifiedAt:  at(payMs + 2 * 3600_000),
      recordedBy:  "Finance team",
      dataSource:  "demo",
    });
    paidAmountPaise = totalAmountPaise;
  } else if (status === "partial") {
    const partial = Math.round(totalAmountPaise * (0.3 + rand() * 0.4) / 100) * 100;
    const payMs = dueMs + Math.floor(rand() * 15) * 86_400_000;
    paymentRecords.push({
      id:          `PAY-${String(idx).padStart(6, "0")}`,
      date:        at(payMs),
      amountPaise: partial,
      method:      pick(PAYMENT_METHODS),
      reference:   `UTR${Math.floor(rand() * 1_000_000_000_000)}`,
      verifiedAt:  at(payMs + 1 * 3600_000),
      recordedBy:  "Finance team",
      dataSource:  "demo",
    });
    paidAmountPaise = partial;
  }

  const balancePaise = totalAmountPaise - paidAmountPaise;

  // Reminders
  const reminders: ReminderRecord[] = [];
  if (["overdue", "partial", "disputed"].includes(status)) {
    const reminderCount = 1 + Math.floor(rand() * 3);
    const subjects = [
      "Payment reminder for invoice " + invoiceNum,
      "Follow-up: " + invoiceNum + " is overdue",
      "Final notice — " + invoiceNum,
    ];
    for (let r = 0; r < reminderCount; r++) {
      reminders.push({
        id:         `REM-${String(idx * 5 + r).padStart(6, "0")}`,
        channel:    r % 2 === 0 ? "email" : "sms",
        sentAt:     at(dueMs + (r + 1) * 3 * 86_400_000),
        status:     rand() < 0.65 ? "opened" : "delivered",
        subject:    subjects[Math.min(r, subjects.length - 1)],
        body:       `Dear ${customer.name},\n\nThis is a reminder that invoice ${invoiceNum} for ₹${(totalAmountPaise / 100).toLocaleString("en-IN")} is overdue.\n\nPlease arrange payment at your earliest convenience.\n\nThank you.`,
        sentBy:     "Collections team",
        templateId: `collections_v2_${r === 0 ? "initial" : r === 1 ? "followup" : "final"}`,
      });
    }
  }

  // Promises to pay
  const promisesToPay: PromiseToPay[] = [];
  if (["overdue", "partial"].includes(status) && rand() < 0.4) {
    const promisedMs = dueMs + (5 + Math.floor(rand() * 20)) * 86_400_000;
    const kept = rand() < 0.5;
    promisesToPay.push({
      id:          `PTP-${String(idx).padStart(6, "0")}`,
      promisedDate: at(promisedMs),
      amountPaise:  balancePaise,
      status:       kept ? "kept" : promisedMs < NOW ? "broken" : "promised",
      recordedAt:   at(dueMs + 2 * 86_400_000),
      recordedBy:   "Collections agent",
      notes:        kept ? "Customer confirmed payment via phone." : undefined,
    });
  }

  // Notes
  const notes: InvoiceNote[] = [];
  if (["overdue", "disputed"].includes(status)) {
    notes.push({
      id:        `NOTE-${String(idx).padStart(6, "0")}`,
      text:      status === "disputed"
        ? "Customer raised a query on line items. Awaiting revised invoice approval."
        : "Called customer on " + at(dueMs + 86_400_000).slice(0, 10) + ". Promised to pay within 7 days.",
      createdAt: at(dueMs + 86_400_000),
      author:    "Collections agent",
    });
  }

  // Audit log
  let auditSeq = idx * 10;
  const auditLog: AuditLogEntry[] = [
    {
      id:        `AUD-${String(auditSeq++).padStart(6, "0")}`,
      kind:      "invoice_created",
      label:     "Invoice created",
      detail:    `${invoiceNum} · ${lineCount} line items`,
      actor:     "Finance team",
      timestamp: at(issuedMs),
    },
    {
      id:        `AUD-${String(auditSeq++).padStart(6, "0")}`,
      kind:      "invoice_sent",
      label:     "Invoice sent",
      detail:    `Sent to ${customer.email}`,
      actor:     "Finance team",
      timestamp: at(issuedMs + 3600_000),
    },
  ];
  if (paymentRecords.length > 0) {
    auditLog.push({
      id:        `AUD-${String(auditSeq++).padStart(6, "0")}`,
      kind:      "payment_recorded",
      label:     "Payment recorded",
      detail:    `${paymentRecords[0].reference} · verified`,
      actor:     "Finance team",
      timestamp: paymentRecords[0].verifiedAt,
    });
  }
  if (reminders.length > 0) {
    for (const rem of reminders) {
      auditLog.push({
        id:        `AUD-${String(auditSeq++).padStart(6, "0")}`,
        kind:      "reminder_sent",
        label:     `Reminder sent (${rem.channel})`,
        detail:    rem.subject,
        actor:     rem.sentBy,
        timestamp: rem.sentAt,
      });
    }
  }
  if (promisesToPay.length > 0) {
    auditLog.push({
      id:        `AUD-${String(auditSeq++).padStart(6, "0")}`,
      kind:      "promise_recorded",
      label:     "Promise to pay recorded",
      detail:    `Promised by ${promisesToPay[0].promisedDate.slice(0, 10)}`,
      actor:     promisesToPay[0].recordedBy,
      timestamp: promisesToPay[0].recordedAt,
    });
  }

  return {
    id,
    invoiceNumber:    invoiceNum,
    customerId:       customer.id,
    customerName:     customer.name,
    customerEmail:    customer.email,
    customerPhone:    customer.phone,
    totalAmountPaise,
    paidAmountPaise,
    balancePaise,
    dueDate:          at(dueMs),
    issuedDate:       at(issuedMs),
    daysOverdue,
    agingBucket:      aging(daysOverdue),
    status,
    lineItems,
    paymentRecords,
    reminders,
    promisesToPay,
    notes,
    auditLog,
    dataSource:       "demo",
    canSendReminder:  !["paid", "void", "draft"].includes(status),
    canRecordPromise: ["overdue", "partial", "disputed"].includes(status),
    canMarkResolved:  !["paid", "void", "draft"].includes(status),
  };
}

const DEMO_INVOICES = (() => {
  const rand = mulberry32(0xfeedface);
  return Array.from({ length: 50 }, (_, i) => buildInvoice(i, rand));
})();

export async function getInvoices(): Promise<Invoice[]> {
  await new Promise((r) => setTimeout(r, 300));
  return DEMO_INVOICES.map((inv) => ({ ...inv }));
}

export async function getInvoiceById(id: string): Promise<Invoice | undefined> {
  await new Promise((r) => setTimeout(r, 150));
  return DEMO_INVOICES.find((inv) => inv.id === id);
}
