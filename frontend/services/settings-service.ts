// Settings service — load and save settings via backend.
// API secrets and full credentials are never returned or displayed.
// Sensitive policy changes (enableAutoApproval) require backend authorization and are audited.

import { DEMO_MODE } from "@/lib/api-client";
import { fetchSettings, saveSettingsSection } from "@/lib/api-services/settings-api";
import type { AppSettings, SettingsSaveResult } from "@/types/settings";

export function getDefaultSettings(): AppSettings {
  return {
    merchantProfile: {
      merchantId: "MID-00001",
      businessName: "Acme Retail Pvt Ltd",
      contactEmail: "payments@acme.example",
      contactPhone: "+91 98765 43210",
      timezone: "Asia/Kolkata",
      currency: "INR",
    },
    integration: {
      provider: "razorpay",
      mode: "test",
      status: "connected",
      lastCheckedAt: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
      maskedKeyId: "rzp_test_••••••••XY7Z",
      webhookConfigured: true,
      webhookStatus: "connected",
      webhookLastReceivedAt: new Date(Date.now() - 12 * 60 * 1000).toISOString(),
    },
    notifications: {
      channels: ["email"],
      alertOnFailure: true,
      alertOnRecovery: true,
      alertOnApprovalNeeded: true,
      dailyDigest: false,
      digestEmail: "payments@acme.example",
    },
    retryPolicy: {
      maxRetries: 3,
      cooldownMinutes: 60,
      respectPaymentMethodLimits: true,
      skipWeekends: false,
      allowedHoursStart: 8,
      allowedHoursEnd: 22,
      requireApprovalAbovePaise: 50000_00,  // ₹50,000
    },
    consent: {
      requireExplicitConsent: true,
      consentExpiryDays: 90,
      allowSmsReminders: true,
      allowEmailReminders: true,
      allowWhatsappReminders: false,
      maxRemindersPerCycle: 3,
      reminderCooldownHours: 24,
    },
    recoveryPolicy: {
      enableAutoAnalysis: true,
      enableAutoApproval: false,
      minimumProbabilityThreshold: 60,
      minimumAmountPaise: 1000_00,  // ₹1,000
      maxConcurrentCases: 50,
    },
  };
}

export function loadSettings(): Promise<AppSettings> {
  if (DEMO_MODE) {
    return Promise.resolve(getDefaultSettings());
  }
  return fetchSettings();
}

// Section keys that have a backend PATCH route
type PatchableSection = "profile" | "notifications" | "retryPolicy" | "consent" | "recoveryPolicy";
const PATCHABLE_SECTIONS = new Set<string>(["merchantProfile", "notifications", "retryPolicy", "consent", "recoveryPolicy"]);

// Map AppSettings keys to the API section keys
function toApiSection(section: keyof AppSettings): PatchableSection | null {
  if (section === "merchantProfile") return "profile";
  if (section === "notifications")   return "notifications";
  if (section === "retryPolicy")     return "retryPolicy";
  if (section === "consent")         return "consent";
  if (section === "recoveryPolicy")  return "recoveryPolicy";
  return null; // "integration" is read-only
}

export async function saveSettings(
  section: keyof AppSettings,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  patch: Partial<any>,
  requiresAuth: boolean,
): Promise<SettingsSaveResult> {
  if (DEMO_MODE) {
    console.info("[DRY RUN] saveSettings", { section, patch, requiresAuth });
    return { ok: true, auditId: `AUD-DRY-${Date.now()}` };
  }

  const apiSection = toApiSection(section);
  if (!apiSection) {
    return { ok: false, error: `Section "${section}" cannot be updated via the API.` };
  }

  if (!PATCHABLE_SECTIONS.has(section)) {
    return { ok: false, error: `Section "${section}" is read-only.` };
  }

  try {
    const result = await saveSettingsSection(apiSection, patch);
    return result;
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Failed to save settings.";
    return { ok: false, error: msg };
  }
}
