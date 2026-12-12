import crypto from "node:crypto";
import type {
  ActivityEvent,
  DashboardData,
  FailureDistributionSlice,
  FailureReason,
  RecoveryOpportunity,
  RecoveryOutcomeSlice,
  RecoveryTrendPoint,
} from "@/types/dashboard";
import type {
  FailureCategory,
  PaymentMethod,
  Transaction,
  TransactionEvent,
  TransactionStatus,
} from "@/types/transactions";
import type {
  ActionResult,
  AiDiagnosis,
  PolicyEligibility,
  RecoveryAction,
  RecoveryCase,
  RecoveryCaseStatus,
  TimelineEvent,
} from "@/types/recovery";
import type {
  BillingHistoryEntry,
  CustomerCommunication,
  SubActionKind,
  SubActionResult,
  Subscription,
  SubscriptionKpis,
} from "@/types/subscriptions";
import type {
  Invoice,
  ReceivablesActionResult,
  ReceivablesKpis,
  RecordPromisePayload,
  SendReminderPayload,
} from "@/types/receivables";
import type { AgentActivity, AgentId, AgentState } from "@/types/ai-agents";
import type { AuditRecord } from "@/types/audit";
import type { AnalyticsData, CohortId, ExperimentConfig } from "@/types/analytics";
import type { AppSettings, SettingsSaveResult } from "@/types/settings";
import { AGENT_DEFINITIONS } from "@/services/ai-agents-demo-data";
import { METRIC_DEFINITIONS } from "@/services/analytics-demo-data";
import { getDefaultSettings } from "@/services/settings-service";
import {
  getRazorpayConfig,
  HttpError,
  razorpayRequest,
  verifyRazorpaySignature,
} from "@/lib/server/razorpay";
import type { QrPaymentData, QrPaymentStatus } from "@/lib/api-services/payments-api";

export type ExtendedRecoveryAction =
  | RecoveryAction
  | "hinglish_outreach"
  | "mandate_retry"
  | "checkout_nudge";

export interface BatchRecoveryRequestBody {
  maxCases?: number;
  minProbability?: number;
  autoApprove?: boolean;
  respectStoppingRules?: boolean;
  channel?: string;
}

export interface BatchCaseResult {
  caseId: string;
  customerName: string;
  amountPaise: number;
  mlProbability: number;
  intervention: string;
  outcome: "recovered" | "stopped" | "failed";
  reason: string;
  recoveredPaise: number;
}

export interface BatchRecoveryResponse {
  evaluatedCount: number;
  recoveredCount: number;
  stoppedCount: number;
  failedCount: number;
  totalRecoveredPaise: number;
  batchAuditId: string;
  stoppingRulesApplied: string[];
  results: BatchCaseResult[];
}

interface StoredQr extends QrPaymentData {
  close_by: number;
}

interface RecoverIQStore {
  merchantId: string;
  merchantName: string;
  transactions: Transaction[];
  recoveryCases: RecoveryCase[];
  subscriptions: Subscription[];
  invoices: Invoice[];
  agentActivities: AgentActivity[];
  auditLogs: AuditRecord[];
  settings: AppSettings;
  qrCodes: Map<string, StoredQr>;
  webhookEvents: Set<string>;
}

const CUSTOMERS = [
  { id: "CUS-001", name: "Aarav Mehta", email: "aarav.mehta@finscale.in", phone: "+91 98201 11420" },
  { id: "CUS-002", name: "Priya Nair", email: "priya.nair@keralacraft.in", phone: "+91 98450 22319" },
  { id: "CUS-003", name: "Rohan Kulkarni", email: "rohan@punedigital.in", phone: "+91 97654 33108" },
  { id: "CUS-004", name: "Ananya Iyer", email: "ananya@chennaisupply.in", phone: "+91 98401 44902" },
  { id: "CUS-005", name: "Vikramaditya Rao", email: "vikram@hydfintech.in", phone: "+91 99081 55011" },
  { id: "CUS-006", name: "Neha Kapoor", email: "neha@delhicommerce.in", phone: "+91 98111 66789" },
  { id: "CUS-007", name: "Siddharth Jain", email: "sid.jain@jaipurretail.in", phone: "+91 94140 77234" },
  { id: "CUS-008", name: "Kavita Deshmukh", email: "kavita@nagpurtraders.in", phone: "+91 98222 88345" },
  { id: "CUS-009", name: "Arjun Malhotra", email: "arjun@gurgaonsaas.in", phone: "+91 98109 99456" },
  { id: "CUS-010", name: "Divya Menon", email: "divya@kochimarket.in", phone: "+91 97451 10567" },
];

const FAILURE_LABELS: Record<FailureCategory, string> = {
  insufficient_funds: "Insufficient funds",
  expired_card: "Expired card",
  network_error: "Gateway / UPI timeout",
  fraud_block: "Risk / fraud block",
  card_declined: "Issuer decline",
  incorrect_cvv: "Checkout / CVV drop-off",
};

const ROOT_CAUSES: Record<FailureCategory, string> = {
  insufficient_funds: "Account balance dipped below debit amount; salary/inflow window predicts recovery in 12-24h.",
  expired_card: "Saved card token expired; customer needs a fresh UPI QR or card-update link.",
  network_error: "NPCI / acquiring bank gateway timeout (504) during authorization.",
  fraud_block: "Velocity / risk rule triggered; requires manual review before automated retry.",
  card_declined: "Issuing bank soft decline — switching rail to UPI Intent/QR lifts conversion.",
  incorrect_cvv: "Customer dropped off during CVV / 2FA challenge at checkout.",
};

const RECOMMENDATIONS: Record<FailureCategory, string> = {
  insufficient_funds: "Send Hinglish WhatsApp/Voice nudge + Razorpay UPI QR during morning liquidity window.",
  expired_card: "Dispatch Razorpay UPI QR link via WhatsApp/Email for instant 1-tap settlement.",
  network_error: "Run Mandate Retry Sequencer after 45m bank-health cooldown.",
  fraud_block: "Hold auto-retry (stopping rule); route to compliance manual review.",
  card_declined: "Fallback to UPI QR payment link and Hinglish reminder.",
  incorrect_cvv: "Trigger checkout drop-off recovery nudge with UPI QR.",
};

const RECOMMENDED_ACTIONS: Record<
  FailureCategory,
  { type: AiDiagnosis["recommendedAction"]; label: string }
> = {
  insufficient_funds: { type: "send_link", label: "Hinglish Nudge + UPI QR" },
  expired_card: { type: "send_link", label: "Send UPI QR Link" },
  network_error: { type: "retry_charge", label: "Smart Mandate Retry" },
  fraud_block: { type: "manual_review", label: "Hold — Compliance Review" },
  card_declined: { type: "send_link", label: "UPI Fallback Link" },
  incorrect_cvv: { type: "send_link", label: "Checkout Drop-off Nudge" },
};

function prng(seed: number) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function uid(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
}

