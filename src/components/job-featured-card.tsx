import { Link } from "@tanstack/react-router";
import { ArrowRight, Bookmark, BookmarkCheck } from "lucide-react";
import { jobSourceTag, type Job } from "@/lib/jobs-data";
import { useAppState } from "@/lib/app-state";
import { JobTrustBadge } from "@/components/job-trust";
import { NeedTile } from "@/components/need-tile";
import { FitRing } from "@/components/fit-ring";
import { buildPassport, formatPassportDate } from "@/lib/passport";
import { normalisePrefs } from "@/lib/prefs";
import { companyInitials, monogramTint } from "@/lib/job-card-view";
import { cn } from "@/lib/utils";

/**
 * The featured card: the first job in the sort order, on the dark surface.
 * Every number comes from buildPassport. "BEST MATCH" shows only when the card
 * really is the first job for saved needs, so the tag is never a claim.
 */
export function JobFeaturedCard({ job, bestMatch }: { job: Job; bestMatch: boolean }) {
  const { profile, isSaved, toggleSaved, hasApplied } = useAppState();
  const needs = normalisePrefs(profile.accessibilityPreferences);
  const passport = buildPassport(needs, job);
  const saved = isSaved(job.id);
  const applied = hasApplied(job.id);
  const isSample = job.sample === true || job.source === "static";
  const postedLabel = job.postedAt ? `Posted ${formatPassportDate(job.postedAt)}` : job.posted;
  const meta = [job.company, job.city, job.workMode, job.employment, job.experience, job.salary, postedLabel].filter(Boolean);

  return (
    <article
      data-job-card="true"
      data-job-id={job.id}
      data-featured-card="true"
      data-best-match={bestMatch ? "true" : undefined}
      data-jobs-dark="true"
      data-gaze-target="job-card"
      aria-labelledby={`job-${job.id}-title`}
      className="relative overflow-hidden rounded-[28px] border border-[color:var(--jobs-featured-line)] bg-[var(--jobs-featured-bg)] p-5 text-[color:var(--jobs-featured-fg)] shadow-[0_30px_70px_rgb(10_36_32/35%)] sm:p-8 lg:rounded-[40px] lg:p-10"
    >
      <div
        aria-hidden="true"
        data-jobs-gradient="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            "radial-gradient(520px 320px at 100% 0, var(--jobs-featured-glow), transparent 70%)",
        }}
      />

      <div className="relative flex flex-wrap items-center justify-between gap-5 sm:gap-6">
        <div className="flex min-w-0 flex-1 basis-[520px] items-center gap-4 sm:gap-5">
          <span
            aria-hidden="true"
            className={cn(
              "flex size-16 shrink-0 items-center justify-center rounded-[20px] font-serif text-[26px] font-semibold sm:size-[84px] sm:rounded-[24px] sm:text-[32px]",
              monogramTint(job.company),
            )}
          >
            {companyInitials(job.company)}
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              {bestMatch ? (
                <span
                  data-card-chip="best-match"
                  className="inline-flex items-center rounded-full bg-[var(--jobs-featured-accent)] px-3.5 py-[5px] text-[12px] font-bold uppercase tracking-[0.12em] text-[color:var(--jobs-featured-accent-fg)]"
                >
                  Best match
                </span>
              ) : null}
              {jobSourceTag(job) ? (
                <span
                  data-card-chip={isSample ? "sample" : "employer"}
                  className="inline-flex items-center rounded-full border border-dashed border-[color:var(--jobs-featured-line)] px-2.5 py-1 text-[12px] text-[color:var(--jobs-featured-soft)]"
                >
                  {jobSourceTag(job)}
                </span>
              ) : null}
            </div>
            <h2
              id={`job-${job.id}-title`}
              className="mt-2.5 font-serif text-[30px] font-semibold leading-[1.05] tracking-[-0.01em] sm:text-[38px] lg:text-[46px]"
            >
              <Link
                to="/jobs/$jobId"
                params={{ jobId: job.id }}
                className="inline-flex min-h-[48px] items-center rounded hover:underline focus-visible:outline-none focus-visible:ring-2"
              >
                {job.title}
              </Link>
            </h2>
            <p className="mt-2 flex flex-wrap gap-x-2 gap-y-1 text-[15px] text-[color:var(--jobs-featured-muted)] sm:text-base">
              {meta.map((item, index) => (
                <span key={item} className="inline-flex items-center gap-2">
                  {index > 0 ? <span aria-hidden="true">·</span> : null}
                  <span className={item === job.company ? "font-semibold" : undefined}>{item}</span>
                </span>
              ))}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4">
          {passport.hasNeeds ? <FitRing job={job} needs={needs} size={112} /> : null}
          <button
            type="button"
            onClick={() => toggleSaved(job.id)}
            aria-pressed={saved}
            aria-label={
              saved
                ? `Remove ${job.title} at ${job.company} from saved jobs`
                : `Save ${job.title} at ${job.company}`
            }
            className="inline-flex size-14 shrink-0 items-center justify-center rounded-full border border-[color:var(--jobs-featured-line)] text-[color:var(--jobs-featured-fg)] transition-colors hover:bg-[var(--jobs-tile-icon-bg)] focus-visible:outline-none focus-visible:ring-2"
          >
            {saved ? (
              <BookmarkCheck
                aria-hidden="true"
                className="size-6 text-[color:var(--jobs-featured-accent)]"
                strokeWidth={1.8}
              />
            ) : (
              <Bookmark aria-hidden="true" className="size-6" strokeWidth={1.8} />
            )}
          </button>
        </div>
      </div>

      {passport.hasNeeds ? (
        <ul
          aria-label="Your needs for this job"
          className="relative mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:flex lg:flex-wrap"
        >
          {passport.entries.map((entry) => (
            <NeedTile
              key={entry.key}
              need={entry.key}
              outcome={entry.outcome}
              className="lg:flex-1 lg:basis-[150px]"
            />
          ))}
        </ul>
      ) : (
        <p className="relative mt-5 text-base text-[color:var(--jobs-featured-muted)]">
          Set your access needs to see what this role meets.
        </p>
      )}

      <div className="relative mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-[color:var(--jobs-featured-line)] pt-5">
        <div className="max-w-[620px] text-base leading-[1.45] text-[color:var(--jobs-featured-muted)] sm:text-[17px]">
          {passport.hasNeeds ? (
            <>
              <strong className="text-[color:var(--jobs-featured-fg)]">
                {passport.met} confirmed, {passport.unknown} not stated yet.
              </strong>{" "}
              {passport.notMet > 0 ? `${passport.notMet} are not available. ` : ""}
              Ask before you apply.
            </>
          ) : (
            "Unknown needs never count against a job."
          )}
          <div className="mt-2 flex flex-wrap items-center gap-2" data-card-chip="trust">
            <JobTrustBadge job={job} />
          </div>
        </div>
        <div className="flex w-full flex-wrap gap-3 sm:w-auto">
          {passport.unknown > 0 ? (
            <Link
              to="/jobs/$jobId"
              params={{ jobId: job.id }}
              hash="ask-employer"
              data-ask-employer="true"
              aria-label={`Ask employer: ${job.title} at ${job.company}`}
              className="inline-flex min-h-[56px] flex-1 items-center justify-center rounded-full border-[1.5px] border-[color:var(--jobs-featured-outline)] px-6 text-base font-semibold text-[color:var(--jobs-featured-fg)] focus-visible:outline-none focus-visible:ring-2 sm:flex-none"
            >
              Ask employer
            </Link>
          ) : null}
          <Link
            to="/jobs/$jobId"
            params={{ jobId: job.id }}
            aria-label={`View job: ${job.title} at ${job.company}`}
            className="inline-flex min-h-[56px] flex-1 items-center justify-center gap-2.5 rounded-full bg-[var(--jobs-featured-accent)] px-7 text-base font-bold text-[color:var(--jobs-featured-accent-fg)] focus-visible:outline-none focus-visible:ring-2 sm:flex-none"
          >
            {applied ? "View job" : "View & apply"}
            <ArrowRight aria-hidden="true" className="size-5" strokeWidth={2.4} />
          </Link>
        </div>
      </div>
    </article>
  );
}
