import { apiGet, apiPatch } from "@/lib/api-client";
import type { AppSettings, SettingsSaveResult } from "@/types/settings";

export function fetchSettings(): Promise<AppSettings> {
  return apiGet<AppSettings>("/api/settings");
}

type SectionPatchPath = {
  profile: "/api/settings/profile";
  notifications: "/api/settings/notifications";
  retryPolicy: "/api/settings/retry-policy";
  consent: "/api/settings/consent";
  recoveryPolicy: "/api/settings/recovery-policy";
};

const SECTION_PATHS: SectionPatchPath = {
  profile: "/api/settings/profile",
  notifications: "/api/settings/notifications",
  retryPolicy: "/api/settings/retry-policy",
  consent: "/api/settings/consent",
  recoveryPolicy: "/api/settings/recovery-policy",
};

export function saveSettingsSection(
  section: keyof SectionPatchPath,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  patch: Record<string, any>,
): Promise<SettingsSaveResult> {
  const path = SECTION_PATHS[section];
  // Convert camelCase keys to snake_case for the backend.
  const snakePatch = camelToSnake(patch);
  return apiPatch<SettingsSaveResult>(path, snakePatch);
}

/** Shallow camelCase → snake_case conversion for settings patches. */
function camelToSnake(obj: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    const snake = k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
    result[snake] = v;
  }
  return result;
}
