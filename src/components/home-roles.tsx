import { useMemo } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { useAppState } from "@/lib/app-state";
import type { Job } from "@/lib/jobs-data";
import { isLiveJob, fitSummaryLine } from "@/lib/home-dashboard";
import { normalisePrefs } from "@/lib/prefs";
import { buildPassport } from "@/lib/passport";
import { fitRingValue, companyInitials, monogramTint } from "@/lib/job-card-view";
import { shortNeedLabel } from "@/lib/need-icons";
import { rankFitJobs } from "@/lib/resume-fit";
import { StatusChip } from "@/components/passport-status";
import { cn } from "@/lib/utils";

/**
 * "Roles that fit you": up to three real jobs, best fit first. The fit ring
 * and the need pills come from buildPassport, so they match the job page.
 */
export function HomeRoles({ onSetNeeds }: { onSetNeeds: () => void }) {
  const { profile, allJobs } = useAppState();
  const needs = useMemo(
    () => normalisePrefs(profile.accessibilityPreferences),
    [profile.accessibilityPreferences],
  );
  const roles = useMemo(() => rankFitJobs(profile, allJobs, 3), [profile, allJobs]);
  const liveCount = useMemo(() => allJobs.filter(isLiveJob).length, [allJobs]);

  return (
    <section
      aria-labelledby="home-roles-heading"
      data-home-roles="true"
      className="mx-auto mt-12 max-w-[1344px] px-5 sm:px-12 md:mt-16"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[13px] font-bold uppercase tracking-[0.14em] text-brand-ink">
            Matched to your needs
          </p>
          <h2
            id="home-roles-heading"
            className="mt-2 font-display text-3xl font-semibold tracking-[-0.01em] text-foreground sm:text-4xl lg:text-[44px]"
          >
            Roles that fit you
          </h2>
        </div>
        <Link
          to="/jobs"
          search={{ q: "" }}
          data-see-all-jobs="true"
          className="inline-flex min-h-12 items-center gap-2 text-base font-semibold text-brand-ink hover:underline"
        >
          See all {liveCount} jobs
          <ArrowRight aria-hidden="true" className="size-5" strokeWidth={2.4} />
        </Link>
      </div>

      {roles.length === 0 ? (
        <p className="mt-6 rounded-[32px] border border-border bg-card p-7 text-base text-muted-foreground">
          No open roles right now. New jobs appear here as soon as an employer publishes them.
        </p>
      ) : (
        <div className="mt-7 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {roles.map(({ job }, index) => (
            <RoleCard
              key={job.id}
              job={job}
              needs={needs}
              bestMatch={index === 0}
              onSetNeeds={onSetNeeds}
            />
          ))}
        </div>
      )}
    </section>
  );
}

function RoleCard({
  job,
  needs,
  bestMatch,
  onSetNeeds,
}: {
  job: Job;
  needs: string[];
  bestMatch: boolean;
  onSetNeeds: () => void;
}) {
  const passport = buildPassport(needs, job);
  const ring = fitRingValue(needs, job);
  const hasNeeds = passport.hasNeeds;

  return (
    <article
      data-home-role="true"
      data-job-id={job.id}
      data-best-match={bestMatch ? "true" : undefined}
      className={cn(
        "job-card nb-card relative flex flex-col gap-[18px] rounded-[32px] bg-card p-6 text-foreground sm:p-7",
        bestMatch
          ? "border-2 border-brand shadow-[0_26px_56px_color-mix(in_oklab,var(--color-brand)_22%,transparent)]"
          : "border border-border",
      )}
    >
      {bestMatch && (
        <span
          data-best-ribbon="true"
          className="absolute -top-3 left-6 inline-flex rounded-full bg-brand px-3.5 py-1 text-xs font-semibold uppercase tracking-[0.12em] text-brand-foreground"
        >
          Best match
        </span>
      )}

      <div className="flex items-center gap-3.5">
        <span
          aria-hidden="true"
          className={cn(
            "flex size-12 shrink-0 items-center justify-center rounded-2xl font-display text-xl font-semibold sm:size-14 sm:text-[22px]",
            monogramTint(job.company),
          )}
        >
          {companyInitials(job.company)}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-xl font-semibold leading-tight sm:text-2xl">
            <Link
              to="/jobs/$jobId"
              params={{ jobId: job.id }}
              className="inline-flex min-h-12 items-center hover:underline"
            >
              {job.title}
            </Link>
          </h3>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {job.company} · {job.city} · {job.workMode}
          </p>
        </div>
        {hasNeeds && (
          <div
            className="flex shrink-0 flex-col items-center"
            data-fit-ring="true"
            data-fit-value={ring.short}
          >
            <div
              role="img"
              aria-label={ring.label}
              className="relative inline-flex size-[68px] items-center justify-center sm:size-[76px]"
            >
              <svg viewBox="0 0 76 76" aria-hidden="true" className="size-full -rotate-90">
                <circle
                  cx="38"
                  cy="38"
                  r="31"
                  fill="none"
                  strokeWidth="6"
                  className="stroke-ring-track"
                />
                <circle
                  cx="38"
                  cy="38"
                  r="31"
                  fill="none"
                  strokeWidth="6"
                  strokeLinecap="round"
                  className="stroke-brand"
                  strokeDasharray={2 * Math.PI * 31}
                  strokeDashoffset={2 * Math.PI * 31 * (1 - ring.fraction)}
                />
              </svg>
              <span
                aria-hidden="true"
                className="absolute inset-0 flex items-center justify-center text-lg font-semibold"
              >
                {ring.short}
              </span>
            </div>
            <span className="-mt-1 text-[11px] leading-none text-muted-foreground">confirmed</span>
          </div>
        )}
      </div>

      {hasNeeds ? (
        <>
          <ul aria-label="Your needs for this job" className="flex flex-wrap gap-2">
            {passport.entries.map((entry) => (
              <li key={entry.key} className="min-w-0">
                <StatusChip
                  outcome={entry.outcome}
                  label={shortNeedLabel(entry.key)}
                  className="gap-1 px-2.5 py-1 text-[13px]"
                />
              </li>
            ))}
          </ul>
          <p data-fit-summary="true" className="text-[15px] leading-[1.45] text-muted-foreground">
            {fitSummaryLine(passport.met, passport.notMet, passport.unknown)}
          </p>
        </>
      ) : (
        <div>
          <p className="text-[15px] leading-[1.45] text-muted-foreground">
            Set your access needs to see how this role fits you.
          </p>
          <button
            type="button"
            onClick={onSetNeeds}
            className="mt-3 inline-flex min-h-12 items-center rounded-full border border-foreground px-5 text-sm font-semibold text-foreground hover:bg-secondary"
          >
            Set my access needs
          </button>
        </div>
      )}

      <div className="mt-auto flex flex-wrap gap-2.5">
        <Link
          to="/jobs/$jobId"
          params={{ jobId: job.id }}
          hash="ask-employer"
          aria-label={`Ask employer about access for ${job.title}`}
          className="inline-flex min-h-12 items-center justify-center rounded-full border border-foreground px-5 text-[15px] font-semibold text-foreground transition-colors hover:bg-secondary"
        >
          Ask employer
        </Link>
        <Link
          to="/jobs/$jobId"
          params={{ jobId: job.id }}
          aria-label={`View job: ${job.title} at ${job.company}`}
          className="nb-btn-primary inline-flex min-h-12 items-center justify-center rounded-full px-5 text-[15px] font-semibold"
        >
          View job
        </Link>
      </div>
    </article>
  );
}
