import { CheckCircle2, CircleHelp, XCircle } from "lucide-react";
import type { NeedOutcome } from "@/lib/passport";
import { STATUS_VIEW } from "@/lib/passport-view";
import { cn } from "@/lib/utils";

const STATUS_ICONS = {
  met: CheckCircle2,
  not_met: XCircle,
  unknown: CircleHelp,
} as const;

/**
 * Status is always shown with icon, word and colour together. The optional
 * `label` replaces the status word with a need label (job card pills); the
 * status word stays available to screen readers.
 */
/** Token colours for the same chip on a dark surface (featured card). */
const DARK_CHIP: Record<NeedOutcome, string> = {
  met: "border-[color:var(--jobs-tile-met-border)] bg-[var(--jobs-tile-met-bg)] text-[color:var(--jobs-tile-met-fg)]",
  unknown:
    "border-[color:var(--jobs-tile-wait-border)] bg-[var(--jobs-tile-wait-bg)] text-[color:var(--jobs-tile-wait-fg)]",
  not_met:
    "border-[color:var(--jobs-tile-miss-border)] bg-[var(--jobs-tile-miss-bg)] text-[color:var(--jobs-tile-miss-fg)]",
};

export function StatusChip({
  outcome,
  className,
  iconOnly = false,
  label,
  dataCardChip = false,
  tone = "light",
}: {
  outcome: NeedOutcome;
  className?: string;
  iconOnly?: boolean;
  label?: string;
  dataCardChip?: boolean;
  /** "dark" keeps the same words and icons on a dark surface. */
  tone?: "light" | "dark";
}) {
  const view = STATUS_VIEW[outcome];
  const Icon = STATUS_ICONS[outcome];
  const dark = tone === "dark";
  return (
    <span
      data-card-chip={dataCardChip ? "need" : undefined}
      data-status={outcome}
      data-tone={dark ? "dark" : undefined}
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-semibold text-foreground",
        view.chipClass,
        dark && DARK_CHIP[outcome],
        className,
      )}
    >
      <Icon
        aria-hidden="true"
        className={cn("size-4 shrink-0", dark ? "text-current" : view.iconClass)}
      />
      {iconOnly ? (
        <span className="sr-only">{view.label}</span>
      ) : label ? (
        <>
          <span className="min-w-0">{label}</span>
          <span className="sr-only">: {view.label}</span>
        </>
      ) : (
        view.label
      )}
    </span>
  );
}
