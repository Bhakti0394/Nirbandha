import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import {
  Bookmark,
  BookmarkCheck,
  ChevronDown,
  FileText,
  LayoutList,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { getJob } from "@/lib/jobs-data";
import { useAppState } from "@/lib/app-state";
import { MatchScoreCard, WhyThisJob } from "@/components/match-insights";
import { scoreJob } from "@/lib/matching";
import { accessibilityFit } from "@/lib/accessibility";
import { AccessibilityFitCard, AccessibilityTransparencyCard } from "@/components/transparency";
import { AccessibleJobView } from "@/components/accessible-job-view";
import { JobListen } from "@/components/job-listen";
import { BeforeYouApply } from "@/components/before-you-apply";
import { EmployerInclusionCard } from "@/components/employer-inclusion";
import { WorkplaceCompass } from "@/components/workplace-compass";
import { ConfidenceCheck } from "@/components/confidence-check";
import { EmployerAccessibilityAuditModal } from "@/components/employer-accessibility-audit";
import { MatchExplainerModal } from "@/components/match-explainer-modal";
import { CommuteAccessibilityCard } from "@/components/commute-accessibility-card";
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
  const { isSaved, toggleSaved, hasApplied, findJob, profile, publicJobsLoaded } = useAppState();
  const [accessibleView, setAccessibleView] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);
  const [explainOpen, setExplainOpen] = useState(false);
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

  const match = scoreJob(profile, job);
  const fit = accessibilityFit(profile.accessibilityPreferences, job);
  const saved = isSaved(job.id);
  const applied = hasApplied(job.id);

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
      <Link
        to="/jobs"
        search={{ q: "" }}
        className="text-sm font-medium text-brand hover:underline"
      >
        ← Back to job search
      </Link>

      <EmployerAccessibilityAuditModal job={job} open={auditOpen} onOpenChange={setAuditOpen} />
      <MatchExplainerModal
        match={match}
        open={explainOpen}
        onOpenChange={setExplainOpen}
        accessibilityFitScore={fit.score}
      />

      {/* Title, company and the two primary actions */}
      <header className="surface-card mt-4 p-5 sm:p-6">
        <h1 className="text-2xl font-bold sm:text-3xl">{job.title}</h1>
        <p className="mt-1.5 text-base font-medium text-foreground">{job.company}</p>
        <p className="mt-1 text-sm text-muted-foreground">
          {job.city} • {job.workMode} • {job.employment} • {job.experience}
          {job.salary ? ` • ${job.salary}` : ""}
        </p>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <JobTrustBadge job={job} />
          {job.id.startsWith("demo-job-") && (
            <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-0.5 text-xs font-medium text-amber-800 dark:text-amber-200">
              Demo data
            </span>
          )}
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

      {/* Accessibility Passport — the main section */}
      <section aria-labelledby="passport-heading" className="mt-6">
        <h2 id="passport-heading" className="mb-3 font-serif text-2xl font-normal">
          Accessibility Passport
        </h2>
        <div className="space-y-4">
          <AccessibilityPassportCard job={job} />
          <AccessibilityFitCard job={job} preferences={profile.accessibilityPreferences} />
          <AccessibilityTransparencyCard job={job} />
          <WorkplaceCompass job={job} />
          <div>
            <Button
              type="button"
              variant="outline"
              className="min-h-11 gap-1.5"
              onClick={() => setAuditOpen(true)}
            >
              <ShieldCheck className="size-4 text-brand" />
              Accessibility checklist
            </Button>
          </div>
        </div>
      </section>

      {/* Listen */}
      <div className="mt-6">
        <JobListen job={job} />
      </div>

      {/* Before You Apply */}
      <div className="mt-6 flex flex-wrap gap-2">
        <BeforeYouApply job={job} profile={profile} />
      </div>

      {/* About the role */}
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
        <p className="mt-1 text-xs text-muted-foreground">
          Accessible view restructures the same information into short, labelled sections. The
          original description stays available.
        </p>

        {accessibleView ? (
          <AccessibleJobView job={job} />
        ) : (
          <div className="mt-4 space-y-5">
            <div>
              <p className="text-sm">{job.about}</p>
            </div>
            <div>
              <h3 className="text-sm font-semibold">Responsibilities</h3>
              <List items={job.responsibilities} />
            </div>
            <div>
              <h3 className="text-sm font-semibold">Required skills</h3>
              <List items={job.requiredSkills} />
            </div>
            <div>
              <h3 className="text-sm font-semibold">Preferred skills</h3>
              <List items={job.preferredSkills} />
            </div>
          </div>
        )}
      </section>

      {/* Why this match — collapsed */}
      <details className="surface-card mt-6 p-5">
        <summary className="flex cursor-pointer items-center gap-2 text-xl font-semibold">
          <ChevronDown aria-hidden="true" className="size-5 shrink-0" />
          Why this match
        </summary>
        <div className="mt-4 space-y-4">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-8 gap-1 text-xs font-semibold text-brand hover:underline"
            onClick={() => setExplainOpen(true)}
          >
            <Sparkles className="size-3.5" />
            Explain match
          </Button>
          <MatchScoreCard match={match} />
          <WhyThisJob match={match} />
          <ConfidenceCheck job={job} profile={profile} />
        </div>
      </details>

      {/* More — collapsed */}
      <details className="surface-card mt-4 p-5">
        <summary className="flex cursor-pointer items-center gap-2 text-xl font-semibold">
          <ChevronDown aria-hidden="true" className="size-5 shrink-0" />
          More
        </summary>
        <div className="mt-4 space-y-4">
          <CommuteAccessibilityCard job={job} profile={profile} />
          <EmployerInclusionCard job={job} />

          <div className="surface-card p-5">
            <h2 className="text-lg font-semibold">Job summary</h2>
            <dl className="mt-3 space-y-3 text-sm">
              {[
                ["Salary", job.salary ?? "Not disclosed"],
                ["Location", job.city],
                ["Work mode", job.workMode],
                ["Experience", job.experience],
                ["Employment", job.employment],
                ["Category", job.category],
                ["Posted", job.posted],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd className="font-medium">{v}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-4 text-xs text-muted-foreground">
              You never need to disclose disability or gender identity to apply.
            </p>
          </div>
        </div>
      </details>
    </div>
  );
}
