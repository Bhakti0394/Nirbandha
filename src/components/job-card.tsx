import type { CSSProperties } from "react";
import { Link } from "@tanstack/react-router";
import { Bookmark, BookmarkCheck, Building2, Clock, MapPin } from "lucide-react";
import type { Job } from "@/lib/jobs-data";
import { useAppState } from "@/lib/app-state";
import { JobTrustBadge } from "@/components/job-trust";
import { AccessStrip } from "@/components/access-strip";
import { fitReasonLine, formatPassportDate } from "@/lib/passport";
import { normalisePrefs } from "@/lib/prefs";

/**
 * One job card: BEST MATCH tag on the top card, serif title, company, city and
 * work mode as small icon chips, the shared AccessStrip, the trust pill, one
 * line that says why it fits, the posted date, Ask employer, a solid View job
 * pill and a round Save button. Every target is at least 48px tall with 8px
 * between targets.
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
  const reason = fitReasonLine(needs, job);
  const postedLabel = job.postedAt ? `Posted ${formatPassportDate(job.postedAt)}` : job.posted;

  return (
    <article
      data-job-card="true"
      data-job-id={job.id}
      data-best-match={bestMatch ? "true" : undefined}
      data-gaze-target="job-card"
      style={style}
      className={`job-card nb-card nb-fade-up p-2 sm:p-5 data-[active-card=true]:ring-2 data-[active-card=true]:ring-brand`}
      aria-labelledby={`job-${job.id}-title`}
    >
      <div className="flex flex-wrap items-start justify-between gap-[8px]">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-[8px]">
            <h3
              id={`job-${job.id}-title`}
              className="font-serif text-xl font-normal leading-tight text-foreground sm:text-2xl"
            >
              <Link
                to="/jobs/$jobId"
                params={{ jobId: job.id }}
                className="inline-flex min-h-[48px] items-center rounded hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {job.title}
              </Link>
            </h3>
          </div>

          <div className="mt-0.5 flex flex-wrap items-center gap-[3px] text-sm text-muted-foreground">
            {bestMatch ? (
              <span className="inline-flex items-center rounded-full bg-brand px-2.5 py-0.5 text-sm font-bold uppercase tracking-[0.08em] text-brand-foreground">
                Best match
              </span>
            ) : null}
            {job.sample ? (
              <span className="rounded-full border border-border bg-secondary px-2 py-0.5 text-sm font-medium text-foreground">
                Sample listing
              </span>
            ) : null}
            <span className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2 py-0.5 text-foreground">
              <Building2 aria-hidden="true" className="size-3.5" strokeWidth={1.8} />
              {job.company}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2 py-0.5 text-foreground">
              <MapPin aria-hidden="true" className="size-3.5" strokeWidth={1.8} />
              {job.city}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2 py-0.5 text-foreground">
              {job.workMode}
            </span>
            <span className="inline-flex items-center gap-1">
              <Clock aria-hidden="true" className="size-3.5" strokeWidth={1.8} />
              {postedLabel}
            </span>
            <JobTrustBadge job={job} />
          </div>
        </div>

        <button
          type="button"
          onClick={() => toggleSaved(job.id)}
          aria-pressed={saved}
          aria-label={
            saved
              ? `Remove ${job.title} at ${job.company} from saved jobs`
              : `Save ${job.title} at ${job.company}`
          }
          className="inline-flex h-[48px] w-[48px] shrink-0 items-center justify-center rounded-full border border-border bg-background text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {saved ? (
            <BookmarkCheck aria-hidden="true" className="size-5 text-brand" strokeWidth={1.8} />
          ) : (
            <Bookmark aria-hidden="true" className="size-5" strokeWidth={1.8} />
          )}
        </button>
      </div>

      <div className="mt-1" data-passport-strip="true">
        <AccessStrip job={job} needs={needs} />
      </div>

      {reason ? (
        <p className="mt-1 text-base text-foreground" data-fit-reason="true">
          {reason}
        </p>
      ) : (
        <p className="mt-1 text-base text-muted-foreground">
          Choose your needs above to see how this job fits you.
        </p>
      )}

      <div className="mt-1 flex flex-wrap items-center justify-end gap-[8px] border-t border-border/60 pt-1">
        <div className="flex flex-wrap items-center gap-[8px]">
          <Link
            to="/jobs/$jobId"
            params={{ jobId: job.id }}
            hash="ask-employer"
            data-ask-employer="true"
            aria-label={`Ask employer: ${job.title} at ${job.company}`}
            className="inline-flex min-h-[48px] items-center justify-center rounded-full border border-border bg-background px-3 text-base font-semibold text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-4"
          >
            Ask employer
          </Link>
          <Link
            to="/jobs/$jobId"
            params={{ jobId: job.id }}
            aria-label={`View job: ${job.title} at ${job.company}`}
            className="nb-btn-primary inline-flex min-h-[48px] items-center justify-center rounded-full px-4 text-base font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-5"
          >
            View job
          </Link>
        </div>
      </div>
    </article>
  );
}
