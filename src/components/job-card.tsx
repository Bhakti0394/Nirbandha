import type { CSSProperties } from "react";
import { Link } from "@tanstack/react-router";
import { Bookmark, BookmarkCheck } from "lucide-react";
import { jobSourceTag, type Job } from "@/lib/jobs-data";
import { useAppState } from "@/lib/app-state";
import { JobTrustBadge } from "@/components/job-trust";
import { AccessStrip } from "@/components/access-strip";
import { FitRing } from "@/components/fit-ring";
import { StatusChip } from "@/components/passport-status";
import { buildPassport, formatPassportDate } from "@/lib/passport";
import { normalisePrefs } from "@/lib/prefs";
import { shortNeedLabel } from "@/lib/need-icons";
import { companyInitials, monogramTint } from "@/lib/job-card-view";

/**
 * One job in the results grid (every job after the featured one).
 *
 * Monogram, serif title, meta line, the fit ring and the save button; then one
 * compact pill per saved need with its status icon, the shared Passport
 * summary line, the sample tag and trust label, and the two actions.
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
  const { profile, isSaved, toggleSaved, hasApplied } = useAppState();
  const needs = normalisePrefs(profile.accessibilityPreferences);
  const saved = isSaved(job.id);
  const applied = hasApplied(job.id);
  const passport = buildPassport(needs, job);
  const postedLabel = job.postedAt ? `Posted ${formatPassportDate(job.postedAt)}` : job.posted;
  const tint = monogramTint(job.company);
  const initials = companyInitials(job.company);
  const isSample = job.sample === true || job.source === "static";

  return (
    <article
      data-job-card="true"
      data-job-id={job.id}
      data-best-match={bestMatch ? "true" : undefined}
      data-gaze-target="job-card"
      style={style}
      className="job-card nb-fade-up flex h-full flex-col gap-4 rounded-[32px] border border-border bg-card p-5 shadow-[0_14px_32px_rgb(20_35_31/7%)] sm:p-7"
      aria-labelledby={`job-${job.id}-title`}
    >
      <div className="flex items-center gap-3 sm:gap-4">
        <span
          aria-hidden="true"
          className={`flex size-[52px] shrink-0 items-center justify-center rounded-[16px] font-serif text-xl font-semibold sm:size-[60px] sm:rounded-[18px] sm:text-2xl ${tint}`}
        >
          {initials}
        </span>
        <div className="min-w-0 flex-1">
          <h3
            id={`job-${job.id}-title`}
            className="font-serif text-[22px] font-semibold leading-[1.1] text-foreground sm:text-[28px]"
          >
            <Link
              to="/jobs/$jobId"
              params={{ jobId: job.id }}
              className="inline-flex min-h-[48px] items-center rounded hover:underline focus-visible:outline-none"
            >
              {job.title}
            </Link>
          </h3>
          <p className="mt-1 text-[15px] text-muted-foreground">
            {job.company} · {job.city} · {postedLabel}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          {passport.hasNeeds ? (
            <FitRing job={job} needs={needs} size={64} className="sm:hidden" />
          ) : null}
          {passport.hasNeeds ? (
            <FitRing job={job} needs={needs} size={80} className="hidden sm:block" />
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
            className="inline-flex size-12 shrink-0 items-center justify-center rounded-full border border-border bg-background text-foreground transition-colors hover:bg-secondary focus-visible:outline-none"
          >
            {saved ? (
              <BookmarkCheck aria-hidden="true" className="size-5 text-brand" strokeWidth={1.8} />
            ) : (
              <Bookmark aria-hidden="true" className="size-5" strokeWidth={1.8} />
            )}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 text-sm font-medium text-foreground">
        {[job.workMode, job.employment, job.experience, job.salary].filter(Boolean).map((label,i) => <span key={i} className="rounded-full bg-secondary px-3 py-1.5">{label}</span>)}
      </div>
      {passport.hasNeeds ? (
        <ul
          aria-label="Your needs for this job"
          className="flex flex-wrap gap-2"
          data-need-pills="true"
        >
          {passport.entries.map((entry) => (
            <li key={entry.key} className="min-w-0">
              <StatusChip
                outcome={entry.outcome}
                label={shortNeedLabel(entry.key)}
                dataCardChip
                className="gap-1.5 px-3 py-1 text-[13px]"
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[15px] text-muted-foreground">
          Set your access needs to see what this role meets.
        </p>
      )}

      <div className="min-w-0 flex-1">
        <AccessStrip job={job} needs={needs} showBar={false} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-3 border-t border-border pt-4">
        <div className="flex min-w-0 flex-wrap items-center gap-2.5" data-card-chip="trust">
          {jobSourceTag(job) ? (
            <span
              data-card-chip={isSample ? "sample" : "employer"}
              className={
                isSample
                  ? "inline-flex items-center rounded-full border border-dashed border-border px-2.5 py-1 text-[12px] text-muted-foreground"
                  : "inline-flex items-center rounded-full border border-brand/40 bg-brand-soft px-2.5 py-1 text-[12px] font-medium text-brand-ink"
              }
            >
              {jobSourceTag(job)}
            </span>
          ) : null}
          <JobTrustBadge job={job} />
        </div>
        <div className="flex w-full flex-row items-center gap-2 sm:w-auto">
          {passport.unknown > 0 ? (
            <Link
              to="/jobs/$jobId"
              params={{ jobId: job.id }}
              hash="ask-employer"
              data-ask-employer="true"
              aria-label={`Ask employer: ${job.title} at ${job.company}`}
              className="inline-flex min-h-[48px] flex-1 items-center justify-center rounded-full border border-foreground bg-card px-4 text-[15px] font-semibold text-foreground transition-colors hover:bg-secondary focus-visible:outline-none sm:flex-none"
            >
              Ask employer
            </Link>
          ) : null}
          <Link
            to="/jobs/$jobId"
            params={{ jobId: job.id }}
            aria-label={`View job: ${job.title} at ${job.company}`}
            className="inline-flex min-h-[48px] flex-1 items-center justify-center rounded-full border border-foreground bg-foreground px-4 text-[15px] font-semibold text-background transition-opacity hover:opacity-90 focus-visible:outline-none sm:flex-none"
          >
            {applied ? "View job" : "View & apply"}
          </Link>
        </div>
      </div>
    </article>
  );
}