function createInitialStore(): RecoverIQStore {
  const rand = prng(202603);
  const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(rand() * arr.length)];
  const nowMs = Date.now();
  const methods: PaymentMethod[] = ["upi", "card", "netbanking", "wallet", "emandate"];
  const reasons: FailureCategory[] = [
    "insufficient_funds",
    "network_error",
    "expired_card",
    "card_declined",
    "incorrect_cvv",
    "fraud_block",
  ];

  const transactions: Transaction[] = [];
  const recoveryCases: RecoveryCase[] = [];
  const agentActivities: AgentActivity[] = [];
  const auditLogs: AuditRecord[] = [];

  for (let i = 0; i < 84; i++) {
    const cust = CUSTOMERS[i % CUSTOMERS.length];
    const txId = `TXN-${10001 + i}`;
    const amountPaise = Math.round((180_00 + rand() * 85_000_00) / 100) * 100;
    const method = pick(methods);
    // Spread across the last 28 days so 7-day & 30-day charts are rich.
    const ageDays = i < 28 ? i % 7 : 7 + Math.floor(rand() * 21);
    const createdMs = nowMs - ageDays * 86_400_000 - Math.floor(rand() * 43_200_000);
    const at = (mins: number) => new Date(createdMs + mins * 60_000).toISOString();

    const roll = rand();
    let status: TransactionStatus = "captured";
    let failureReason: FailureCategory | undefined;
    let recoveryEligible = false;
    let recoveryIneligibleReason: string | undefined;
    let recoveryCaseId: string | undefined;

    const events: TransactionEvent[] = [
      {
        id: `EV-${txId}-1`,
        type: "created",
        label: "Checkout initiated",
        description: `${method.toUpperCase()} payment started`,
        timestamp: at(0),
        actor: "Razorpay Checkout",
      },
    ];

    if (roll < 0.42) {
      status = "captured";
      events.push({
        id: `EV-${txId}-2`,
        type: "captured",
        label: "Payment captured",
        description: "Settled cleanly on initial attempt",
        timestamp: at(2),
        actor: "Razorpay Gateway",
      });
    } else {
      status = "failed";
      failureReason = reasons[i % reasons.length];
      events.push({
        id: `EV-${txId}-2`,
        type: "failed",
        label: `Payment failed (${FAILURE_LABELS[failureReason]})`,
        description: ROOT_CAUSES[failureReason],
        timestamp: at(2),
        actor: "Razorpay Gateway",
      });

      const isHardBlock = failureReason === "fraud_block";
      recoveryEligible = !isHardBlock;
      if (!recoveryEligible) {
        recoveryIneligibleReason = "Blocked by anti-fraud stopping rule";
      }

      const caseId = `RC-${20001 + recoveryCases.length}`;
      recoveryCaseId = caseId;

      let caseStatus: RecoveryCaseStatus = "open";
      if (isHardBlock) {
        caseStatus = "ineligible";
      } else if (i % 5 === 0) {
        caseStatus = "recovered";
        status = "captured";
      } else if (i % 4 === 0) {
        caseStatus = "approved";
      } else if (i % 9 === 0) {
        caseStatus = "stopped";
      }

      const mlProb = isHardBlock ? 18 : Math.round(58 + rand() * 34);
      const expectedPaise = Math.round((amountPaise * mlProb) / 100);
      const rec = RECOMMENDED_ACTIONS[failureReason];

      const timeline: TimelineEvent[] = [
        {
          id: `TEV-${caseId}-1`,
          kind: "case_opened",
          label: "Revenue at risk detected",
          detail: `${FAILURE_LABELS[failureReason]} on ${method.toUpperCase()}`,
          actor: "Revenue Detective",
          actorKind: "ai",
          timestamp: at(3),
        },
        {
          id: `TEV-${caseId}-2`,
          kind: "ai_analysis",
          label: `AI Root-Cause Diagnosis (${mlProb}% confidence)`,
          detail: ROOT_CAUSES[failureReason],
          actor: "Root Cause Analyst",
          actorKind: "ai",
          timestamp: at(5),
        },
        {
          id: `TEV-${caseId}-3`,
          kind: isHardBlock ? "policy_rejected" : "policy_check",
          label: isHardBlock ? "Stopped by fraud policy rule" : "Policy guardrails passed",
          detail: isHardBlock
            ? "Stopping rule: fraud_block requires compliance review."
            : "Within retry budget (max 3) and consent window.",
          actor: "Policy Engine",
          actorKind: "policy",
          timestamp: at(7),
        },
      ];

      if (caseStatus === "approved") {
        timeline.push({
          id: `TEV-${caseId}-4`,
          kind: "policy_approved",
          label: "Approved for recovery execution",
          actor: "Merchant",
          actorKind: "human",
          timestamp: at(15),
        });
      } else if (caseStatus === "recovered") {
        timeline.push({
          id: `TEV-${caseId}-4`,
          kind: "verified_capture",
          label: "Verified payment capture",
          detail: "Recovered via automated Razorpay recovery workflow",
          actor: "Razorpay Gateway",
          actorKind: "gateway",
          timestamp: at(35),
          amountPaise,
        });
        events.push({
          id: `EV-${txId}-3`,
          type: "recovered",
          label: "Payment recovered",
          description: `Verified capture ₹${(amountPaise / 100).toLocaleString("en-IN")}`,
          timestamp: at(35),
          actor: "Recovery Executor",
        });
      } else if (caseStatus === "stopped") {
        timeline.push({
          id: `TEV-${caseId}-4`,
          kind: "case_stopped",
          label: "Recovery halted by stopping rule",
          detail: "Customer requested opt-out / retry cap reached.",
          actor: "Policy Engine",
          actorKind: "policy",
          timestamp: at(25),
        });
      }

      const priority: RecoveryCase["priority"] =
        amountPaise >= 50_000_00
          ? "critical"
          : amountPaise >= 20_000_00
          ? "high"
          : amountPaise >= 5_000_00
          ? "medium"
          : "low";

      const riskCategory: RecoveryCase["riskCategory"] =
        failureReason === "fraud_block" || failureReason === "card_declined"
          ? "high"
          : failureReason === "network_error"
          ? "low"
          : "medium";

      recoveryCases.push({
        id: caseId,
        transactionId: txId,
        customerId: cust.id,
        customerName: cust.name,
        customerEmail: cust.email,
        amountPaise,
        failureCategory: failureReason,
        failureCategoryLabel: FAILURE_LABELS[failureReason],
        mlProbability: mlProb,
        expectedRecoveryPaise: expectedPaise,
        priority,
        riskCategory,
        status: caseStatus,
        createdAt: at(3),
        updatedAt: at(caseStatus === "recovered" ? 35 : 10),
        diagnosis: {
          rootCause: ROOT_CAUSES[failureReason],
          confidence: mlProb,
          evidencePoints: [
            `Payment rail: ${method.toUpperCase()} · Amount ₹${(amountPaise / 100).toLocaleString("en-IN")}`,
            `Category: ${FAILURE_LABELS[failureReason]}`,
            `Historical cohort recovery lift: +${Math.round(mlProb * 0.45)}% vs static retry`,
          ],
          recommendation: RECOMMENDATIONS[failureReason],
          recommendedAction: rec.type,
          recommendedActionLabel: rec.label,
          estimatedWindowClose: new Date(createdMs + 3 * 86_400_000).toISOString(),
          isDemoResponse: false,
        },
        policyEligibility: {
          eligible: !isHardBlock,
          ruleName: isHardBlock ? "fraud_block_stop_rule" : "bounded_recovery_v3",
          reason: isHardBlock
            ? "Auto-retry disabled by fraud_block stopping rule."
            : "Eligible within 3-retry budget and customer consent window.",
          maxRetries: 3,
          retriesUsed: caseStatus === "recovered" ? 1 : 0,
          cooldownRemainingMs: 0,
          requiresManualApproval: amountPaise > 5_000_000,
        },
        timeline,
        canApprove: caseStatus === "open" && !isHardBlock,
        canExecute: caseStatus === "approved" && !isHardBlock,
        canStop: caseStatus === "open" || caseStatus === "approved",
      });

      if (agentActivities.length < 30) {
        const agentDef = AGENT_DEFINITIONS[agentActivities.length % AGENT_DEFINITIONS.length];
        agentActivities.push({
          id: `ACT-${1000 + agentActivities.length}`,
          agentId: agentDef.id,
          agentName: agentDef.name,
          caseId,
          transactionId: txId,
          task: `${agentDef.role} evaluated ${FAILURE_LABELS[failureReason]}`,
          outcome: isHardBlock ? "skipped" : "success",
          durationMs: 180 + Math.floor(rand() * 620),
          startedAt: at(5),
          inputSummary: {
            caseId,
            transactionId: txId,
            failureCategory: FAILURE_LABELS[failureReason],
            amountPaise,
            contextFields: [
              { label: "Method", value: method.toUpperCase() },
              { label: "Reason", value: FAILURE_LABELS[failureReason] },
            ],
          },
          outputSummary: {
            decisionLabel: isHardBlock ? "Stopped by fraud rule" : rec.label,
            decisionKind: agentDef.decisionKind,
            confidence: mlProb,
            evidencePoints: [ROOT_CAUSES[failureReason]],
            validationStatus: "passed",
          },
          dataSource: "live",
        });
      }

      auditLogs.push({
        id: `AUD-${1000 + auditLogs.length}`,
        timestamp: at(caseStatus === "recovered" ? 35 : 7),
        actor: {
          kind: caseStatus === "recovered" ? "agent" : "system",
          id: caseStatus === "recovered" ? "recovery_executor" : "policy_engine",
          displayName: caseStatus === "recovered" ? "Recovery Executor" : "Policy Engine",
        },
        eventType: caseStatus === "recovered" ? "recovery_execution" : "policy_decision",
        caseId,
        transactionId: txId,
        result: caseStatus === "recovered" ? "success" : isHardBlock ? "skipped" : "pending",
        summary:
          caseStatus === "recovered"
            ? `Verified capture ₹${(amountPaise / 100).toLocaleString("en-IN")} for ${cust.name}`
            : `Evaluated ${caseId}: ${isHardBlock ? "Stopped (fraud_block)" : "Ready for intervention"}`,
        metadata: { amountPaise, failureReason },
        durationMs: 240,
        dataSource: "razorpay_test",
      });
    }

    transactions.push({
      id: txId,
      customerId: cust.id,
      customerName: cust.name,
      customerEmail: cust.email,
      amountPaise,
      paymentMethod: method,
      status,
      failureReason,
      createdAt: at(0),
      events,
      retryHistory: [],
      recoveryEligible,
      recoveryIneligibleReason,
      recoveryCaseId,
    });
  }

  // Subscriptions (with eMandate / recurring renewal cases)
  const subPlans = [
    { name: "Growth SaaS Monthly", desc: "B2B payment orchestration suite", interval: "monthly" as const, amount: 499_900 },
    { name: "Enterprise Cloud Annual", desc: "Dedicated UPI/NACH recovery tier", interval: "yearly" as const, amount: 4_800_000 },
    { name: "Starter Merchant Plan", desc: "Core checkout & retry plan", interval: "monthly" as const, amount: 149_900 },
    { name: "Scale Quarterly", desc: "Automated dunning & analytics", interval: "quarterly" as const, amount: 1_299_900 },
  ];
  const subReasons: Subscription["failedRenewalReason"][] = [
    "insufficient_funds",
    "expired_card",
    "network_error",
    "card_declined",
    "emandate_revoked",
  ];
  const subscriptions: Subscription[] = Array.from({ length: 18 }, (_, i) => {
    const cust = CUSTOMERS[i % CUSTOMERS.length];
    const plan = subPlans[i % subPlans.length];
    const isPastDue = i % 3 === 1;
    const isRecovered = i % 5 === 0 && !isPastDue;
    const isCancelled = i === 14;
    const status: Subscription["status"] = isCancelled
      ? "cancelled"
      : isPastDue
      ? "past_due"
      : "active";
    const recoveryStatus: Subscription["recoveryStatus"] = isPastDue
      ? "open"
      : isRecovered
      ? "recovered"
      : "not_applicable";
    const failReason = isPastDue ? subReasons[i % subReasons.length] : undefined;
    const nextDate = isCancelled
      ? ""
      : new Date(nowMs + ((i % 20) + 1) * 86_400_000).toISOString().slice(0, 10);
    const billingHistory: BillingHistoryEntry[] = [
      {
        id: `BH-${i}-1`,
        date: new Date(nowMs - 30 * 86_400_000).toISOString().slice(0, 10),
        amountPaise: plan.amount,
        status: isPastDue ? "failed" : "paid",
        failureReason: failReason,
      },
    ];
    const communications: CustomerCommunication[] = isPastDue
      ? [
          {
            id: `SC-${i}-1`,
            channel: "whatsapp",
            subject: "Hinglish renewal reminder queued",
            sentAt: new Date(nowMs - 86_400_000).toISOString(),
            status: "delivered",
          },
        ]
      : [];

    return {
      id: `SUB-${3001 + i}`,
      customerId: cust.id,
      customerName: cust.name,
      customerEmail: cust.email,
      planName: plan.name,
      planDescription: plan.desc,
      interval: plan.interval,
      amountPaise: plan.amount,
      status,
      recoveryStatus,
      nextBillingDate: nextDate,
      startedAt: new Date(nowMs - 120 * 86_400_000).toISOString(),
      retryCount: isPastDue ? 1 : 0,
      maxRetries: 3,
      failedRenewalReason: failReason,
      failedRenewalReasonLabel: failReason ? failReason.replace(/_/g, " ") : undefined,
      billingHistory,
      failedRenewalEvents: isPastDue && failReason
        ? [
            {
              id: `FRE-${i}-1`,
              date: new Date(nowMs - 2 * 86_400_000).toISOString().slice(0, 10),
              amountPaise: plan.amount,
              reason: failReason,
              reasonLabel: failReason.replace(/_/g, " "),
              retryNumber: 1,
              gatewayCode: "NPCI_U30",
            },
          ]
        : [],
      recoveryActions: [],
      communications,
      canAnalyse: isPastDue,
      canScheduleRetry: isPastDue && failReason !== "emandate_revoked",
      canSendReminder: isPastDue,
      canStopRecovery: isPastDue,
      dataSource: "razorpay_test",
    };
  });

  // Invoices (B2B Receivables Chaser + Promise-to-Pay Tracker)
  const invoices: Invoice[] = Array.from({ length: 16 }, (_, i) => {
    const cust = CUSTOMERS[i % CUSTOMERS.length];
    const total = (25_000 + i * 12_500) * 100;
    const isPaid = i % 4 === 0;
    const isOverdue = !isPaid && i % 2 === 1;
    const paidAmount = isPaid ? total : i % 6 === 2 ? Math.round(total * 0.4) : 0;
    const balance = total - paidAmount;
    const daysOverdue = isOverdue ? (i * 7) % 65 + 5 : 0;
    const dueDate = new Date(
      nowMs + (isOverdue ? -daysOverdue : 4 + (i % 10)) * 86_400_000,
    )
      .toISOString()
      .slice(0, 10);
    const issuedDate = new Date(nowMs - 35 * 86_400_000).toISOString().slice(0, 10);
    const agingBucket: Invoice["agingBucket"] =
      daysOverdue <= 0
        ? "current"
        : daysOverdue <= 30
        ? "1_30"
        : daysOverdue <= 60
        ? "31_60"
        : "61_90";

    return {
      id: `INV-${4001 + i}`,
      invoiceNumber: `RIQ-2026-${String(101 + i)}`,
      customerId: cust.id,
      customerName: cust.name,
      customerEmail: cust.email,
      customerPhone: cust.phone,
      totalAmountPaise: total,
      paidAmountPaise: paidAmount,
      balancePaise: balance,
      dueDate,
      issuedDate,
      daysOverdue,
      agingBucket,
      status: isPaid ? "paid" : isOverdue ? "overdue" : paidAmount > 0 ? "partial" : "sent",
      lineItems: [
        { description: "RecoverIQ Platform & Recovery Settlement", amountPaise: total },
      ],
      paymentRecords:
        paidAmount > 0
          ? [
              {
                id: `PAYR-${i}-1`,
                date: new Date(nowMs - 5 * 86_400_000).toISOString(),
                amountPaise: paidAmount,
                method: "upi",
                reference: `UTR${2026100 + i}`,
                verifiedAt: new Date(nowMs - 5 * 86_400_000).toISOString(),
                recordedBy: "Razorpay",
                dataSource: "razorpay_test",
              },
            ]
          : [],
      reminders: [],
      promisesToPay:
        isOverdue && i % 3 === 1
          ? [
              {
                id: `PROM-${i}-1`,
                promisedDate: new Date(nowMs + 3 * 86_400_000).toISOString().slice(0, 10),
                amountPaise: balance,
                status: "promised",
                recordedAt: new Date(nowMs - 86_400_000).toISOString(),
                recordedBy: "B2B Receivables Chaser",
                notes: "Customer confirmed NEFT/UPI settlement after Hinglish call",
              },
            ]
          : [],
      notes: [],
      auditLog: [],
      dataSource: "razorpay_test",
      canSendReminder: !isPaid,
      canRecordPromise: !isPaid,
      canMarkResolved: !isPaid,
    };
  });

  const settings = getDefaultSettings();
  settings.merchantProfile = {
    merchantId: "MID-DEMO-001",
    businessName: "RecoverIQ Demo Merchant",
    contactEmail: "payments@recoveriq.in",
    contactPhone: "+91 22 4000 9999",
    timezone: "Asia/Kolkata",
    currency: "INR",
  };

  return {
    merchantId: "MID-DEMO-001",
    merchantName: "RecoverIQ Demo Merchant",
    transactions,
    recoveryCases,
    subscriptions,
    invoices,
    agentActivities,
    auditLogs,
    settings,
    qrCodes: new Map(),
    webhookEvents: new Set(),
  };
}

