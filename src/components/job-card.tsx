import { Link } from "@tanstack/react-router";
import { Building2, MapPin } from "lucide-react";
import type { Job } from "@/lib/jobs-data";
import { useAppState } from "@/lib/app-state";
import { accessibilityFit } from "@/lib/accessibility";
import { JobTrustBadge } from "@/components/job-trust";

/**
 * One compact card: title, company, city, work mode, a plain-language
 * summary of how many access needs are met, a small trust label and one
 * "View job" button. Gaze and hand-gesture hooks (data attributes and the
 * card click target) stay unchanged.
 */
export function JobCard({ job }: { job: Job }) {
  const { profile } = useAppState();
  const fit = accessibilityFit(profile.accessibilityPreferences, job);
  const answered = fit.availableCount + fit.notMetCount;

  const needsSummary = !fit.hasPreferences
    ? "Set your access needs to see what this role meets."
    : answered > 0
      ? `${fit.availableCount} of ${answered} answered needs met, ${fit.unknownCount} unknown.`
      : "The employer has not answered your needs yet.";

  return (
    <article
      data-job-card="true"
      data-job-id={job.id}
      data-gaze-target="job-card"
      className="nb-lift rounded-2xl border border-border bg-card p-5 shadow-[0_2px_8px_rgba(0,0,0,0.02)] hover:border-[#191716]/30 hover:shadow-[0_18px_40px_-26px_rgba(25,23,22,0.4)] data-[active-card=true]:ring-2 data-[active-card=true]:ring-brand data-[active-card=true]:border-brand"
      aria-labelledby={`job-${job.id}-title`}
    >
      <h3 id={`job-${job.id}-title`} className="font-serif text-xl font-normal text-foreground">
        <Link
          to="/jobs/$jobId"
          params={{ jobId: job.id }}
          className="hover:underline focus-visible:ring-2 focus-visible:ring-ring"
        >
          {job.title}
        </Link>
      </h3>

      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-stone-600 dark:text-stone-400">
        <span className="flex items-center gap-1 font-medium text-foreground">
          <Building2 aria-hidden="true" className="size-4 text-stone-500" />
          {job.company}
        </span>
        <span className="flex items-center gap-1">
          <MapPin aria-hidden="true" className="size-4 text-stone-500" />
          {job.city}
        </span>
        <span className="rounded-full border border-stone-300 px-2.5 py-0.5 text-xs dark:border-stone-700">
          {job.workMode}
        </span>
        {job.id.startsWith("demo-job-") && (
          <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-0.5 text-xs font-medium text-amber-800 dark:text-amber-200">
            Demo data
          </span>
        )}
      </div>

      <p className="mt-3 text-sm text-foreground">{needsSummary}</p>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-3">
        <JobTrustBadge job={job} />
        <Link
          to="/jobs/$jobId"
          params={{ jobId: job.id }}
          aria-label={`View job: ${job.title} at ${job.company}`}
          className="inline-flex min-h-9 items-center rounded-full border border-[#191716] bg-[#7BD3C2] px-4 py-1.5 text-xs font-semibold text-[#141817] shadow-[1px_1px_0px_#141817] transition-all hover:-translate-y-0.5 hover:bg-[#6ec2b1] active:translate-y-0"
        >
          View job
        </Link>
      </div>
    </article>
  );
}
