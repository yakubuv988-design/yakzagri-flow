"use client";

import React from "react";

// ─── Shared status → style mapping ────────────────────────────────────────────
// Single source of truth for status badge styling across /assets, /trades and
// /dashboard. Uses semantic CSS variable tokens only (no hardcoded hex colors)
// so badges react to theme customizations and high-contrast overrides.

export type StatusTone =
  | "success"
  | "warning"
  | "danger"
  | "info"
  | "neutral";

export interface StatusStyle {
  tone: StatusTone;
  label: string;
  className: string;
}

const TONE_CLASSES: Record<StatusTone, string> = {
  success: "text-success bg-status-success/15 border-status-success/30",
  warning: "text-warning bg-status-warning/15 border-status-warning/30",
  danger: "text-danger bg-status-danger/15 border-status-danger/30",
  info: "text-info bg-status-info/15 border-status-info/30",
  neutral: "text-text-secondary bg-surface-2 border-border-default",
};

const TONE_DOT_CLASSES: Record<StatusTone, string> = {
  success: "bg-status-success",
  warning: "bg-status-warning",
  danger: "bg-status-danger",
  info: "bg-status-info",
  neutral: "bg-text-muted",
};

const STATUS_MAP: Record<string, { tone: StatusTone; label: string }> = {
  // active-ish
  active: { tone: "success", label: "Active" },
  funded: { tone: "success", label: "Funded" },
  delivered: { tone: "success", label: "Delivered" },
  released: { tone: "success", label: "Released" },
  in_transit: { tone: "info", label: "In Transit" },
  // pending-ish
  created: { tone: "warning", label: "Pending" },
  pending: { tone: "warning", label: "Pending" },
  // completed-ish
  completed: { tone: "info", label: "Completed" },
  settled: { tone: "info", label: "Settled" },
  resolved: { tone: "info", label: "Resolved" },
  // disputed
  disputed: { tone: "danger", label: "Disputed" },
  // terminal / inactive
  cancelled: { tone: "neutral", label: "Cancelled" },
  expired: { tone: "neutral", label: "Expired" },
};

const FALLBACK: { tone: StatusTone; label: string } = {
  tone: "neutral",
  label: "Unknown",
};

/**
 * Resolve a status string to its shared style descriptor.
 * Unknown statuses fall back to a neutral tone with a title-cased label.
 */
export function getStatusStyle(status: string | null | undefined): StatusStyle {
  const key = (status ?? "").toLowerCase().trim();
  const entry = STATUS_MAP[key] ?? {
    tone: FALLBACK.tone,
    label: key ? key.charAt(0).toUpperCase() + key.slice(1) : FALLBACK.label,
  };
  return {
    tone: entry.tone,
    label: entry.label,
    className: TONE_CLASSES[entry.tone],
  };
}

/** Convenience helper returning just the Tailwind class string. */
export function getStatusBadgeClasses(status: string | null | undefined): string {
  return getStatusStyle(status).className;
}

/** Convenience helper returning the background class for a status dot. */
export function getStatusDotClasses(status?: string | null): string {
  return TONE_DOT_CLASSES[getStatusStyle(status).tone];
}

// ─── Component ────────────────────────────────────────────────────────────────

export interface StatusBadgeProps {
  status: string | null | undefined;
  className?: string;
}

export function StatusBadge({ status, className = "" }: StatusBadgeProps) {
  const { label, className: toneClass } = getStatusStyle(status);
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${toneClass} ${className}`.trim()}
    >
      {label}
    </span>
  );
}

export default StatusBadge;