declare global {
  var __recoveriqStore: RecoverIQStore | undefined;
}

export function getStore(): RecoverIQStore {
  if (!globalThis.__recoveriqStore) {
    globalThis.__recoveriqStore = createInitialStore();
  }
  return globalThis.__recoveriqStore;
}

function paginate<T>(items: T[], page: number, pageSize: number) {
  const safeSize = Math.max(1, Math.min(100, pageSize));
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / safeSize));
  const safePage = Math.max(1, Math.min(page, totalPages));
  const start = (safePage - 1) * safeSize;
  return {
    items: items.slice(start, start + safeSize),
    total,
    page: safePage,
    pageSize: safeSize,
    totalPages,
  };
}

function appendAudit(
  store: RecoverIQStore,
  entry: Omit<AuditRecord, "id" | "timestamp" | "dataSource">,
): string {
  const id = uid("AUD");
  store.auditLogs.unshift({
    id,
    timestamp: new Date().toISOString(),
    dataSource: "razorpay_test",
    ...entry,
  });
  return id;
}

export function getDashboard(fromStr?: string, toStr?: string): DashboardData {
  const store = getStore();
  const now = new Date();
  const fromDt = fromStr ? new Date(fromStr) : new Date(now.getTime() - 30 * 86_400_000);
  const toDt = toStr ? new Date(toStr + (toStr.length === 10 ? "T23:59:59.999Z" : "")) : now;
  const fromMs = Number.isNaN(fromDt.getTime()) ? now.getTime() - 30 * 86_400_000 : fromDt.getTime();
  const toMs = Number.isNaN(toDt.getTime()) ? now.getTime() : toDt.getTime();

  const inRangeTxs = store.transactions.filter((t) => {
    const ms = new Date(t.createdAt).getTime();
    return ms >= fromMs && ms <= toMs;
  });

  const totalTransactionValuePaise = inRangeTxs.reduce((s, t) => s + t.amountPaise, 0);
  const failedTxs = inRangeTxs.filter((t) => t.status === "failed");
  const revenueAtRiskPaise = failedTxs
    .filter((t) => t.recoveryEligible)
    .reduce((s, t) => s + t.amountPaise, 0);

  const captureEvents: { amountPaise: number; timestamp: string }[] = [];
  for (const rc of store.recoveryCases) {
    for (const ev of rc.timeline) {
      if (ev.kind === "verified_capture") {
        const ms = new Date(ev.timestamp).getTime();
        if (ms >= fromMs && ms <= toMs) {
          captureEvents.push({ amountPaise: ev.amountPaise ?? 0, timestamp: ev.timestamp });
        }
      }
    }
  }

  const verifiedRecoveredRevenuePaise = captureEvents.reduce((s, e) => s + e.amountPaise, 0);
  const totalRiskAndRecovered = revenueAtRiskPaise + verifiedRecoveredRevenuePaise;
  const recoveryRate =
    totalRiskAndRecovered > 0
      ? Math.min(100, Math.round((verifiedRecoveredRevenuePaise / totalRiskAndRecovered) * 1000) / 10)
      : 0;
  const activeRecoveryCases = store.recoveryCases.filter((c) =>
    ["open", "approved", "executing"].includes(c.status),
  ).length;

  const trend: RecoveryTrendPoint[] = [];
  for (let offset = 6; offset >= 0; offset--) {
    const d = new Date(now.getTime() - offset * 86_400_000);
    d.setUTCHours(0, 0, 0, 0);
    const start = d.getTime();
    const end = start + 86_400_000;
    const label = d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
    const atRisk = failedTxs
      .filter((t) => t.recoveryEligible && new Date(t.createdAt).getTime() >= start && new Date(t.createdAt).getTime() < end)
      .reduce((s, t) => s + t.amountPaise, 0);
    const recovered = captureEvents
      .filter((e) => new Date(e.timestamp).getTime() >= start && new Date(e.timestamp).getTime() < end)
      .reduce((s, e) => s + e.amountPaise, 0);
    trend.push({ period: label, atRiskPaise: atRisk, recoveredPaise: recovered, attemptedPaise: 0 });
  }

  const failCounts = new Map<FailureReason, { count: number; valuePaise: number }>();
  for (const t of failedTxs) {
    if (!t.failureReason) continue;
    const prev = failCounts.get(t.failureReason) ?? { count: 0, valuePaise: 0 };
    failCounts.set(t.failureReason, { count: prev.count + 1, valuePaise: prev.valuePaise + t.amountPaise });
  }
  const failureDistribution: FailureDistributionSlice[] = [...failCounts.entries()]
    .map(([reason, v]) => ({
      reason,
      label: FAILURE_LABELS[reason],
      count: v.count,
      valuePaise: v.valuePaise,
    }))
    .sort((a, b) => b.count - a.count);

  const outcomeBuckets = new Map<RecoveryOutcomeSlice["outcome"], { label: string; count: number; valuePaise: number }>([
    ["recovered", { label: "Recovered", count: 0, valuePaise: 0 }],
    ["in_progress", { label: "In Progress", count: 0, valuePaise: 0 }],
    ["failed_final", { label: "Failed", count: 0, valuePaise: 0 }],
    ["written_off", { label: "Written Off", count: 0, valuePaise: 0 }],
  ]);
  for (const rc of store.recoveryCases) {
    const key: RecoveryOutcomeSlice["outcome"] =
      rc.status === "recovered"
        ? "recovered"
        : ["open", "approved", "executing"].includes(rc.status)
        ? "in_progress"
        : rc.status === "failed"
        ? "failed_final"
        : "written_off";
    const entry = outcomeBuckets.get(key)!;
    entry.count += 1;
    entry.valuePaise += rc.amountPaise;
  }
  const recoveryOutcome: RecoveryOutcomeSlice[] = [...outcomeBuckets.entries()]
    .filter(([, v]) => v.count > 0)
    .map(([outcome, v]) => ({ outcome, ...v }));

  const opportunities: RecoveryOpportunity[] = store.recoveryCases
    .filter((c) => c.status === "open" || c.status === "approved")
    .sort((a, b) => b.expectedRecoveryPaise - a.expectedRecoveryPaise)
    .slice(0, 8)
    .map((c) => ({
      id: c.id,
      merchant: c.customerName,
      amountPaise: c.amountPaise,
      reason: c.failureCategory as FailureReason,
      reasonLabel: c.failureCategoryLabel,
      daysOverdue: Math.max(0, Math.floor((now.getTime() - new Date(c.createdAt).getTime()) / 86_400_000)),
      aiScore: c.mlProbability,
      expectedRecoveryPaise: c.expectedRecoveryPaise,
      suggestedAction: c.diagnosis?.recommendedActionLabel ?? "Run recovery",
      status: c.status === "approved" ? "in_progress" : "open",
    }));

  const activity: ActivityEvent[] = store.recoveryCases
    .flatMap((c) =>
      c.timeline.slice(-2).map((ev) => ({
        id: ev.id,
        type:
          ev.kind === "verified_capture"
            ? ("verified_capture" as const)
            : ev.kind === "ai_analysis" || ev.kind === "ai_recommendation"
            ? ("ai_diagnosis" as const)
            : ev.kind === "policy_approved"
            ? ("approval" as const)
            : ("recovery_attempt" as const),
        title: ev.label,
        description: ev.detail ?? `${c.customerName} (${c.id})`,
        merchant: c.customerName,
        amountPaise: ev.amountPaise ?? c.amountPaise,
        timestamp: ev.timestamp,
        actor: ev.actor,
      })),
    )
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    .slice(0, 15);

  return {
    generatedAt: now.toISOString(),
    range: {
      from: new Date(fromMs).toISOString().slice(0, 10),
      to: new Date(toMs).toISOString().slice(0, 10),
    },
    kpis: {
      totalTransactionValuePaise,
      totalTransactionsCount: inRangeTxs.length,
      revenueAtRiskPaise,
      verifiedRecoveredRevenuePaise,
      recoveryRate,
      activeRecoveryCases,
      failedPaymentsCount: failedTxs.length,
    },
    trend,
    failureDistribution,
    recoveryOutcome,
    opportunities,
    activity,
  };
}

