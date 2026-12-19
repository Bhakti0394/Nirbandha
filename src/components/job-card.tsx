import { Link } from "@tanstack/react-router";
import { Bookmark, BookmarkCheck, Building2, Clock, MapPin } from "lucide-react";
import type { Job } from "@/lib/jobs-data";
import { useAppState } from "@/lib/app-state";
import { JobTrustBadge } from "@/components/job-trust";
import { AccessStrip } from "@/components/access-strip";
import { fitReasonLine, jobTrust } from "@/lib/passport";
import { formatPassportDate } from "@/lib/passport";

/**
 * One compact job card: title, company, city, work mode, a Sample tag for
 * built-in sample listings, the shared AccessStrip, the trust label, one clear
 * line that says why it fits, the posted date, a Save button and a View job
 * button. Every target is at least 48px tall with 8px between targets.
 */
export function JobCard({ job }: { job: Job }) {
  const { profile, isSaved, toggleSaved } = useAppState();
  const needs = profile.accessibilityPreferences;
  const saved = isSaved(job.id);
  const reason = fitReasonLine(needs, job);
  const trust = jobTrust(job);
  const postedLabel = job.postedAt ? `Posted ${formatPassportDate(job.postedAt)}` : job.posted;

  return (
    <article
      data-job-card="true"
      data-job-id={job.id}
      data-gaze-target="job-card"
      className="nb-lift rounded-2xl border border-border bg-card p-4 shadow-[0_2px_8px_rgba(0,0,0,0.02)] hover:border-foreground/30 sm:p-5 data-[active-card=true]:ring-2 data-[active-card=true]:ring-brand data-[active-card=true]:border-brand"
      aria-labelledby={`job-${job.id}-title`}
    >
      <div className="flex flex-wrap items-start justify-between gap-[8px]">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-[8px]">
            <h3
              id={`job-${job.id}-title`}
              className="font-serif text-xl font-normal text-foreground"
            >
              <Link
                to="/jobs/$jobId"
                params={{ jobId: job.id }}
                className="inline-flex min-h-[48px] items-center rounded hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {job.title}
              </Link>
            </h3>
            {job.sample ? (
              <span className="rounded-full border border-border bg-secondary px-2.5 py-0.5 text-base font-medium text-foreground">
                Sample
              </span>
            ) : null}
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-base text-muted-foreground">
            <span className="flex items-center gap-1 font-medium text-foreground">
              <Building2 aria-hidden="true" className="size-4" />
              {job.company}
            </span>
            <span className="flex items-center gap-1">
              <MapPin aria-hidden="true" className="size-4" />
              {job.city}
            </span>
            <span className="rounded-full border border-border px-2.5 py-0.5 text-base text-foreground">
              {job.workMode}
            </span>
            <span className="flex items-center gap-1">
              <Clock aria-hidden="true" className="size-4" />
              {postedLabel}
            </span>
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
            <BookmarkCheck aria-hidden="true" className="size-5 text-brand" />
          ) : (
            <Bookmark aria-hidden="true" className="size-5" />
          )}
        </button>
      </div>

      <div className="mt-3" data-passport-strip="true">
        <AccessStrip job={job} needs={needs} />
      </div>

      {reason ? (
        <p className="mt-2 text-base text-foreground" data-fit-reason="true">
          {reason}
        </p>
      ) : (
        <p className="mt-2 text-base text-muted-foreground">
          Choose your needs above to see how this job fits you.
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-3">
        <div className="flex flex-wrap items-center gap-[8px]">
          <JobTrustBadge job={job} />
          {trust.confirmations > 0 ? (
            <span className="text-base text-muted-foreground">
              {trust.confirmations} candidate{trust.confirmations === 1 ? "" : "s"} confirmed
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-[8px]">
          <Link
            to="/jobs/$jobId"
            params={{ jobId: job.id }}
            hash="ask-employer"
            data-ask-employer="true"
            aria-label={`Ask employer: ${job.title} at ${job.company}`}
            className="inline-flex min-h-[48px] items-center justify-center rounded-full border border-border bg-background px-5 py-2 text-base font-semibold text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Ask employer
          </Link>
          <Link
            to="/jobs/$jobId"
            params={{ jobId: job.id }}
            aria-label={`View job: ${job.title} at ${job.company}`}
            className="inline-flex min-h-[48px] items-center justify-center rounded-full border border-[#191716] bg-[#7BD3C2] px-5 py-2 text-base font-semibold text-[#141817] shadow-[1px_1px_0px_#141817] transition-all hover:-translate-y-0.5 hover:bg-[#6ec2b1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:translate-y-0"
          >
            View job
          </Link>
        </div>
      </div>
    </article>
  );
}
