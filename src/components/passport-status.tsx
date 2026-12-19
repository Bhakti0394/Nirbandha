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
export function StatusChip({
  outcome,
  className,
  iconOnly = false,
  label,
  dataCardChip = false,
}: {
  outcome: NeedOutcome;
  className?: string;
  iconOnly?: boolean;
  label?: string;
  dataCardChip?: boolean;
}) {
  const view = STATUS_VIEW[outcome];
  const Icon = STATUS_ICONS[outcome];
  return (
    <span
      data-card-chip={dataCardChip ? "need" : undefined}
      data-status={outcome}
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-semibold text-foreground",
        view.chipClass,
        className,
      )}
    >
      <Icon aria-hidden="true" className={cn("size-4 shrink-0", view.iconClass)} />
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