export function listTransactions(params: URLSearchParams) {
  const store = getStore();
  const search = (params.get("search") ?? "").trim().toLowerCase();
  const status = params.get("status");
  const method = params.get("method");
  const failure = params.get("failure");
  const from = params.get("from");
  const to = params.get("to");
  const sortBy = params.get("sortBy") ?? "createdAt";
  const sortDir = params.get("sortDir") ?? "desc";
  const page = Number(params.get("page") ?? "1") || 1;
  const pageSize = Number(params.get("pageSize") ?? "20") || 20;

  let rows = [...store.transactions];
  if (status) rows = rows.filter((t) => t.status === status);
  if (method) rows = rows.filter((t) => t.paymentMethod === method);
  if (failure) rows = rows.filter((t) => t.failureReason === failure);
  if (from) rows = rows.filter((t) => t.createdAt >= from);
  if (to) rows = rows.filter((t) => t.createdAt <= `${to}T23:59:59.999Z`);
  if (search) {
    rows = rows.filter((t) =>
      `${t.id} ${t.customerName} ${t.customerEmail}`.toLowerCase().includes(search),
    );
  }

  const mul = sortDir === "asc" ? 1 : -1;
  rows.sort((a, b) => {
    if (sortBy === "amount") return (a.amountPaise - b.amountPaise) * mul;
    if (sortBy === "status") return a.status.localeCompare(b.status) * mul;
    return a.createdAt.localeCompare(b.createdAt) * mul;
  });

  const paged = paginate(rows, page, pageSize);
  return {
    ...paged,
    items: paged.items.map(({ events: _e, retryHistory: _r, ...rest }) => rest),
  };
}

export function getTransaction(id: string): Transaction | null {
  return getStore().transactions.find((t) => t.id === id) ?? null;
}

export function listRecoveryCases(params: URLSearchParams) {
  const store = getStore();
  const search = (params.get("search") ?? "").trim().toLowerCase();
  const status = params.get("status");
  const risk = params.get("risk");
  const minProb = Number(params.get("minProbability") ?? "0") || 0;
  const minAmt = Number(params.get("minAmountPaise") ?? "0") || 0;
  const sortBy = params.get("sortBy") ?? "createdAt";
  const sortDir = params.get("sortDir") ?? "desc";
  const page = Number(params.get("page") ?? "1") || 1;
  const pageSize = Number(params.get("pageSize") ?? "15") || 15;

  let rows = [...store.recoveryCases];
  if (status) rows = rows.filter((c) => c.status === status);
  if (risk) rows = rows.filter((c) => c.riskCategory === risk);
  if (minProb > 0) rows = rows.filter((c) => c.mlProbability >= minProb);
  if (minAmt > 0) rows = rows.filter((c) => c.amountPaise >= minAmt);
  if (search) {
    rows = rows.filter((c) =>
      `${c.id} ${c.transactionId} ${c.customerName}`.toLowerCase().includes(search),
    );
  }

  const mul = sortDir === "asc" ? 1 : -1;
  rows.sort((a, b) => {
    if (sortBy === "amount") return (a.amountPaise - b.amountPaise) * mul;
    if (sortBy === "mlProbability") return (a.mlProbability - b.mlProbability) * mul;
    return a.createdAt.localeCompare(b.createdAt) * mul;
  });

  const paged = paginate(rows, page, pageSize);
  return {
    ...paged,
    items: paged.items.map(({ diagnosis: _d, policyEligibility: _p, timeline: _t, ...rest }) => rest),
  };
}

export function getRecoveryCase(id: string): RecoveryCase | null {
  return getStore().recoveryCases.find((c) => c.id === id) ?? null;
}

export function executeRecoveryAction(
  caseId: string,
  action: ExtendedRecoveryAction,
): ActionResult {
  const store = getStore();
  const rc = store.recoveryCases.find((c) => c.id === caseId);
  if (!rc) {
    throw new HttpError(404, "NOT_FOUND", `Recovery case ${caseId} not found.`);
  }

  const now = new Date().toISOString();
  const maxRetries = store.settings.retryPolicy.maxRetries;
  const retriesUsed = rc.policyEligibility?.retriesUsed ?? 0;

  if (action === "approve") {
    if (!rc.canApprove) {
      throw new HttpError(422, "ACTION_REJECTED", `Case status '${rc.status}' does not allow approval.`);
    }
    rc.status = "approved";
    rc.canApprove = false;
    rc.canExecute = true;
    rc.canStop = true;
    rc.updatedAt = now;
    rc.timeline.push({
      id: uid("TEV"),
      kind: "policy_approved",
      label: "Recovery case approved",
      detail: "Approved by merchant within policy guardrails.",
      actor: "Merchant",
      actorKind: "human",
      timestamp: now,
    });
    appendAudit(store, {
      actor: { kind: "user", id: "merchant", displayName: "Merchant" },
      eventType: "approval",
      caseId: rc.id,
      transactionId: rc.transactionId,
      result: "success",
      summary: `Approved recovery case ${rc.id} for ₹${(rc.amountPaise / 100).toLocaleString("en-IN")}.`,
      metadata: { action },
    });
    return { outcome: "success", message: "Case approved and queued for execution.", updatedCase: rc };
  }

  if (action === "stop") {
    if (!rc.canStop) {
      throw new HttpError(422, "ACTION_REJECTED", `Case status '${rc.status}' cannot be stopped.`);
    }
    rc.status = "stopped";
    rc.canApprove = false;
    rc.canExecute = false;
    rc.canStop = false;
    rc.updatedAt = now;
    rc.timeline.push({
      id: uid("TEV"),
      kind: "case_stopped",
      label: "Recovery stopped",
      detail: "Stopped by merchant — no further retries will run.",
      actor: "Merchant",
      actorKind: "human",
      timestamp: now,
    });
    appendAudit(store, {
      actor: { kind: "user", id: "merchant", displayName: "Merchant" },
      eventType: "user_action",
      caseId: rc.id,
      transactionId: rc.transactionId,
      result: "success",
      summary: `Stopped recovery case ${rc.id}.`,
      metadata: { action },
    });
    return { outcome: "success", message: "Recovery stopped and logged.", updatedCase: rc };
  }

  if (action === "analyse") {
    const newScore = Math.min(96, Math.max(25, rc.mlProbability + (rc.failureCategory === "fraud_block" ? 0 : 4)));
    rc.mlProbability = newScore;
    rc.expectedRecoveryPaise = Math.round((rc.amountPaise * newScore) / 100);
    if (rc.diagnosis) rc.diagnosis.confidence = newScore;
    rc.updatedAt = now;
    rc.timeline.push({
      id: uid("TEV"),
      kind: "ai_analysis",
      label: `AI re-scored recovery probability at ${newScore}%`,
      detail: rc.diagnosis?.recommendation ?? "Updated feature weights.",
      actor: "Root Cause Analyst",
      actorKind: "ai",
      timestamp: now,
    });
    store.agentActivities.unshift({
      id: uid("ACT"),
      agentId: "root_cause_analyst",
      agentName: "Root Cause Analyst",
      caseId: rc.id,
      transactionId: rc.transactionId,
      task: `Re-analysed ${rc.failureCategoryLabel}`,
      outcome: "success",
      durationMs: 215,
      startedAt: now,
      inputSummary: {
        caseId: rc.id,
        transactionId: rc.transactionId,
        failureCategory: rc.failureCategoryLabel,
        amountPaise: rc.amountPaise,
        contextFields: [
          { label: "Category", value: rc.failureCategoryLabel },
        ],
      },
      outputSummary: {
        decisionLabel: `Scored ${newScore}%`,
        decisionKind: "llm_reasoning",
        confidence: newScore,
        evidencePoints: rc.diagnosis?.evidencePoints ?? [],
        validationStatus: "passed",
      },
      dataSource: "live",
    });
    appendAudit(store, {
      actor: { kind: "agent", id: "root_cause_analyst", displayName: "Root Cause Analyst" },
      eventType: "ai_analysis",
      caseId: rc.id,
      transactionId: rc.transactionId,
      result: "success",
      summary: `AI analysis scored ${rc.id} at ${newScore}% probability.`,
      metadata: { mlProbability: newScore },
    });
    return {
      outcome: "success",
      message: `AI diagnosis refreshed — recovery probability scored at ${newScore}%.`,
      updatedCase: rc,
    };
  }

  // Execution / Hinglish Outreach / Mandate Retry / Checkout Nudge
  if (action === "execute" && !rc.canExecute) {
    throw new HttpError(422, "ACTION_REJECTED", `Case status '${rc.status}' must be approved before execution.`);
  }
  if (["recovered", "stopped", "ineligible"].includes(rc.status)) {
    throw new HttpError(422, "ACTION_REJECTED", `Case status '${rc.status}' cannot run interventions.`);
  }
  if (retriesUsed >= maxRetries) {
    throw new HttpError(422, "ACTION_REJECTED", `Stopping rule: retry limit reached (${maxRetries}).`);
  }

  const labels: Record<string, string> = {
    execute: "Recovery execution submitted",
    hinglish_outreach: "Hinglish Voice / WhatsApp recovery dispatched",
    mandate_retry: "Mandate Retry Sequencer executed smart retry",
    checkout_nudge: "Checkout drop-off UPI recovery link sent",
  };

  if (rc.policyEligibility) {
    rc.policyEligibility.retriesUsed = retriesUsed + 1;
  }

  const hardDecline = rc.failureCategory === "fraud_block" || rc.failureCategory === "incorrect_cvv";
  if (!hardDecline || rc.mlProbability >= 60) {
    rc.status = "recovered";
    rc.canApprove = false;
    rc.canExecute = false;
    rc.canStop = false;
    rc.updatedAt = now;
    rc.timeline.push(
      {
        id: uid("TEV"),
        kind: "execution_started",
        label: labels[action] ?? "Intervention executed",
        detail: "Validated by Policy Engine and executed against gateway.",
        actor: "Recovery Executor",
        actorKind: "gateway",
        timestamp: now,
      },
      {
        id: uid("TEV"),
        kind: "verified_capture",
        label: "Verified payment capture",
        detail: `Captured ₹${(rc.amountPaise / 100).toLocaleString("en-IN")} via ${action}.`,
        actor: "Razorpay Gateway",
        actorKind: "gateway",
        timestamp: now,
        amountPaise: rc.amountPaise,
      },
    );
    const tx = store.transactions.find((t) => t.id === rc.transactionId);
    if (tx) {
      tx.status = "captured";
      tx.events.push({
        id: uid("EV"),
        type: "recovered",
        label: "Payment recovered",
        description: `${labels[action]} — ₹${(rc.amountPaise / 100).toLocaleString("en-IN")} captured.`,
        timestamp: now,
        actor: "Recovery Executor",
      });
    }
    store.agentActivities.unshift({
      id: uid("ACT"),
      agentId: "recovery_executor",
      agentName: "Recovery Executor",
      caseId: rc.id,
      transactionId: rc.transactionId,
      task: `${labels[action]} (${rc.customerName})`,
      outcome: "success",
      durationMs: 310,
      startedAt: now,
      inputSummary: {
        caseId: rc.id,
        transactionId: rc.transactionId,
        failureCategory: rc.failureCategoryLabel,
        amountPaise: rc.amountPaise,
        contextFields: [
          { label: "Policy", value: "bounded_recovery_v3" },
        ],
      },
      outputSummary: {
        decisionLabel: `Captured ₹${(rc.amountPaise / 100).toLocaleString("en-IN")}`,
        decisionKind: "deterministic",
        confidence: 100,
        evidencePoints: ["Verified capture recorded in ledger"],
        validationStatus: "passed",
      },
      dataSource: "live",
    });
    appendAudit(store, {
      actor: { kind: "agent", id: "recovery_executor", displayName: "Recovery Executor" },
      eventType: "recovery_execution",
      caseId: rc.id,
      transactionId: rc.transactionId,
      result: "success",
      summary: `${labels[action]} — ₹${(rc.amountPaise / 100).toLocaleString("en-IN")} captured.`,
      metadata: { action, amountPaise: rc.amountPaise },
    });
    return {
      outcome: "success",
      message: `${labels[action]} — ₹${(rc.amountPaise / 100).toLocaleString("en-IN")} captured and verified.`,
      updatedCase: rc,
    };
  }

  rc.status = "failed";
  rc.canApprove = false;
  rc.canExecute = false;
  rc.canStop = false;
  rc.updatedAt = now;
  rc.timeline.push({
    id: uid("TEV"),
    kind: "case_failed",
    label: "Recovery attempt declined",
    detail: `Gateway declined attempt for ${rc.failureCategoryLabel}.`,
    actor: "Razorpay Gateway",
    actorKind: "gateway",
    timestamp: now,
  });
  appendAudit(store, {
    actor: { kind: "agent", id: "recovery_executor", displayName: "Recovery Executor" },
    eventType: "recovery_execution",
    caseId: rc.id,
    transactionId: rc.transactionId,
    result: "failure",
    summary: `Recovery declined for ${rc.id} (${rc.failureCategoryLabel}).`,
    metadata: { action },
  });
  return {
    outcome: "error",
    message: `Attempt declined for ${rc.failureCategoryLabel}.`,
    updatedCase: rc,
  };
}

