/**
 * Centralized design tokens for JS-side usage (charts, inline styles, canvas).
 * These mirror the CSS custom properties in `app/globals.css`.
 * Keep them in sync when the CSS tokens change.
 */

export const statuses = ["recovered", "failed", "pending", "neutral"] as const;
export type Status = (typeof statuses)[number];

/** Hex equivalents of the status tokens, for chart libraries that need concrete colors. */
export const statusColors: Record<Status, string> = {
  recovered: "#10b981",
  failed: "#ef4444",
  pending: "#f59e0b",
  neutral: "#71717a",
};

export const brandColors = {
  primary: "#10b981",
  sidebar: "#0f172a",
  canvas: "#ffffff",
} as const;
