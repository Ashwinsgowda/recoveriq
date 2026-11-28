"use client";

import * as React from "react";
import { CheckCircle2, Loader2, AlertCircle } from "lucide-react";
import { DataCard } from "@/components/ui/data-card";
import { SectionHeader } from "@/components/ui/section-header";
import type { SaveState } from "@/hooks/use-settings";
import { cn } from "@/lib/utils";

interface Props {
  title: string;
  description?: string;
  children: React.ReactNode;
  onSave: () => void;
  saveState: SaveState;
  saveError?: string | null;
  isPlaceholder?: boolean;
}

export function SettingsSection({ title, description, children, onSave, saveState, saveError, isPlaceholder }: Props) {
  return (
    <DataCard>
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <SectionHeader title={title} description={description} />
          </div>
          {isPlaceholder && (
            <span className="shrink-0 px-2 py-0.5 rounded text-xs font-medium bg-slate-100 text-slate-600 border border-slate-200">
              Placeholder
            </span>
          )}
        </div>

        {children}

        <div className="flex items-center justify-between pt-2 border-t border-[var(--color-border)]">
          <div className="text-xs">
            {saveState === "saved" && (
              <span className="flex items-center gap-1 text-emerald-600">
                <CheckCircle2 className="h-3.5 w-3.5" /> Saved
              </span>
            )}
            {saveState === "error" && (
              <span className="flex items-center gap-1 text-red-600">
                <AlertCircle className="h-3.5 w-3.5" /> {saveError ?? "Save failed"}
              </span>
            )}
          </div>

          <button
            onClick={onSave}
            disabled={saveState === "saving" || isPlaceholder}
            className={cn(
              "inline-flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-colors",
              isPlaceholder
                ? "bg-[var(--color-muted)] text-[var(--color-muted-foreground)] cursor-not-allowed"
                : "bg-[var(--color-primary)] text-[var(--color-primary-foreground)] hover:opacity-90 disabled:opacity-60",
            )}
          >
            {saveState === "saving" && <Loader2 className="h-4 w-4 animate-spin" />}
            {isPlaceholder ? "Not yet implemented" : saveState === "saving" ? "Saving…" : "Save changes"}
          </button>
        </div>
      </div>
    </DataCard>
  );
}

interface FieldProps {
  label: string;
  htmlFor?: string;
  hint?: string;
  children: React.ReactNode;
}

export function SettingsField({ label, htmlFor, hint, children }: FieldProps) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-2 items-start">
      <label htmlFor={htmlFor} className="text-sm font-medium text-[var(--color-foreground)] pt-1.5 md:col-span-1">
        {label}
        {hint && <p className="text-xs text-[var(--color-muted-foreground)] font-normal mt-0.5">{hint}</p>}
      </label>
      <div className="md:col-span-2">{children}</div>
    </div>
  );
}

export const inputClass =
  "w-full h-9 rounded-md border border-[var(--color-border)] bg-[var(--color-background)] px-3 text-sm text-[var(--color-foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--color-ring)] disabled:opacity-50 disabled:cursor-not-allowed";

export const toggleClass = (on: boolean) =>
  cn(
    "relative inline-flex h-5 w-9 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-[var(--color-ring)] focus:ring-offset-2",
    on ? "bg-[var(--color-primary)]" : "bg-[var(--color-muted)]",
  );