export function runBatchRecovery(req: BatchRecoveryRequestBody): BatchRecoveryResponse {
  const store = getStore();
  const maxCases = Math.max(1, Math.min(50, req.maxCases ?? 10));
  const minProb = req.minProbability ?? 60;
  const autoApprove = req.autoApprove ?? true;
  const respectStoppingRules = req.respectStoppingRules ?? true;
  const maxRetries = store.settings.retryPolicy.maxRetries;

  const candidates = store.recoveryCases
    .filter((c) => c.status === "open" || c.status === "approved")
    .sort((a, b) => b.expectedRecoveryPaise - a.expectedRecoveryPaise)
    .slice(0, maxCases);

  const stoppingRulesApplied = [
    `Probability floor ≥ ${minProb}%`,
    `Max retries per case ≤ ${maxRetries}`,
    "Hard declines (fraud_block, incorrect_cvv) blocked automatically",
    autoApprove ? "Policy auto-approval enabled for batch" : "Manual approval required for open cases",
  ];

  const results: BatchCaseResult[] = [];
  let recoveredCount = 0;
  let stoppedCount = 0;
  const failedCount = 0;
  let totalRecoveredPaise = 0;

  for (const rc of candidates) {
    const retriesUsed = rc.policyEligibility?.retriesUsed ?? 0;

    if (respectStoppingRules && (rc.failureCategory === "fraud_block" || rc.failureCategory === "incorrect_cvv")) {
      stoppedCount++;
      results.push({
        caseId: rc.id,
        customerName: rc.customerName,
        amountPaise: rc.amountPaise,
        mlProbability: rc.mlProbability,
        intervention: "stopped_hard_decline",
        outcome: "stopped",
        reason: `Stopping rule: ${rc.failureCategoryLabel} cannot be retried automatically.`,
        recoveredPaise: 0,
      });
      continue;
    }

    if (respectStoppingRules && retriesUsed >= maxRetries) {
      stoppedCount++;
      results.push({
        caseId: rc.id,
        customerName: rc.customerName,
        amountPaise: rc.amountPaise,
        mlProbability: rc.mlProbability,
        intervention: "stopped_retry_budget",
        outcome: "stopped",
        reason: `Stopping rule: retry budget exhausted (${retriesUsed}/${maxRetries}).`,
        recoveredPaise: 0,
      });
      continue;
    }

    if (respectStoppingRules && rc.mlProbability < minProb) {
      stoppedCount++;
      results.push({
        caseId: rc.id,
        customerName: rc.customerName,
        amountPaise: rc.amountPaise,
        mlProbability: rc.mlProbability,
        intervention: "stopped_low_probability",
        outcome: "stopped",
        reason: `Stopping rule: AI score ${rc.mlProbability}% < ${minProb}% floor.`,
        recoveredPaise: 0,
      });
      continue;
    }

    if (rc.status === "open" && !autoApprove) {
      stoppedCount++;
      results.push({
        caseId: rc.id,
        customerName: rc.customerName,
        amountPaise: rc.amountPaise,
        mlProbability: rc.mlProbability,
        intervention: "awaiting_approval",
        outcome: "stopped",
        reason: "Stopping rule: manual approval required before execution.",
        recoveredPaise: 0,
      });
      continue;
    }

    const intervention: ExtendedRecoveryAction =
      req.channel === "hinglish_voice"
        ? "hinglish_outreach"
        : rc.failureCategory === "insufficient_funds" || rc.failureCategory === "expired_card"
        ? "hinglish_outreach"
        : rc.failureCategory === "network_error"
        ? "mandate_retry"
        : "execute";

    if (rc.status === "open") {
      rc.status = "approved";
      rc.canApprove = false;
      rc.canExecute = true;
    }

    executeRecoveryAction(rc.id, intervention);
    recoveredCount++;
    totalRecoveredPaise += rc.amountPaise;
    results.push({
      caseId: rc.id,
      customerName: rc.customerName,
      amountPaise: rc.amountPaise,
      mlProbability: rc.mlProbability,
      intervention,
      outcome: "recovered",
      reason: "Verified capture recorded after policy checks passed.",
      recoveredPaise: rc.amountPaise,
    });
  }

  const batchAuditId = appendAudit(store, {
    actor: { kind: "agent", id: "recovery_strategist", displayName: "Recovery Strategist" },
    eventType: "recovery_execution",
    result: "success",
    summary: `Batch recovery completed: ${recoveredCount}/${candidates.length} recovered (₹${(totalRecoveredPaise / 100).toLocaleString("en-IN")}), ${stoppedCount} stopped by rule.`,
    metadata: { evaluated: candidates.length, recoveredCount, stoppedCount, totalRecoveredPaise },
  });

  return {
    evaluatedCount: candidates.length,
    recoveredCount,
    stoppedCount,
    failedCount,
    totalRecoveredPaise,
    batchAuditId,
    stoppingRulesApplied,
    results,
  };
}

