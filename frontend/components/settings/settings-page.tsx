"use client";

import * as React from "react";
// eslint-disable-next-line @typescript-eslint/no-unused-vars
import { Settings } from "lucide-react";
import { useSettings } from "@/hooks/use-settings";
import { PageHeader } from "@/components/ui/page-header";
import { LoadingState } from "@/components/ui/loading-state";
import { ErrorState } from "@/components/ui/error-state";
import { SettingsSection, SettingsField, inputClass, toggleClass } from "./settings-section";
import type { AppSettings } from "@/types/settings";
import { formatINR } from "@/lib/format";

function Toggle({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className={toggleClass(on)}
    >
      <span
        aria-hidden
        className={`inline-block h-4 w-4 rounded-full bg-white shadow transform transition-transform ${on ? "translate-x-4" : "translate-x-0"}`}
      />
    </button>
  );
}

function StatusDot({ status }: { status: string }) {
  const cls =
    status === "connected" ? "bg-emerald-500" :
    status === "disconnected" ? "bg-slate-400" :
    status === "error" ? "bg-red-500" : "bg-amber-400";
  const label =
    status === "connected" ? "Connected" :
    status === "disconnected" ? "Disconnected" :
    status === "error" ? "Error" : "Pending";
  return (
    <span className="inline-flex items-center gap-1.5 text-sm">
      <span className={`inline-block h-2 w-2 rounded-full ${cls}`} />
      {label}
    </span>
  );
}

