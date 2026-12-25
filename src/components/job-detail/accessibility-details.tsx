import { useState } from "react";
import {
  Building2,
  ChevronDown,
  FileText,
  Laptop,
  MessageCircleQuestion,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { NEED_ICONS } from "@/lib/need-icons";
import { accessDetailGroups } from "@/lib/job-detail-view";
import type { Job } from "@/lib/jobs-data";
import { cn } from "@/lib/utils";

/**
 * Collapsed section that replaces the old "Accessibility & Inclusion" list and
 * "Workplace Compass". It lists only items the employer stated, de-duplicated,
 * with source and date, then one dashed row for what is not stated yet.
 */
export function AccessibilityDetails({
  job,
  unknownCount,
  onAsk,
  onEditNeeds,
}: {
  job: Job;
  unknownCount: number;
  onAsk: () => void;
  onEditNeeds: () => void;
}) {
  const [open, setOpen] = useState(false);
  const details = accessDetailGroups(job);

  return (
    <section
      aria-labelledby="access-details-heading"
      data-section="accessibility-details"
      data-expanded={open ? "true" : "false"}
      className="border border-border bg-card px-5 py-5 shadow-[0_12px_30px_-18px_rgba(20,35,31,0.28)] sm:px-8 sm:py-6"
      style={{ borderRadius: 28 }}
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <span
            aria-hidden="true"
            className="flex size-11 shrink-0 items-center justify-center rounded-[14px] border border-brand/30 bg-brand-soft text-brand-ink"
          >
            <FileText className="size-5" strokeWidth={1.8} />
          </span>
          <div className="min-w-0">
            <h2
              id="access-details-heading"
              className="font-serif text-2xl font-semibold leading-tight text-foreground sm:text-[28px]"
            >
              Accessibility details
            </h2>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-[13px] font-semibold text-foreground">
              <span className="rounded-full bg-secondary px-3 py-1">
                {details.stated} stated by the employer
              </span>
              <span className="rounded-full bg-secondary px-3 py-1">
                {details.notStated} not stated yet
              </span>
            </div>
          </div>
        </div>
        <button
          type="button"
          aria-expanded={open}
          aria-controls="access-details-panel"
          aria-label={open ? "Hide accessibility details" : "Show accessibility details"}
          onClick={() => setOpen((value) => !value)}
          className="flex size-12 shrink-0 items-center justify-center rounded-full border border-border bg-card text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronDown
            aria-hidden="true"
            className={cn("size-[22px] transition-transform", open && "rotate-180")}
          />
        </button>
      </div>

      <div id="access-details-panel" hidden={!open} className="mt-5">
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          Shown as supplied. Nirbandha does not verify them.
        </p>
        {details.groups.map((group) => {
          const GroupIcon =
            group.key === "work_mode" ? Laptop : group.key === "inclusion" ? Users : Building2;
          return (
            <div key={group.key} className="mt-5 first:mt-0" data-access-group={group.key}>
              <h3 className="text-[13px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                {group.title}
              </h3>
              <ul className="mt-1.5">
                {group.items.map((item) => {
                  const Icon = item.need ? NEED_ICONS[item.need] : GroupIcon;
                  return (
                    <li
                      key={item.label}
                      className="flex items-center justify-between gap-3 border-t border-border py-3 text-base"
                    >
                      <span className="flex min-w-0 items-center gap-2.5 font-semibold text-foreground">
                        <Icon
                          aria-hidden="true"
                          className="size-5 shrink-0 text-brand"
                          strokeWidth={1.8}
                        />
                        <span className="min-w-0">{item.label}</span>
                      </span>
                      <span className="shrink-0 text-right text-[13px] text-muted-foreground">
                        {item.sourceLabel} · {item.dateLabel}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}

        <div
          data-not-stated-row="true"
          className="mt-6 flex flex-wrap items-center justify-between gap-3.5 border-[1.5px] border-dashed border-input bg-background px-5 py-4"
          style={{ borderRadius: 20 }}
        >
          <div className="min-w-0">
            <strong className="text-[17px] font-semibold text-foreground">
              {details.notStated} things are not stated yet
            </strong>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Unknown never counts against a job. Pick what matters and ask once.
            </p>
          </div>
          {unknownCount > 0 ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-[48px] rounded-full border-foreground px-6 text-[15px] font-semibold"
              data-ask-employer-open="details"
              onClick={onAsk}
            >
              <MessageCircleQuestion aria-hidden="true" className="size-[18px]" />
              Choose what to ask
            </Button>
          ) : (
            <Button
              type="button"
              variant="outline"
              className="min-h-[48px] rounded-full border-foreground px-6 text-[15px] font-semibold"
              onClick={onEditNeeds}
            >
              Add your needs
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}
