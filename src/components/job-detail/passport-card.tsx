import { BellRing, CheckCircle2, CircleHelp, MessageCircleQuestion, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { JobTrustBadge } from "@/components/job-trust";
import { NEED_ICONS } from "@/lib/need-icons";
import { passportCountsLine } from "@/lib/job-detail-view";
import { STATUS_LABELS, jobTrust, type Passport } from "@/lib/passport";
import type { AccessFeature, Job } from "@/lib/jobs-data";
import { cn } from "@/lib/utils";

const STATUS_ICON = {
  met: CheckCircle2,
  not_met: XCircle,
  unknown: CircleHelp,
} as const;

const TILE_TONE = {
  met: "border-brand/30 bg-brand-soft text-brand-ink",
  unknown: "border-warning/50 bg-warning/15 text-foreground",
  not_met: "border-destructive/40 bg-destructive/10 text-destructive",
} as const;

const STATUS_TEXT = {
  met: "text-success",
  unknown: "text-foreground",
  not_met: "text-destructive",
} as const;

/**
 * Right-column Accessibility Passport card, with the arch-shaped dark header.
 * Every number comes from the shared Passport built with buildPassport.
 */
export function JobPassportCard({
  job,
  passport,
  asked,
  onAsk,
  onEditNeeds,
  loading = false,
  answeredUpdate = false,
}: {
  job: Job;
  passport: Passport;
  asked: AccessFeature[];
  onAsk: () => void;
  onEditNeeds: () => void;
  loading?: boolean;
  /** True for a short time after a live employer answer updates the Passport. */
  answeredUpdate?: boolean;
}) {
  const trust = jobTrust(job);
  const counts = passportCountsLine(passport);
  const heading = passport.hasNeeds
    ? `${passport.met} of ${passport.total} confirmed`
    : "No needs set yet";

  return (
    <section
      id="passport-section"
      aria-labelledby="passport-heading"
      aria-busy={loading ? "true" : undefined}
      data-hands-free-read-target="passport"
      data-passport-card="true"
      data-jobs-dark="true"
      className="overflow-hidden rounded-[28px] border border-border bg-card shadow-[0_22px_50px_-24px_rgb(15_118_110/45%)]"
    >
      <div
        className="relative overflow-hidden bg-[var(--jobs-featured-bg)] px-5 pb-6 pt-7 text-[color:var(--jobs-featured-fg)] sm:px-7"
        style={{ borderRadius: "150px 150px 22px 22px" }}
      >
        <div
          aria-hidden="true"
          data-jobs-gradient="true"
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              "radial-gradient(280px 180px at 50% 0%, var(--jobs-featured-glow), transparent 72%)",
          }}
        />
        <span
          aria-hidden="true"
          data-jobs-glow="true"
          className="absolute left-1/2 top-3 size-2.5 -translate-x-1/2 rounded-full bg-[var(--jobs-arch-dot)] shadow-[0_0_0_5px_color-mix(in_oklab,var(--jobs-arch-dot)_30%,transparent)]"
        />
        <p className="relative text-center text-[11px] font-bold uppercase tracking-[0.16em] text-[color:var(--jobs-featured-soft)]">
          Accessibility Passport
        </p>
        <h2
          id="passport-heading"
          className="relative mt-2 text-center font-serif text-[27px] font-semibold leading-[1.1] sm:text-[31px]"
        >
          {heading}
        </h2>
        <p className="relative mt-2 text-center text-[13px] leading-relaxed text-[color:var(--jobs-featured-muted)]">
          {passport.hasNeeds
            ? "Unknown means the employer has not said yet. It is never counted as a no."
            : "Set your access needs to see how this job supports you. Unknown is never counted as a no."}
        </p>
      </div>

      <div className="px-5 pb-5 pt-1 sm:px-7 sm:pb-6">
        {passport.hasNeeds ? (
          <p className="sr-only" data-passport-counts="true">
            {counts}
          </p>
        ) : null}

        {answeredUpdate ? (
          <p
            data-passport-updated-by-answer="true"
            className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-brand/40 bg-brand-soft px-3 py-1 text-xs font-semibold text-brand-ink"
          >
            <BellRing aria-hidden="true" className="size-3.5" />
            Updated by an employer answer
          </p>
        ) : null}

        {passport.hasNeeds ? (
          <ul className="mt-1" aria-label="Your access needs for this job">
            {passport.entries.map((entry) => {
              const NeedIcon = NEED_ICONS[entry.key];
              const StatusIcon = STATUS_ICON[entry.outcome];
              const meta =
                entry.source === "not_stated"
                  ? "Not stated yet"
                  : `${entry.sourceLabel} · ${entry.dateLabel}`;
              const isAsked = entry.outcome === "unknown" && asked.includes(entry.key);
              return (
                <li
                  key={entry.key}
                  data-passport-entry={entry.key}
                  data-status={entry.outcome}
                  className="flex items-start gap-3 border-b border-border py-3.5 last:border-b-0"
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "flex size-10 shrink-0 items-center justify-center rounded-xl border",
                      TILE_TONE[entry.outcome],
                    )}
                  >
                    <NeedIcon className="size-5" strokeWidth={1.8} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                      <strong className="text-[15px] font-semibold text-foreground">
                        {entry.label}
                      </strong>
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 text-[13px] font-semibold",
                          STATUS_TEXT[entry.outcome],
                        )}
                      >
                        <StatusIcon aria-hidden="true" className="size-4" />
                        {STATUS_LABELS[entry.outcome]}
                      </span>
                    </div>
                    <p className="mt-1 text-[13px] leading-snug text-muted-foreground">
                      {meta}
                      {isAsked ? " · question sent" : ""}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : null}

        {passport.unknown > 0 ? (
          <Button
            type="button"
            className="mt-4 hidden min-h-[48px] w-full gap-2 rounded-full bg-brand text-brand-foreground hover:bg-brand/90 lg:inline-flex"
            data-ask-employer-open="passport"
            data-passport-primary="ask"
            onClick={onAsk}
          >
            <MessageCircleQuestion aria-hidden="true" className="size-[18px]" />
            Ask the employer
          </Button>
        ) : null}

        {!passport.hasNeeds ? (
          <Button
            type="button"
            className="mt-4 min-h-[48px] w-full rounded-full bg-brand text-brand-foreground hover:bg-brand/90"
            onClick={onEditNeeds}
          >
            Add your needs
          </Button>
        ) : null}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5">
          <div data-card-chip="trust">
            <JobTrustBadge job={job} />
          </div>
          <button
            type="button"
            onClick={onEditNeeds}
            className="inline-flex min-h-[48px] items-center rounded-full px-2 text-sm font-semibold text-brand underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2"
          >
            Edit needs
          </button>
        </div>
        <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
          Nirbandha does not verify employer claims. Answers to your questions are public to every
          candidate.
        </p>
        <span className="sr-only">Trust level: {trust.label}.</span>
      </div>
    </section>
  );
}
