import { CheckCircle2, CircleHelp, XCircle } from "lucide-react";
import { NEED_ICONS, shortNeedLabel } from "@/lib/need-icons";
import { STATUS_LABELS, type NeedOutcome } from "@/lib/passport";
import type { AccessFeature } from "@/lib/jobs-data";
import { cn } from "@/lib/utils";

const STATUS_ICON = {
  met: CheckCircle2,
  unknown: CircleHelp,
  not_met: XCircle,
} as const;

/** Dark-surface tone for one Passport outcome. Colours are theme tokens. */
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

/**
 * One need on the dark featured card: icon, need name and the Passport status
 * with an icon and a word (never colour alone). It shows the same outcome as
 * the shared Passport; it only changes the surface.
 */
export function NeedTile({
  need,
  outcome,
  className,
}: {
  need: AccessFeature;
  outcome: NeedOutcome;
  className?: string;
}) {
  const Icon = NEED_ICONS[need];
  const StatusIcon = STATUS_ICON[outcome];
  const tone = NEED_TONE[outcome];
  return (
    <li
      data-need-tile="true"
      data-need={need}
      data-status={outcome}
      className={cn("rounded-[22px] border p-4 text-[color:var(--jobs-featured-fg)]", tone.bg, tone.border, className)}
    >
      <span
        aria-hidden="true"
        className="flex size-10 items-center justify-center rounded-xl bg-[var(--jobs-tile-icon-bg)]"
      >
        <Icon className={cn("size-[22px]", tone.fg)} strokeWidth={1.8} />
      </span>
      <span className="mt-3 block text-[15px] font-semibold leading-[1.25]">
        {shortNeedLabel(need)}
      </span>
      <span className={cn("mt-1.5 inline-flex items-center gap-1.5 text-[13px] font-bold", tone.fg)}>
        <StatusIcon aria-hidden="true" className="size-4" strokeWidth={2.2} />
        {STATUS_LABELS[outcome]}
      </span>
    </li>
  );
}