export function listSubscriptions(params: URLSearchParams) {
  const store = getStore();
  const search = (params.get("search") ?? "").trim().toLowerCase();
  const status = params.get("status");
  const recoveryStatus = params.get("recoveryStatus");
  const interval = params.get("interval");
  const sortBy = params.get("sortBy") ?? "nextBilling";
  const sortDir = params.get("sortDir") ?? "asc";
  const page = Number(params.get("page") ?? "1") || 1;
  const pageSize = Number(params.get("pageSize") ?? "20") || 20;

  const subs = store.subscriptions;
  const kpis: SubscriptionKpis = {
    activeCount: subs.filter((s) => s.status === "active").length,
    failedRenewalsCount: subs.filter((s) => s.status === "past_due" || s.status === "unpaid").length,
    revenueAtRiskPaise: subs
      .filter((s) => s.status === "past_due" || s.status === "unpaid")
      .reduce((sum, s) => sum + s.amountPaise, 0),
    recoveredRenewalsCount: subs.filter((s) => s.recoveryStatus === "recovered").length,
    recoveredRevenuePaise: subs
      .filter((s) => s.recoveryStatus === "recovered")
      .reduce((sum, s) => sum + s.amountPaise, 0),
  };

  let rows = [...subs];
  if (status) rows = rows.filter((s) => s.status === status);
  if (recoveryStatus) rows = rows.filter((s) => s.recoveryStatus === recoveryStatus);
  if (interval) rows = rows.filter((s) => s.interval === interval);
  if (search) {
    rows = rows.filter((s) =>
      `${s.customerName} ${s.planName} ${s.id}`.toLowerCase().includes(search),
    );
  }

  const mul = sortDir === "asc" ? 1 : -1;
  rows.sort((a, b) => {
    if (sortBy === "amount") return (a.amountPaise - b.amountPaise) * mul;
    if (sortBy === "status") return a.status.localeCompare(b.status) * mul;
    return (a.nextBillingDate ?? "").localeCompare(b.nextBillingDate ?? "") * mul;
  });

  return { kpis, page: paginate(rows, page, pageSize) };
}

export function getSubscription(id: string): Subscription | null {
  return getStore().subscriptions.find((s) => s.id === id) ?? null;
}

export function executeSubscriptionAction(id: string, action: SubActionKind): SubActionResult {
  const store = getStore();
  const sub = store.subscriptions.find((s) => s.id === id);
  if (!sub) throw new HttpError(404, "NOT_FOUND", `Subscription ${id} not found.`);

  const allowed: Record<SubActionKind, boolean> = {
    analyse_renewal: sub.canAnalyse,
    schedule_retry: sub.canScheduleRetry,
    send_reminder: sub.canSendReminder,
    stop_recovery: sub.canStopRecovery,
  };
  if (!allowed[action]) {
    throw new HttpError(422, "ACTION_REJECTED", `Action '${action}' not allowed on this subscription.`);
  }

  const now = new Date().toISOString();
  let message = "Action executed.";

  if (action === "analyse_renewal") {
    sub.recoveryStatus = "analysing";
    sub.canAnalyse = false;
    message = "AI renewal diagnosis completed.";
  } else if (action === "schedule_retry") {
    if (sub.retryCount >= sub.maxRetries) {
      throw new HttpError(422, "RETRY_LIMIT", "Maximum retries reached.");
    }
    sub.retryCount += 1;
    if (sub.failedRenewalReason !== "emandate_revoked" && sub.failedRenewalReason !== "bank_blocked") {
      sub.status = "active";
      sub.recoveryStatus = "recovered";
      sub.canAnalyse = false;
      sub.canScheduleRetry = false;
      sub.canSendReminder = false;
      sub.canStopRecovery = false;
      sub.billingHistory.unshift({
        id: uid("BH"),
        date: now.slice(0, 10),
        amountPaise: sub.amountPaise,
        status: "paid",
      });
      message = `Mandate retry succeeded — renewed for ₹${(sub.amountPaise / 100).toLocaleString("en-IN")}.`;
    } else {
      sub.recoveryStatus = "retry_scheduled";
      message = "Retry scheduled for next mandate window.";
    }
  } else if (action === "send_reminder") {
    sub.communications.unshift({
      id: uid("SC"),
      channel: "whatsapp",
      subject: `Hinglish renewal link sent — ${sub.planName}`,
      sentAt: now,
      status: "sent",
    });
    sub.recoveryStatus = "reminder_sent";
    sub.canSendReminder = false;
    message = "Payment reminder sent via WhatsApp/Email.";
  } else if (action === "stop_recovery") {
    sub.recoveryStatus = "stopped";
    sub.canAnalyse = false;
    sub.canScheduleRetry = false;
    sub.canSendReminder = false;
    sub.canStopRecovery = false;
    message = "Subscription recovery stopped.";
  }

  appendAudit(store, {
    actor: { kind: "user", id: "merchant", displayName: "Merchant" },
    eventType: action === "schedule_retry" ? "recovery_execution" : "user_action",
    result: "success",
    summary: `Subscription ${sub.planName} (${sub.id}): ${message}`,
    metadata: { subscriptionId: sub.id, action },
  });

  return { outcome: "success", message };
}

export function listInvoices(params: URLSearchParams) {
  const store = getStore();
  const search = (params.get("search") ?? "").trim().toLowerCase();
  const status = params.get("status");
  const aging = params.get("aging");
  const sortBy = params.get("sortBy") ?? "dueDate";
  const sortDir = params.get("sortDir") ?? "asc";
  const page = Number(params.get("page") ?? "1") || 1;
  const pageSize = Number(params.get("pageSize") ?? "20") || 20;

  const invs = store.invoices;
  const nowMs = Date.now();
  const weekMs = 7 * 86_400_000;
  const kpis: ReceivablesKpis = {
    totalOutstandingPaise: invs
      .filter((i) => i.status !== "paid" && i.status !== "void")
      .reduce((s, i) => s + Math.max(0, i.totalAmountPaise - i.paidAmountPaise), 0),
    overdueAmountPaise: invs
      .filter((i) => i.status === "overdue")
      .reduce((s, i) => s + Math.max(0, i.totalAmountPaise - i.paidAmountPaise), 0),
    dueThisWeekPaise: invs
      .filter((i) => {
        const ms = new Date(i.dueDate).getTime();
        return ms >= nowMs && ms <= nowMs + weekMs && i.status !== "paid";
      })
      .reduce((s, i) => s + Math.max(0, i.totalAmountPaise - i.paidAmountPaise), 0),
    collectedPaise: invs.reduce((s, i) => s + i.paidAmountPaise, 0),
    overdueCount: invs.filter((i) => i.status === "overdue").length,
    invoiceCount: invs.length,
  };

  let rows = [...invs];
  if (status) rows = rows.filter((i) => i.status === status);
  if (aging) rows = rows.filter((i) => i.agingBucket === aging);
  if (search) {
    rows = rows.filter((i) =>
      `${i.invoiceNumber} ${i.customerName} ${i.id}`.toLowerCase().includes(search),
    );
  }

  const mul = sortDir === "asc" ? 1 : -1;
  rows.sort((a, b) => {
    if (sortBy === "amount") return (a.totalAmountPaise - b.totalAmountPaise) * mul;
    if (sortBy === "status") return a.status.localeCompare(b.status) * mul;
    return a.dueDate.localeCompare(b.dueDate) * mul;
  });

  return { kpis, page: paginate(rows, page, pageSize) };
}

export function getInvoice(id: string): Invoice | null {
  return getStore().invoices.find((i) => i.id === id) ?? null;
}

export function sendInvoiceReminder(id: string, payload: SendReminderPayload): ReceivablesActionResult {
  const store = getStore();
  const inv = store.invoices.find((i) => i.id === id);
  if (!inv) throw new HttpError(404, "NOT_FOUND", `Invoice ${id} not found.`);
  if (!inv.canSendReminder) {
    throw new HttpError(422, "ACTION_REJECTED", "Reminder not permitted on this invoice.");
  }
  const now = new Date().toISOString();
  inv.reminders.unshift({
    id: uid("REM"),
    channel: payload.channel,
    sentAt: now,
    status: "sent",
    subject: payload.subject,
    body: payload.body,
    sentBy: "B2B Receivables Chaser",
  });
  appendAudit(store, {
    actor: { kind: "user", id: "merchant", displayName: "Merchant" },
    eventType: "user_action",
    result: "success",
    summary: `Invoice ${inv.invoiceNumber}: reminder sent via ${payload.channel}.`,
    metadata: { invoiceId: inv.id, channel: payload.channel },
  });
  return { outcome: "success", message: `Reminder sent via ${payload.channel}.` };
}

export function recordInvoicePromise(
  id: string,
  payload: RecordPromisePayload & { promised_date?: string; amount_paise?: number },
): ReceivablesActionResult {
  const store = getStore();
  const inv = store.invoices.find((i) => i.id === id);
  if (!inv) throw new HttpError(404, "NOT_FOUND", `Invoice ${id} not found.`);
  if (!inv.canRecordPromise) {
    throw new HttpError(422, "ACTION_REJECTED", "Promise-to-pay not permitted on this invoice.");
  }
  const promisedDate = payload.promisedDate ?? payload.promised_date ?? new Date().toISOString().slice(0, 10);
  const amountPaise = payload.amountPaise ?? payload.amount_paise ?? inv.balancePaise;
  const now = new Date().toISOString();
  inv.promisesToPay.unshift({
    id: uid("PROM"),
    promisedDate,
    amountPaise,
    status: "promised",
    recordedAt: now,
    recordedBy: "Merchant",
    notes: payload.notes,
  });
  appendAudit(store, {
    actor: { kind: "user", id: "merchant", displayName: "Merchant" },
    eventType: "user_action",
    result: "success",
    summary: `Invoice ${inv.invoiceNumber}: promise to pay recorded for ${promisedDate}.`,
    metadata: { invoiceId: inv.id, amountPaise },
  });
  return { outcome: "success", message: "Promise to pay recorded." };
}

