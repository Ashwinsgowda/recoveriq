"use client";

import * as React from "react";
import { loadSettings, saveSettings } from "@/services/settings-service";
import type { AppSettings } from "@/types/settings";

export type SaveState = "idle" | "saving" | "saved" | "error";

export function useSettings() {
  const [settings, setSettings] = React.useState<AppSettings | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<Error | null>(null);
  const [saveState, setSaveState] = React.useState<SaveState>("idle");
  const [saveError, setSaveError] = React.useState<string | null>(null);

  const load = React.useCallback(() => {
    setLoading(true);
    setError(null);
    loadSettings()
      .then(setSettings)
      .catch(setError)
      .finally(() => setLoading(false));
  }, []);

  React.useEffect(() => { load(); }, [load]);

  const save = React.useCallback(
    async (section: keyof AppSettings, patch: Partial<AppSettings[keyof AppSettings]>, requiresAuth = false) => {
      setSaveState("saving");
      setSaveError(null);
      const result = await saveSettings(section, patch, requiresAuth);
      if (result.ok) {
        setSettings(prev => prev ? { ...prev, [section]: { ...(prev[section] as object), ...patch } } : prev);
        setSaveState("saved");
        setTimeout(() => setSaveState("idle"), 3000);
      } else {
        setSaveState("error");
        setSaveError(result.error);
      }
    },
    [],
  );

  return { settings, loading, error, saveState, saveError, save, refetch: load };
}
