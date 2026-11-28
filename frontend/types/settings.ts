// Settings types.
// Never store or display API secrets or full credentials.
// Sensitive policy changes require backend authorization and are audited.

export type ConnectionStatus = "connected" | "disconnected" | "error" | "pending";
export type NotificationChannel = "email" | "sms" | "webhook";

export interface MerchantProfile {
  merchantId: string;
  businessName: string;
  contactEmail: string;
  contactPhone: string;
  timezone: string;
  currency: "INR";
}

export interface IntegrationStatus {
  provider: "razorpay";
  mode: "test" | "live";
  status: ConnectionStatus;
  lastCheckedAt: string;
  maskedKeyId: string;    // e.g. "rzp_test_••••••••ABCD" — never the full key
  webhookConfigured: boolean;
  webhookStatus: ConnectionStatus;
  webhookLastReceivedAt?: string;
}

export interface NotificationPreferences {
  channels: NotificationChannel[];
  alertOnFailure: boolean;
  alertOnRecovery: boolean;
  alertOnApprovalNeeded: boolean;
  dailyDigest: boolean;
  digestEmail: string;
}

export interface RetryPolicy {
  maxRetries: number;             // 1–5
  cooldownMinutes: number;        // 15–1440
  respectPaymentMethodLimits: boolean;
  skipWeekends: boolean;
  allowedHoursStart: number;      // 0–23
  allowedHoursEnd: number;        // 0–23
  requireApprovalAbovePaise: number;  // 0 = always require approval
}

export interface ConsentSettings {
  requireExplicitConsent: boolean;
  consentExpiryDays: number;      // 1–365
  allowSmsReminders: boolean;
  allowEmailReminders: boolean;
  allowWhatsappReminders: boolean;
  maxRemindersPerCycle: number;   // 1–5
  reminderCooldownHours: number;  // 1–168
}

export interface RecoveryPolicyConfig {
  enableAutoAnalysis: boolean;
  enableAutoApproval: boolean;    // requires backend auth — audited
  minimumProbabilityThreshold: number;  // 0–100
  minimumAmountPaise: number;
  maxConcurrentCases: number;
}

export interface AppSettings {
  merchantProfile: MerchantProfile;
  integration: IntegrationStatus;
  notifications: NotificationPreferences;
  retryPolicy: RetryPolicy;
  consent: ConsentSettings;
  recoveryPolicy: RecoveryPolicyConfig;
}

export type SettingsSaveResult =
  | { ok: true; auditId: string }
  | { ok: false; error: string };