export function SettingsPage() {
  const { settings, loading, error, saveState, saveError, save, refetch } = useSettings();

  // Local draft state per section
  const [profile, setProfile] = React.useState<AppSettings["merchantProfile"] | null>(null);
  const [notif, setNotif] = React.useState<AppSettings["notifications"] | null>(null);
  const [retry, setRetry] = React.useState<AppSettings["retryPolicy"] | null>(null);
  const [consent, setConsent] = React.useState<AppSettings["consent"] | null>(null);
  const [recPolicy, setRecPolicy] = React.useState<AppSettings["recoveryPolicy"] | null>(null);
  const [activeSave, setActiveSave] = React.useState<keyof AppSettings | null>(null);

  React.useEffect(() => {
    if (!settings) return;
    setProfile(settings.merchantProfile);
    setNotif(settings.notifications);
    setRetry(settings.retryPolicy);
    setConsent(settings.consent);
    setRecPolicy(settings.recoveryPolicy);
  }, [settings]);

  if (loading) return <LoadingState label="Loading settings…" />;
  if (error) return <ErrorState description={error.message} action={<button onClick={refetch} className="text-sm underline">Retry</button>} />;
  if (!settings || !profile || !notif || !retry || !consent || !recPolicy) return null;

  const sectionSaveState = (key: keyof AppSettings) =>
    activeSave === key ? saveState : "idle";
  const sectionSaveError = (key: keyof AppSettings) =>
    activeSave === key ? saveError : null;

  async function doSave(key: keyof AppSettings, patch: Partial<AppSettings[keyof AppSettings]>, requiresAuth = false) {
    setActiveSave(key);
    await save(key, patch, requiresAuth);
  }

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-4xl">
      <PageHeader
        title="Settings"
        description="Manage your merchant profile, integrations, recovery policy and notification preferences."
      />

      {/* Merchant Profile */}
      <SettingsSection
        title="Merchant Profile"
        description="Basic details about your business."
        onSave={() => doSave("merchantProfile", profile)}
        saveState={sectionSaveState("merchantProfile")}
        saveError={sectionSaveError("merchantProfile")}
      >
        <SettingsField label="Merchant ID" hint="Read-only">
          <input className={inputClass} value={profile.merchantId} readOnly disabled />
        </SettingsField>
        <SettingsField label="Business name">
          <input
            className={inputClass}
            value={profile.businessName}
            onChange={(e) => setProfile(p => p ? { ...p, businessName: e.target.value } : p)}
          />
        </SettingsField>
        <SettingsField label="Contact email">
          <input
            className={inputClass}
            type="email"
            value={profile.contactEmail}
            onChange={(e) => setProfile(p => p ? { ...p, contactEmail: e.target.value } : p)}
          />
        </SettingsField>
        <SettingsField label="Contact phone">
          <input
            className={inputClass}
            value={profile.contactPhone}
            onChange={(e) => setProfile(p => p ? { ...p, contactPhone: e.target.value } : p)}
          />
        </SettingsField>
        <SettingsField label="Timezone">
          <input className={inputClass} value={profile.timezone} readOnly disabled />
        </SettingsField>
      </SettingsSection>

      {/* Integration Status */}
      <SettingsSection
        title="Razorpay Integration"
        description="Connection status and webhook configuration. API secrets are never displayed."
        onSave={() => {}}
        saveState="idle"
        isPlaceholder
      >
        <div className="space-y-3">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Stat label="Status">
              <StatusDot status={settings.integration.status} />
            </Stat>
            <Stat label="Mode">
              <span className="inline-flex items-center gap-1 text-sm">
                <span className={`px-1.5 py-0.5 rounded text-xs font-medium ${settings.integration.mode === "test" ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"}`}>
                  {settings.integration.mode.toUpperCase()}
                </span>
              </span>
            </Stat>
            <Stat label="Key ID">
              <span className="text-sm font-mono text-[var(--color-muted-foreground)]">{settings.integration.maskedKeyId}</span>
            </Stat>
            <Stat label="Webhook">
              <StatusDot status={settings.integration.webhookStatus} />
            </Stat>
          </div>
          <p className="text-xs text-[var(--color-muted-foreground)] flex items-center gap-1">
            <span className="text-amber-600">⚠</span> API key rotation and webhook secret management require the Razorpay dashboard. Configure via
            {" "}<strong>Settings → Integrations</strong> (not yet wired to backend).
          </p>
        </div>
      </SettingsSection>

      {/* Notifications */}
      <SettingsSection
        title="Notification Preferences"
        description="Choose how and when RecoverIQ alerts you."
        onSave={() => doSave("notifications", notif)}
        saveState={sectionSaveState("notifications")}
        saveError={sectionSaveError("notifications")}
      >
        <SettingsField label="Alert on failure">
          <Toggle on={notif.alertOnFailure} onChange={(v) => setNotif(n => n ? { ...n, alertOnFailure: v } : n)} />
        </SettingsField>
        <SettingsField label="Alert on recovery">
          <Toggle on={notif.alertOnRecovery} onChange={(v) => setNotif(n => n ? { ...n, alertOnRecovery: v } : n)} />
        </SettingsField>
        <SettingsField label="Alert on approval needed">
          <Toggle on={notif.alertOnApprovalNeeded} onChange={(v) => setNotif(n => n ? { ...n, alertOnApprovalNeeded: v } : n)} />
        </SettingsField>
        <SettingsField label="Daily digest" hint="Summary email every morning">
          <Toggle on={notif.dailyDigest} onChange={(v) => setNotif(n => n ? { ...n, dailyDigest: v } : n)} />
        </SettingsField>
        {notif.dailyDigest && (
          <SettingsField label="Digest email">
            <input
              className={inputClass}
              type="email"
              value={notif.digestEmail}
              onChange={(e) => setNotif(n => n ? { ...n, digestEmail: e.target.value } : n)}
            />
          </SettingsField>
        )}
      </SettingsSection>

      {/* Retry Policy */}
      <SettingsSection
        title="Retry Policy"
        description="Controls retry timing and limits. Changes are audited."
        onSave={() => doSave("retryPolicy", retry)}
        saveState={sectionSaveState("retryPolicy")}
        saveError={sectionSaveError("retryPolicy")}
      >
        <SettingsField label="Max retries" hint="1–5">
          <input
            className={inputClass}
            type="number" min={1} max={5}
            value={retry.maxRetries}
            onChange={(e) => setRetry(r => r ? { ...r, maxRetries: Math.min(5, Math.max(1, +e.target.value)) } : r)}
          />
        </SettingsField>
        <SettingsField label="Cooldown" hint="Minutes between retries (15–1440)">
          <input
            className={inputClass}
            type="number" min={15} max={1440}
            value={retry.cooldownMinutes}
            onChange={(e) => setRetry(r => r ? { ...r, cooldownMinutes: Math.min(1440, Math.max(15, +e.target.value)) } : r)}
          />
        </SettingsField>
        <SettingsField label="Allowed hours" hint="Local time window for retries">
          <div className="flex items-center gap-2 text-sm">
            <input
              className={`${inputClass} w-20`}
              type="number" min={0} max={23}
              value={retry.allowedHoursStart}
              onChange={(e) => setRetry(r => r ? { ...r, allowedHoursStart: +e.target.value } : r)}
            />
            <span className="text-[var(--color-muted-foreground)]">to</span>
            <input
              className={`${inputClass} w-20`}
              type="number" min={0} max={23}
              value={retry.allowedHoursEnd}
              onChange={(e) => setRetry(r => r ? { ...r, allowedHoursEnd: +e.target.value } : r)}
            />
          </div>
        </SettingsField>
        <SettingsField label="Approval threshold" hint="Require manual approval above this amount">
          <div className="flex items-center gap-2">
            <input
              className={`${inputClass} w-36`}
              type="number" min={0} step={1000}
              value={retry.requireApprovalAbovePaise / 100}
              onChange={(e) => setRetry(r => r ? { ...r, requireApprovalAbovePaise: +e.target.value * 100 } : r)}
            />
            <span className="text-xs text-[var(--color-muted-foreground)]">
              = {formatINR(retry.requireApprovalAbovePaise)}
            </span>
          </div>
        </SettingsField>
        <SettingsField label="Respect payment method limits">
          <Toggle on={retry.respectPaymentMethodLimits} onChange={(v) => setRetry(r => r ? { ...r, respectPaymentMethodLimits: v } : r)} />
        </SettingsField>
        <SettingsField label="Skip weekends">
          <Toggle on={retry.skipWeekends} onChange={(v) => setRetry(r => r ? { ...r, skipWeekends: v } : r)} />
        </SettingsField>
      </SettingsSection>

      {/* Consent */}
      <SettingsSection
        title="Communication Consent"
        description="Controls for customer consent and outreach limits."
        onSave={() => doSave("consent", consent)}
        saveState={sectionSaveState("consent")}
        saveError={sectionSaveError("consent")}
      >
        <SettingsField label="Require explicit consent" hint="Block reminders without recorded consent">
          <Toggle on={consent.requireExplicitConsent} onChange={(v) => setConsent(c => c ? { ...c, requireExplicitConsent: v } : c)} />
        </SettingsField>
        <SettingsField label="Consent expiry" hint="Days before consent must be renewed">
          <input
            className={inputClass}
            type="number" min={1} max={365}
            value={consent.consentExpiryDays}
            onChange={(e) => setConsent(c => c ? { ...c, consentExpiryDays: Math.min(365, Math.max(1, +e.target.value)) } : c)}
          />
        </SettingsField>
        <SettingsField label="Allow email reminders">
          <Toggle on={consent.allowEmailReminders} onChange={(v) => setConsent(c => c ? { ...c, allowEmailReminders: v } : c)} />
        </SettingsField>
        <SettingsField label="Allow SMS reminders">
          <Toggle on={consent.allowSmsReminders} onChange={(v) => setConsent(c => c ? { ...c, allowSmsReminders: v } : c)} />
        </SettingsField>
        <SettingsField label="Allow WhatsApp reminders">
          <Toggle on={consent.allowWhatsappReminders} onChange={(v) => setConsent(c => c ? { ...c, allowWhatsappReminders: v } : c)} />
        </SettingsField>
        <SettingsField label="Max reminders per cycle" hint="1–5">
          <input
            className={inputClass}
            type="number" min={1} max={5}
            value={consent.maxRemindersPerCycle}
            onChange={(e) => setConsent(c => c ? { ...c, maxRemindersPerCycle: Math.min(5, Math.max(1, +e.target.value)) } : c)}
          />
        </SettingsField>
        <SettingsField label="Reminder cooldown" hint="Minimum hours between reminders">
          <input
            className={inputClass}
            type="number" min={1} max={168}
            value={consent.reminderCooldownHours}
            onChange={(e) => setConsent(c => c ? { ...c, reminderCooldownHours: Math.min(168, Math.max(1, +e.target.value)) } : c)}
          />
        </SettingsField>
      </SettingsSection>

      {/* Recovery Policy */}
      <SettingsSection
        title="Recovery Policy"
        description="Core automation rules. Enabling auto-approval requires backend authorization and is audited."
        onSave={() => doSave("recoveryPolicy", recPolicy, recPolicy.enableAutoApproval)}
        saveState={sectionSaveState("recoveryPolicy")}
        saveError={sectionSaveError("recoveryPolicy")}
      >
        <SettingsField label="Auto-analysis" hint="Automatically trigger AI analysis on new failures">
          <Toggle on={recPolicy.enableAutoAnalysis} onChange={(v) => setRecPolicy(p => p ? { ...p, enableAutoAnalysis: v } : p)} />
        </SettingsField>
        <SettingsField
          label="Auto-approval"
          hint={
            recPolicy.enableAutoApproval
              ? "⚠ Requires backend authorization to save. Audited."
              : "Disabled by default — requires backend authorization to enable."
          }
        >
          <div className="flex items-center gap-2">
            <Toggle on={recPolicy.enableAutoApproval} onChange={(v) => setRecPolicy(p => p ? { ...p, enableAutoApproval: v } : p)} />
            {recPolicy.enableAutoApproval && (
              <span className="text-xs px-1.5 py-0.5 rounded bg-orange-100 text-orange-800 border border-orange-200">
                Requires auth
              </span>
            )}
          </div>
        </SettingsField>
        <SettingsField label="Min ML probability" hint="Only attempt recovery above this threshold (0–100)">
          <div className="flex items-center gap-2">
            <input
              className={`${inputClass} w-24`}
              type="number" min={0} max={100}
              value={recPolicy.minimumProbabilityThreshold}
              onChange={(e) => setRecPolicy(p => p ? { ...p, minimumProbabilityThreshold: Math.min(100, Math.max(0, +e.target.value)) } : p)}
            />
            <span className="text-xs text-[var(--color-muted-foreground)]">%</span>
          </div>
        </SettingsField>
        <SettingsField label="Min amount" hint="Only attempt recovery above this amount">
          <div className="flex items-center gap-2">
            <input
              className={`${inputClass} w-36`}
              type="number" min={0} step={100}
              value={recPolicy.minimumAmountPaise / 100}
              onChange={(e) => setRecPolicy(p => p ? { ...p, minimumAmountPaise: +e.target.value * 100 } : p)}
            />
            <span className="text-xs text-[var(--color-muted-foreground)]">
              = {formatINR(recPolicy.minimumAmountPaise)}
            </span>
          </div>
        </SettingsField>
        <SettingsField label="Max concurrent cases" hint="Throttle parallel recovery executions">
          <input
            className={`${inputClass} w-24`}
            type="number" min={1} max={200}
            value={recPolicy.maxConcurrentCases}
            onChange={(e) => setRecPolicy(p => p ? { ...p, maxConcurrentCases: Math.min(200, Math.max(1, +e.target.value)) } : p)}
          />
        </SettingsField>
      </SettingsSection>
    </div>
  );
}

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-[var(--color-border)] p-3 space-y-1">
      <p className="text-xs text-[var(--color-muted-foreground)]">{label}</p>
      {children}
    </div>
  );
}
