import { CheckCircle2, CircleHelp, XCircle } from "lucide-react";
import type { NeedOutcome } from "@/lib/passport";
import { STATUS_VIEW } from "@/lib/passport-view";
import { cn } from "@/lib/utils";

const STATUS_ICONS = {
  met: CheckCircle2,
  not_met: XCircle,
  unknown: CircleHelp,
} as const;

/** Status is always shown with icon, word and colour together. */
export function StatusChip({
  outcome,
  className,
  iconOnly = false,
}: {
  outcome: NeedOutcome;
  className?: string;
  iconOnly?: boolean;
}) {
  const view = STATUS_VIEW[outcome];
  const Icon = STATUS_ICONS[outcome];
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold text-foreground",
        view.chipClass,
        className,
      )}
    >
      <Icon aria-hidden="true" className={cn("size-3.5", view.iconClass)} />
      {iconOnly ? <span className="sr-only">{view.label}</span> : view.label}
    </span>
  );
}
