import { STATUS_LABELS, type NeedOutcome } from "@/lib/passport";

export { STATUS_LABELS };

/**
 * Shared class names for the three Passport statuses. Text stays in foreground
 * colour for contrast; the icon, border and dot carry the colour.
 */
export const STATUS_VIEW: Record<
  NeedOutcome,
  { label: string; iconClass: string; chipClass: string; edgeClass: string; dotClass: string }
> = {
  met: {
    label: STATUS_LABELS.met,
    iconClass: "text-success",
    chipClass: "border-success/40 bg-success/10",
    edgeClass: "border-l-success",
    dotClass: "bg-success",
  },
  not_met: {
    label: STATUS_LABELS.not_met,
    iconClass: "text-destructive",
    chipClass: "border-destructive/40 bg-destructive/10",
    edgeClass: "border-l-destructive",
    dotClass: "bg-destructive",
  },
  unknown: {
    label: STATUS_LABELS.unknown,
    iconClass: "text-warning",
    chipClass: "border-warning/50 bg-warning/10",
    edgeClass: "border-l-warning",
    dotClass: "bg-warning",
  },
};
