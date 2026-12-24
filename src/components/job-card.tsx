import type { CSSProperties } from "react";
import { Link } from "@tanstack/react-router";
import { Bookmark, BookmarkCheck } from "lucide-react";
import { jobSourceTag, type Job } from "@/lib/jobs-data";
import { useAppState } from "@/lib/app-state";
import { JobTrustBadge } from "@/components/job-trust";
import { AccessStrip } from "@/components/access-strip";
import { StatusChip } from "@/components/passport-status";
import { buildPassport, fitReasonLine, formatPassportDate } from "@/lib/passport";
import { normalisePrefs } from "@/lib/prefs";
import { shortNeedLabel } from "@/lib/need-icons";
import { companyInitials, fitRingValue, monogramTint } from "@/lib/job-card-view";

/**
 * One job card.
 *
 * Top row: monogram tile, serif title with a quiet meta line, the 76px fit
 * ring and the round save button. Then one need pill per saved need (icon and
 * text, never colour alone), the shared Passport summary line, one "why" line,
 * the trust pill and the two actions. Extra tags are capped so the card never
 * repeats the same fact twice.
 */
export function JobCard({
  job,
  bestMatch = false,
  style,
}: {
  job: Job;
  bestMatch?: boolean;
  style?: CSSProperties;
}) {
  const { profile, isSaved, toggleSaved } = useAppState();
  const needs = normalisePrefs(profile.accessibilityPreferences);
  const saved = isSaved(job.id);
  const passport = buildPassport(needs, job);
  const ring = fitRingValue(needs, job);
  const reason = fitReasonLine(needs, job);
  const postedLabel = job.postedAt ? `Posted ${formatPassportDate(job.postedAt)}` : job.posted;
  const tint = monogramTint(job.company);
  const initials = companyInitials(job.company);

  return (
    <article
      data-job-card="true"
      data-job-id={job.id}
      data-best-match={bestMatch ? "true" : undefined}
      data-gaze-target="job-card"
      style={style}
      className={`job-card nb-card nb-fade-up relative rounded-[28px] p-3 data-[active-card=true]:ring-2 data-[active-card=true]:ring-brand sm:p-6`}
      aria-labelledby={`job-${job.id}-title`}
    >
      {bestMatch ? (
        <span
          data-card-chip="best-match"
          className="absolute -top-3 left-5 inline-flex items-center rounded-full bg-brand px-3 py-0.5 text-sm font-bold uppercase tracking-[0.08em] text-brand-foreground"
        >
          Best match
        </span>
      ) : null}

      <div className="flex items-start gap-2 sm:gap-4">
        <div
          aria-hidden="true"
          className={`flex size-12 shrink-0 items-center justify-center rounded-2xl font-serif text-lg font-semibold sm:size-14 sm:text-xl ${tint}`}
        >
          {initials}
        </div>

        <div className="min-w-0 flex-1">
          <h3
            id={`job-${job.id}-title`}
            className="font-serif text-lg font-normal leading-tight text-foreground sm:text-2xl"
          >
            <Link
              to="/jobs/$jobId"
              params={{ jobId: job.id }}
              className="inline-flex min-h-[48px] items-center rounded hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {job.title}
            </Link>
          </h3>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-muted-foreground">
            <span>{job.company}</span>
            <span aria-hidden="true">·</span>
            <span>{job.city}</span>
            <span aria-hidden="true">·</span>
            <span>{job.workMode}</span>
            <span aria-hidden="true">·</span>
            <span>{postedLabel}</span>
            {jobSourceTag(job) ? (
              <span
                data-card-chip={job.sample || job.source === "static" ? "sample" : "employer"}
                className={
                  job.sample || job.source === "static"
                    ? "ml-1 inline-flex items-center rounded-full border border-dashed border-border px-2 py-0.5 text-sm text-muted-foreground"
                    : "ml-1 inline-flex items-center rounded-full border border-brand/40 bg-brand-soft px-2 py-0.5 text-sm font-medium text-brand-ink"
                }
              >
                {jobSourceTag(job)}
              </span>
            ) : null}
          </p>
        </div>

        <div className="flex shrink-0 flex-col items-center gap-1 sm:flex-row sm:items-center sm:gap-2">
          {passport.hasNeeds ? (
            <div
              className="flex flex-col items-center"
              data-fit-ring="true"
              data-fit-value={ring.short}
            >
              <div
                role="img"
                aria-label={ring.label}
                className="relative inline-flex size-14 items-center justify-center sm:size-[76px]"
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
                  className="absolute inset-0 flex items-center justify-center text-base font-semibold text-foreground"
                >
                  {ring.short}
                </span>
              </div>
              <span className="text-sm leading-none text-muted-foreground">confirmed</span>
            </div>
          ) : null}

          <button
            type="button"
            onClick={() => toggleSaved(job.id)}
            aria-pressed={saved}
            aria-label={
              saved
                ? `Remove ${job.title} at ${job.company} from saved jobs`
                : `Save ${job.title} at ${job.company}`
            }
            className="inline-flex h-[48px] w-[48px] shrink-0 items-center justify-center rounded-full border border-border bg-card text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {saved ? (
              <BookmarkCheck aria-hidden="true" className="size-5 text-brand" strokeWidth={1.8} />
            ) : (
              <Bookmark aria-hidden="true" className="size-5" strokeWidth={1.8} />
            )}
          </button>
        </div>
      </div>

      <div className="mt-2 sm:mt-4" data-passport-strip="true" data-need-pills="true">
        {passport.hasNeeds ? (
          <>
            <ul
              aria-label="Your needs for this job"
              className="grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap sm:gap-2"
            >
              {passport.entries.map((entry) => (
                <li key={entry.key} className="min-w-0">
                  <StatusChip
                    outcome={entry.outcome}
                    label={shortNeedLabel(entry.key)}
                    dataCardChip
                    className="w-full justify-start gap-1 px-2 py-0.5 text-sm sm:w-auto sm:gap-1.5 sm:px-3 sm:py-1.5"
                  />
                </li>
              ))}
            </ul>
            <div className="mt-1 sm:mt-3">
              <AccessStrip job={job} needs={needs} showBar={false} />
            </div>
          </>
        ) : (
          <p className="text-base text-muted-foreground">
            Set your access needs to see what this role meets.
          </p>
        )}
      </div>

      {reason ? (
        <p className="mt-1 text-sm text-foreground sm:text-base" data-fit-reason="true">
          {reason}
        </p>
      ) : null}

      <div className="mt-2 flex flex-col gap-2 border-t border-border/70 pt-2 sm:mt-4 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:pt-4">
        <div data-card-chip="trust" className="flex min-w-0 flex-wrap items-center gap-2">
          <JobTrustBadge job={job} />
        </div>
        <div className="flex w-full flex-row items-center gap-[8px] sm:w-auto">
          {passport.unknown > 0 ? (
            <Link
              to="/jobs/$jobId"
              params={{ jobId: job.id }}
              hash="ask-employer"
              data-ask-employer="true"
              aria-label={`Ask employer: ${job.title} at ${job.company}`}
              className="inline-flex min-h-[48px] flex-1 items-center justify-center rounded-full border border-border bg-card px-3 text-base font-semibold text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-none sm:px-5"
            >
              Ask employer
            </Link>
          ) : null}
          <Link
            to="/jobs/$jobId"
            params={{ jobId: job.id }}
            aria-label={`View job: ${job.title} at ${job.company}`}
            className="nb-btn-primary inline-flex min-h-[48px] flex-1 items-center justify-center rounded-full px-3 text-base font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-none sm:px-5"
          >
            View job
          </Link>
        </div>
      </div>
    </article>
  );
}
