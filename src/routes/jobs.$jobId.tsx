import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { Bookmark, BookmarkCheck, FileText, LayoutList } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getJob } from "@/lib/jobs-data";
import { useAppState } from "@/lib/app-state";
import { AccessibleJobView } from "@/components/accessible-job-view";
import { JobListen } from "@/components/job-listen";
import { AccessibilityPassportCard } from "@/components/accessibility-passport";
import { JobTrustBadge } from "@/components/job-trust";

export const Route = createFileRoute("/jobs/$jobId")({
  loader: ({ params }) => {
    const job = getJob(params.jobId);
    return job ? { job } : null;
  },
  head: ({ loaderData }) => {
    if (!loaderData) {
      return {
        meta: [{ title: "Job unavailable — Nirbandha" }, { name: "robots", content: "noindex" }],
      };
    }
    const { job } = loaderData;
    const title = `${job.title} at ${job.company} — Nirbandha`;
    const description = `${job.workMode} • ${job.city} • ${job.experience}. Accessibility details ${job.accessSource.toLowerCase()}.`;
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
      ],
    };
  },
  component: JobDetails,
});

function List({ items }: { items: string[] }) {
  return (
    <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
      {items.map((i) => (
        <li key={i}>{i}</li>
      ))}
    </ul>
  );
}

function JobDetails() {
  const data = Route.useLoaderData();
  const { jobId } = Route.useParams();
  const { isSaved, toggleSaved, hasApplied, findJob, publicJobsLoaded } = useAppState();
  const [accessibleView, setAccessibleView] = useState(false);
  const job = findJob(jobId) ?? data?.job;

  if (!job && !publicJobsLoaded) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12" role="status" aria-live="polite">
        <h1 className="text-2xl font-bold">Loading job details…</h1>
      </div>
    );
  }

  if (!job) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <h1 className="text-2xl font-bold">This job could not be found</h1>
        <p className="mt-2 text-muted-foreground">The listing may have been removed.</p>
        <Button asChild className="mt-4">
          <Link to="/jobs" search={{ q: "" }}>
            Back to job search
          </Link>
        </Button>
      </div>
    );
  }

  const saved = isSaved(job.id);
  const applied = hasApplied(job.id);

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
      <Link
        to="/jobs"
        search={{ q: "" }}
        className="text-sm font-medium text-foreground underline decoration-brand underline-offset-2"
      >
        ← Back to job search
      </Link>

      <header className="surface-card mt-4 p-5 sm:p-6">
        <h1 className="text-2xl font-bold sm:text-3xl">{job.title}</h1>
        <p className="mt-1.5 text-base font-medium text-foreground">{job.company}</p>
        <p className="mt-1 text-sm text-muted-foreground">
          {job.city} • {job.workMode} • {job.employment} • {job.experience}
          {job.salary ? ` • ${job.salary}` : ""}
        </p>
        <div className="mt-3">
          <JobTrustBadge job={job} />
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {applied ? (
            <Button asChild variant="secondary" className="min-h-11">
              <Link to="/applications">Applied — track application</Link>
            </Button>
          ) : (
            <Button asChild className="min-h-11">
              <Link to="/apply/$jobId" params={{ jobId: job.id }} data-hands-free-apply="true">
                Apply now
              </Link>
            </Button>
          )}
          <Button
            variant="outline"
            className="min-h-11"
            aria-pressed={saved}
            data-hands-free-save="true"
            onClick={() => toggleSaved(job.id)}
          >
            {saved ? <BookmarkCheck aria-hidden="true" /> : <Bookmark aria-hidden="true" />}
            {saved ? "Saved" : "Save job"}
          </Button>
        </div>
      </header>

      <div className="mt-6 space-y-4">
        <AccessibilityPassportCard job={job} />
      </div>

      <div className="mt-6">
        <JobListen job={job} />
      </div>

      <section aria-labelledby="desc-heading" className="surface-card mt-6 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="desc-heading" className="text-xl font-semibold">
            {accessibleView ? "Accessible view" : "About the role"}
          </h2>
          <Button
            variant={accessibleView ? "default" : "outline"}
            size="sm"
            className="min-h-11"
            aria-pressed={accessibleView}
            onClick={() => setAccessibleView((v) => !v)}
          >
            {accessibleView ? <FileText aria-hidden="true" /> : <LayoutList aria-hidden="true" />}
            {accessibleView ? "Original description" : "Accessible view"}
          </Button>
        </div>

        {accessibleView ? (
          <AccessibleJobView job={job} />
        ) : (
          <div className="mt-4 space-y-5">
            <div>
              <p className="text-sm">{job.about}</p>
            </div>
            {job.responsibilities.length ? (
              <div>
                <h3 className="text-sm font-semibold">Responsibilities</h3>
                <List items={job.responsibilities} />
              </div>
            ) : null}
            {job.requiredSkills.length ? (
              <div>
                <h3 className="text-sm font-semibold">Required skills</h3>
                <List items={job.requiredSkills} />
              </div>
            ) : null}
            {job.preferredSkills.length ? (
              <div>
                <h3 className="text-sm font-semibold">Preferred skills</h3>
                <List items={job.preferredSkills} />
              </div>
            ) : null}
          </div>
        )}
      </section>
    </div>
  );
}
