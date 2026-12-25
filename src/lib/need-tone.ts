import type { NeedOutcome } from "./passport";

/**
 * Dark-surface tone for one Passport outcome. Colours are theme tokens, so the
 * featured card and the need tiles follow Sand, Midnight and Contrast.
 */
export const NEED_TONE: Record<NeedOutcome, { bg: string; border: string; fg: string }> = {
  met: {
    bg: "bg-[var(--jobs-tile-met-bg)]",
    border: "border-[color:var(--jobs-tile-met-border)]",
    fg: "text-[color:var(--jobs-tile-met-fg)]",
  },
  unknown: {
    bg: "bg-[var(--jobs-tile-wait-bg)]",
    border: "border-[color:var(--jobs-tile-wait-border)]",
    fg: "text-[color:var(--jobs-tile-wait-fg)]",
  },
  not_met: {
    bg: "bg-[var(--jobs-tile-miss-bg)]",
    border: "border-[color:var(--jobs-tile-miss-border)]",
    fg: "text-[color:var(--jobs-tile-miss-fg)]",
  },
};