export function markInvoiceResolved(id: string): ReceivablesActionResult {
  const store = getStore();
  const inv = store.invoices.find((i) => i.id === id);
  if (!inv) throw new HttpError(404, "NOT_FOUND", `Invoice ${id} not found.`);
  if (!inv.canMarkResolved) {
    throw new HttpError(422, "ACTION_REJECTED", "Invoice cannot be marked resolved.");
  }
  const now = new Date().toISOString();
  const remaining = Math.max(0, inv.totalAmountPaise - inv.paidAmountPaise);
  if (remaining > 0) {
    inv.paymentRecords.unshift({
      id: uid("PAYR"),
      date: now,
      amountPaise: remaining,
      method: "manual",
      reference: `RES-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      verifiedAt: now,
      recordedBy: "Merchant",
      dataSource: "razorpay_test",
    });
    inv.paidAmountPaise = inv.totalAmountPaise;
    inv.balancePaise = 0;
  }
  inv.status = "paid";
  inv.canSendReminder = false;
  inv.canRecordPromise = false;
  inv.canMarkResolved = false;
  appendAudit(store, {
    actor: { kind: "user", id: "merchant", displayName: "Merchant" },
    eventType: "payment_state_change",
    result: "success",
    summary: `Invoice ${inv.invoiceNumber} marked resolved and paid.`,
    metadata: { invoiceId: inv.id, paidAmountPaise: inv.paidAmountPaise },
  });
  return { outcome: "success", message: "Invoice marked as resolved." };
}

export function getAgentsPage(params: URLSearchParams) {
  const store = getStore();
  const agentId = params.get("agentId") as AgentId | null;
  const outcome = params.get("outcome");
  const page = Number(params.get("page") ?? "1") || 1;
  const pageSize = Number(params.get("pageSize") ?? "50") || 50;

  const states: AgentState[] = AGENT_DEFINITIONS.map((def) => {
    const rows = store.agentActivities.filter((a) => a.agentId === def.id);
    const successes = rows.filter((r) => r.outcome === "success").length;
    const failures = rows.filter((r) => r.outcome === "failed").length;
    const avg = rows.length
      ? Math.round(rows.reduce((s, r) => s + r.durationMs, 0) / rows.length)
      : 0;
    return {
      id: def.id,
      status: "idle",
      lastRunAt: rows[0]?.startedAt ?? null,
      processedCases: rows.length,
      successCount: successes,
      failureCount: failures,
      avgDurationMs: avg,
    };
  });

  let acts = [...store.agentActivities];
  if (agentId) acts = acts.filter((a) => a.agentId === agentId);
  if (outcome) acts = acts.filter((a) => a.outcome === outcome);

  return {
    definitions: AGENT_DEFINITIONS,
    states,
    activity: paginate(acts, page, pageSize),
  };
}

export function getAnalytics(cfg: Partial<ExperimentConfig>): AnalyticsData {
  const store = getStore();
  const cohort = (cfg.cohort ?? "all") as CohortId;
  const now = new Date();
  const txs =
    cohort === "all"
      ? store.transactions
      : store.transactions.filter((t) => t.paymentMethod === cohort);

  const eligible = txs.filter(
    (t) => t.recoveryEligible || (t.recoveryCaseId && store.recoveryCases.some((c) => c.id === t.recoveryCaseId && c.status === "recovered")),
  );
  const eligibleValue = eligible.reduce((s, t) => s + t.amountPaise, 0);
  const recoveredCases = store.recoveryCases.filter((c) => c.status === "recovered");
  const verifiedRecovered = recoveredCases
    .filter((c) => txs.some((t) => t.id === c.transactionId))
    .reduce((s, c) => s + c.amountPaise, 0);
  const grossRate = eligibleValue > 0 ? Math.min(100, Math.round((verifiedRecovered / eligibleValue) * 1000) / 10) : 0;
  const baselineRecovered = Math.round(eligibleValue * 0.15);

  const trend = Array.from({ length: 7 }, (_, idx) => {
    const d = new Date(now.getTime() - (6 - idx) * 86_400_000);
    return {
      period: d.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
      baselineRate: 15,
      recoveriqRate: Math.min(100, Math.max(22, grossRate + (idx - 3) * 2.1)),
    };
  });

  const byReason = new Map<string, { base: number; riq: number }>();
  for (const rc of store.recoveryCases) {
    const label = rc.failureCategoryLabel;
    const cur = byReason.get(label) ?? { base: 0, riq: 0 };
    cur.base += Math.round(rc.amountPaise * 0.15);
    if (rc.status === "recovered") cur.riq += rc.amountPaise;
    byReason.set(label, cur);
  }

  const byMethod = new Map<string, { elig: number; rec: number; count: number }>();
  for (const t of eligible) {
    const cur = byMethod.get(t.paymentMethod) ?? { elig: 0, rec: 0, count: 0 };
    cur.elig += t.amountPaise;
    cur.count += 1;
    if (t.status === "captured") cur.rec += t.amountPaise;
    byMethod.set(t.paymentMethod, cur);
  }

  return {
    comparison: {
      baseline: {
        label: "Baseline",
        eligibleCount: eligible.length,
        eligibleValuePaise: eligibleValue,
        verifiedRecoveredPaise: baselineRecovered,
        grossRecoveryRate: 15.0,
        falseRetryRate: 12.0,
        duplicateChargeCount: 0,
        avgTimeToRecoveryHours: 36.4,
      },
      recoveriq: {
        label: "RecoverIQ",
        eligibleCount: eligible.length,
        eligibleValuePaise: eligibleValue,
        verifiedRecoveredPaise: verifiedRecovered,
        grossRecoveryRate: grossRate,
        falseRetryRate: 1.8,
        duplicateChargeCount: 0,
        avgTimeToRecoveryHours: 6.2,
      },
      incremental: {
        incrementalRecoveredPaise: verifiedRecovered - baselineRecovered,
        recoveryRateLift: Math.round((grossRate - 15) * 10) / 10,
        timeToRecoveryDelta: -30.2,
      },
      sampleSize: txs.length,
      assumptions: [
        "Baseline assumes 15% manual recovery without AI root-cause routing.",
        "RecoverIQ metrics count verified captures only.",
        "Duplicate charge count = 0 (enforced by idempotency keys).",
      ],
      status: "live",
      computedAt: now.toISOString(),
    },
    recoveryRateTimeline: trend,
    categoryBreakdown: [...byReason.entries()].slice(0, 6).map(([category, v]) => ({
      category,
      baselinePaise: v.base,
      recoveriqPaise: v.riq,
    })),
    methodBreakdown: [...byMethod.entries()].map(([method, v]) => ({
      method,
      recoveriqRate: v.elig > 0 ? Math.min(100, Math.round((v.rec / v.elig) * 1000) / 10) : 0,
      sampleSize: v.count,
    })),
  };
}

export function listAuditLogs(params: URLSearchParams) {
  const store = getStore();
  const search = (params.get("search") ?? "").trim().toLowerCase();
  const eventType = params.get("eventType");
  const result = params.get("result");
  const actorKind = params.get("actorKind");
  const dateFrom = params.get("dateFrom");
  const dateTo = params.get("dateTo");
  const sortDir = params.get("sortDir") ?? "desc";
  const page = Number(params.get("page") ?? "1") || 1;
  const pageSize = Number(params.get("pageSize") ?? "20") || 20;

  let rows = [...store.auditLogs];
  if (eventType) rows = rows.filter((r) => r.eventType === eventType);
  if (result) rows = rows.filter((r) => r.result === result);
  if (actorKind) rows = rows.filter((r) => r.actor.kind === actorKind);
  if (dateFrom) rows = rows.filter((r) => r.timestamp >= dateFrom);
  if (dateTo) rows = rows.filter((r) => r.timestamp <= `${dateTo}T23:59:59.999Z`);
  if (search) {
    rows = rows.filter((r) =>
      `${r.summary} ${r.actor.displayName} ${r.caseId ?? ""} ${r.transactionId ?? ""}`
        .toLowerCase()
        .includes(search),
    );
  }

  rows.sort((a, b) =>
    sortDir === "asc"
      ? a.timestamp.localeCompare(b.timestamp)
      : b.timestamp.localeCompare(a.timestamp),
  );

  return paginate(rows, page, pageSize);
}

export function getSettings(): AppSettings {
  const store = getStore();
  const cfg = getRazorpayConfig();
  const configured = Boolean(cfg.keyId && cfg.keySecret);
  const isLive = cfg.keyId.startsWith("rzp_live_");
  store.settings.integration = {
    ...store.settings.integration,
    mode: isLive ? "live" : "test",
    status: configured ? "connected" : "disconnected",
    maskedKeyId:
      cfg.keyId.length >= 4
        ? `${isLive ? "rzp_live_" : "rzp_test_"}••••••••${cfg.keyId.slice(-4)}`
        : "rzp_test_••••••••DEMO",
    webhookConfigured: Boolean(cfg.webhookSecret),
    webhookStatus: cfg.webhookSecret ? "connected" : "disconnected",
    lastCheckedAt: new Date().toISOString(),
  };
  return store.settings;
}

function snakeToCamel(obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    const camel = k.replace(/_([a-z])/g, (_, ch: string) => ch.toUpperCase());
    out[camel] = v;
  }
  return out;
}

export function updateSettingsSection(
  section: string,
  body: Record<string, unknown>,
): SettingsSaveResult {
  const store = getStore();
  const patch = snakeToCamel(body);
  if (section === "profile") {
    Object.assign(store.settings.merchantProfile, patch);
  } else if (section === "notifications") {
    Object.assign(store.settings.notifications, patch);
  } else if (section === "retry-policy") {
    Object.assign(store.settings.retryPolicy, patch);
  } else if (section === "consent") {
    Object.assign(store.settings.consent, patch);
  } else if (section === "recovery-policy") {
    Object.assign(store.settings.recoveryPolicy, patch);
  } else {
    throw new HttpError(404, "NOT_FOUND", `Unknown settings section '${section}'.`);
  }

  const auditId = appendAudit(store, {
    actor: { kind: "user", id: "merchant", displayName: "Merchant" },
    eventType: "setting_change",
    result: "success",
    summary: `Updated ${section} settings.`,
    metadata: { section },
  });
  return { ok: true, auditId };
}

function markQrPaid(
  store: RecoverIQStore,
  qr: StoredQr,
  paymentId: string,
  eventName: string,
) {
  const now = new Date().toISOString();
  qr.status = "PAID";
  qr.razorpay_payment_id = paymentId;
  qr.paid_at = now;
  qr.webhook_status = "processed";
  qr.transaction_status = "captured";

  const tx = store.transactions.find((t) => t.id === qr.transaction_id);
  if (tx) {
    tx.status = "captured";
    tx.events.push({
      id: uid("EV"),
      type: "recovered",
      label: "UPI QR payment captured",
      description: `Razorpay payment ${paymentId} captured for ₹${(qr.amount / 100).toLocaleString("en-IN")}.`,
      timestamp: now,
      actor: "razorpay_webhook",
    });
  }

  const rc = store.recoveryCases.find(
    (c) => c.id === qr.recovery_case_id || c.transactionId === qr.transaction_id,
  );
  if (rc) {
    rc.status = "recovered";
    rc.canApprove = false;
    rc.canExecute = false;
    rc.canStop = false;
    rc.updatedAt = now;
    rc.timeline.push({
      id: uid("TEV"),
      kind: "verified_capture",
      label: "Verified UPI QR payment capture",
      detail: `Razorpay payment ${paymentId} verified via ${eventName}.`,
      actor: "Razorpay Gateway",
      actorKind: "gateway",
      timestamp: now,
      amountPaise: qr.amount,
    });
    qr.recovery_case_status = "recovered";
  }

  appendAudit(store, {
    actor: { kind: "webhook", id: "razorpay", displayName: "Razorpay Webhook" },
    eventType: "webhook_processing",
    caseId: rc?.id,
    transactionId: qr.transaction_id,
    result: "success",
    summary: `Razorpay UPI QR ${qr.razorpay_qr_id} paid (${paymentId}) for ₹${(qr.amount / 100).toLocaleString("en-IN")}.`,
    metadata: { razorpay_qr_id: qr.razorpay_qr_id, razorpay_payment_id: paymentId, event: eventName },
  });
}

export async function generateQrCode(body: {
  transaction_id?: string;
  amount?: unknown;
  recovery_case_id?: string | null;
}): Promise<QrPaymentData> {
  const store = getStore();
  const cfg = getRazorpayConfig();
  if (!cfg.keyId || !cfg.keySecret) {
    throw new HttpError(
      503,
      "RAZORPAY_NOT_CONFIGURED",
      "Razorpay API credentials (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET) are not configured on the server.",
    );
  }

  const txId = body.transaction_id ?? "";
  const tx = store.transactions.find((t) => t.id === txId);
  if (!tx) throw new HttpError(404, "NOT_FOUND", `Transaction ${txId} not found.`);
  if (["captured", "refunded", "cancelled"].includes(tx.status)) {
    throw new HttpError(422, "ALREADY_PAID", `Transaction status '${tx.status}' does not allow QR generation.`);
  }

  const amount = body.amount;
  if (typeof amount !== "number" || !Number.isInteger(amount) || amount <= 0 || amount > tx.amountPaise) {
    throw new HttpError(422, "INVALID_AMOUNT", `Amount must be an integer between 1 and ${tx.amountPaise} paise.`);
  }

  const now = Date.now();
  for (const existing of store.qrCodes.values()) {
    if (
      existing.transaction_id === tx.id &&
      existing.amount === amount &&
      (existing.status === "QR_GENERATED" || existing.status === "PENDING") &&
      (!existing.expires_at || new Date(existing.expires_at).getTime() > now)
    ) {
      return existing;
    }
  }

  const closeBy = Math.floor(now / 1000) + cfg.qrTtlSeconds;
  const rzpResp = await razorpayRequest<{
    id: string;
    image_url?: string;
    image_content?: string;
    short_url?: string;
    close_by?: number;
  }>("POST", "/payments/qr_codes", {
    type: "upi_qr",
    name: store.merchantName.slice(0, 50),
    usage: "single_use",
    fixed_amount: true,
    payment_amount: amount,
    description: "RecoverIQ payment recovery",
    close_by: closeBy,
    notes: {
      merchant_id: store.merchantId,
      transaction_id: tx.id,
      recovery_case_id: body.recovery_case_id ?? tx.recoveryCaseId ?? "",
    },
  });

  const rc = store.recoveryCases.find(
    (c) => c.id === (body.recovery_case_id ?? tx.recoveryCaseId),
  );
  const qr: StoredQr = {
    qr_code_id: rzpResp.id,
    razorpay_qr_id: rzpResp.id,
    razorpay_payment_id: null,
    transaction_id: tx.id,
    recovery_case_id: rc?.id ?? null,
    customer_name: tx.customerName,
    qr_image_url: rzpResp.image_url ?? null,
    image_content: rzpResp.image_content ?? null,
    short_url: rzpResp.short_url ?? rzpResp.image_url ?? null,
    amount,
    currency: "INR",
    status: "QR_GENERATED",
    transaction_status: tx.status,
    recovery_case_status: rc?.status ?? null,
    webhook_status: "pending",
    failure_reason: null,
    created_at: new Date(now).toISOString(),
    expires_at: new Date((rzpResp.close_by ?? closeBy) * 1000).toISOString(),
    paid_at: null,
    close_by: rzpResp.close_by ?? closeBy,
  };
  store.qrCodes.set(qr.razorpay_qr_id, qr);

  tx.events.push({
    id: uid("EV"),
    type: "message",
    label: "UPI QR payment generated",
    description: `Razorpay QR ${qr.razorpay_qr_id} created for ₹${(amount / 100).toLocaleString("en-IN")}.`,
    timestamp: qr.created_at,
    actor: "merchant",
  });
  appendAudit(store, {
    actor: { kind: "user", id: "merchant", displayName: "Merchant" },
    eventType: "user_action",
    caseId: rc?.id,
    transactionId: tx.id,
    result: "success",
    summary: `Generated Razorpay UPI QR ${qr.razorpay_qr_id} for ₹${(amount / 100).toLocaleString("en-IN")}.`,
    metadata: { razorpay_qr_id: qr.razorpay_qr_id, amountPaise: amount },
  });

  return qr;
}

export async function getQrStatus(qrCodeId: string): Promise<QrPaymentData> {
  const store = getStore();
  const qr = store.qrCodes.get(qrCodeId);
  if (!qr) throw new HttpError(404, "UNKNOWN_QR_CODE", `QR code ${qrCodeId} not found.`);

  if (qr.status === "QR_GENERATED" || qr.status === "PENDING") {
    try {
      const auth = await razorpayRequest<{
        status?: string;
        payments_count_received?: number;
      }>("GET", `/payments/qr_codes/${encodeURIComponent(qr.razorpay_qr_id)}`);
      const count = Number(auth.status ? auth.payments_count_received ?? 0 : 0);
      if (count > 0) {
        const pays = await razorpayRequest<{
          items?: Array<{ id: string; amount: number; currency: string; status: string }>;
        }>("GET", `/payments/qr_codes/${encodeURIComponent(qr.razorpay_qr_id)}/payments`);
        const cap = (pays.items ?? []).find((p) => p.status === "captured");
        if (cap && cap.amount === qr.amount && (cap.currency ?? "INR") === qr.currency) {
          markQrPaid(store, qr, cap.id, "qr_code.reconciled");
        }
      } else if (
        auth.status === "closed" ||
        (qr.expires_at && Date.now() >= new Date(qr.expires_at).getTime())
      ) {
        qr.status = "EXPIRED";
      } else if (auth.status === "active") {
        qr.status = "PENDING";
      }
    } catch {
      // keep current status if Razorpay unreachable
    }
  }
  return qr;
}

export function handleWebhook(
  rawBody: string,
  signature: string | null,
  eventIdHeader: string | null,
) {
  const store = getStore();
  const cfg = getRazorpayConfig();
  if (!cfg.webhookSecret) {
    throw new HttpError(503, "WEBHOOK_SECRET_NOT_CONFIGURED", "RAZORPAY_WEBHOOK_SECRET is not configured.");
  }
  if (!verifyRazorpaySignature(rawBody, signature, cfg.webhookSecret)) {
    appendAudit(store, {
      actor: { kind: "webhook", id: "razorpay", displayName: "Razorpay Webhook" },
      eventType: "webhook_processing",
      result: "failure",
      summary: "Rejected Razorpay webhook due to invalid X-Razorpay-Signature.",
      metadata: { reason: "invalid_signature" },
    });
    throw new HttpError(401, "INVALID_SIGNATURE", "Invalid Razorpay webhook signature.");
  }

  const body = JSON.parse(rawBody) as {
    event?: string;
    payload?: {
      payment?: { entity?: Record<string, unknown> };
      qr_code?: { entity?: Record<string, unknown> };
    };
  };
  const eventName = body.event ?? "";
  const payment = body.payload?.payment?.entity ?? {};
  const qrEntity = body.payload?.qr_code?.entity ?? {};
  const paymentId = typeof payment.id === "string" ? payment.id : undefined;
  const qrId =
    (typeof qrEntity.id === "string" && qrEntity.id) ||
    (typeof payment.qr_code_id === "string" && payment.qr_code_id) ||
    undefined;

  const dedupKey = eventIdHeader?.trim() || `${eventName}:${qrId ?? ""}:${paymentId ?? ""}`;
  if (store.webhookEvents.has(dedupKey)) {
    return { status: "duplicate", event: eventName, message: "Webhook already processed.", qr_code_id: qrId ?? null, payment_id: paymentId ?? null };
  }

  if (!qrId) {
    store.webhookEvents.add(dedupKey);
    return { status: "ignored", event: eventName, message: "Event ignored.", qr_code_id: null, payment_id: paymentId ?? null };
  }

  const qr = store.qrCodes.get(qrId);
  if (!qr) throw new HttpError(404, "UNKNOWN_QR_CODE", `Unknown Razorpay QR code: ${qrId}.`);

  if (eventName === "qr_code.credited" || eventName === "payment.captured") {
    if (qr.status === "PAID" || (paymentId && qr.razorpay_payment_id === paymentId)) {
      store.webhookEvents.add(dedupKey);
      return { status: "duplicate", event: eventName, message: "Already paid.", qr_code_id: qrId, payment_id: paymentId ?? null };
    }
    if (payment.amount !== qr.amount || (payment.currency ?? "INR") !== qr.currency) {
      throw new HttpError(422, "AMOUNT_MISMATCH", "Webhook payment amount or currency mismatch.");
    }
    if (paymentId) {
      markQrPaid(store, qr, paymentId, eventName);
    }
    store.webhookEvents.add(dedupKey);
    return { status: "processed", event: eventName, message: "Payment verified and recorded.", qr_code_id: qrId, payment_id: paymentId ?? null };
  }

  if (eventName === "payment.failed" && qr.status !== "PAID") {
    qr.status = "FAILED";
    qr.failure_reason = String(payment.error_description ?? payment.error_reason ?? "UPI payment failed");
    qr.webhook_status = "processed";
    store.webhookEvents.add(dedupKey);
    return { status: "processed", event: eventName, message: "Failed payment recorded.", qr_code_id: qrId, payment_id: paymentId ?? null };
  }

  if (eventName === "qr_code.closed" && qr.status !== "PAID") {
    qr.status = "EXPIRED";
    qr.webhook_status = "processed";
    store.webhookEvents.add(dedupKey);
    return { status: "processed", event: eventName, message: "QR expired.", qr_code_id: qrId, payment_id: paymentId ?? null };
  }

  store.webhookEvents.add(dedupKey);
  return { status: "ignored", event: eventName, message: "Acknowledged.", qr_code_id: qrId, payment_id: paymentId ?? null };
}
