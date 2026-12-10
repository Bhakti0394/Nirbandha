import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { MatchPill } from "@/components/match-insights";
import { ApplicationWizard } from "@/components/application-wizard";
import { useAppState } from "@/lib/app-state";
import { scoreJob } from "@/lib/matching";
import { getMyApplications } from "@/lib/jobs.functions";
import { useAuth } from "@/lib/auth-context";

export const Route = createFileRoute("/apply/$jobId")({
  head: () => ({
    meta: [
      { title: "Apply with Nirbandha" },
      {
        name: "description",
        content:
          "A guided, accessible application flow with identity and privacy control, optional accommodation requests and voice assistance.",
      },
      { property: "og:title", content: "Apply with Nirbandha" },
      {
        property: "og:description",
        content:
          "Complete your application step by step — you decide what is shared, what stays private.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ApplyPage,
});

function ApplyPage() {
  const { jobId } = Route.useParams();
  const { findJob, profile, hasApplied, publicJobsLoaded } = useAppState();
  const { user, isLoading: authLoading } = useAuth();
  const getMyApplicationsFn = useServerFn(getMyApplications);
  const [alreadyAppliedOnServer, setAlreadyAppliedOnServer] = useState(false);
  const [applicationCheckLoaded, setApplicationCheckLoaded] = useState(false);
  const job = findJob(jobId);

  useEffect(() => {
    if (authLoading || !user || user.role !== "candidate") {
      if (!authLoading) setApplicationCheckLoaded(true);
      return;
    }
    let cancelled = false;
    getMyApplicationsFn({ data: {} })
      .then((result) => {
        if (!cancelled && result.ok) {
          setAlreadyAppliedOnServer(
            result.applications.some((application) => application.jobId === jobId),
          );
        }
      })
      .catch(() => {
        // The submit endpoint still checks duplicates if the history request fails.
      })
      .finally(() => {
        if (!cancelled) setApplicationCheckLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [authLoading, getMyApplicationsFn, jobId, user]);

  const match = useMemo(() => (job ? scoreJob(profile, job) : null), [job, profile]);

  if (!job && !publicJobsLoaded) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12" role="status" aria-live="polite">
        <h1 className="text-2xl font-bold">Loading job details…</h1>
        <p className="mt-2 text-muted-foreground">Checking current employer listings.</p>
      </div>
    );
  }

  if (!job) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <h1 className="text-2xl font-bold">This job is no longer available</h1>
        <Button asChild className="mt-4">
          <Link to="/jobs" search={{ q: "" }}>
            Back to job search
          </Link>
        </Button>
      </div>
    );
  }

  if (job.source !== "employer") {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <h1 className="text-2xl font-bold">This sample listing is not connected to an employer</h1>
        <p className="mt-2 text-muted-foreground">
          Applications are sent to employers for jobs they post through Nirbandha. Choose an
          employer-posted role to submit a real application.
        </p>
        <Button asChild className="mt-4">
          <Link to="/jobs" search={{ q: "" }}>
            Browse jobs
          </Link>
        </Button>
      </div>
    );
  }

  const applied = hasApplied(job.id) || alreadyAppliedOnServer;

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
      <Link
        to="/jobs/$jobId"
        params={{ jobId: job.id }}
        className="text-sm font-medium text-brand hover:underline"
      >
        ← Back to job details
      </Link>
      <h1 className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-2xl font-bold tracking-tight sm:text-[1.65rem]">
        Apply with Nirbandha: {job.title}
      </h1>
      <p className="mt-2 text-muted-foreground">
        {job.company} • {job.city} • {job.workMode}
      </p>
      {match ? (
        <p className="mt-3">
          <MatchPill score={match.total} />
        </p>
      ) : null}
      {!applicationCheckLoaded ? (
        <div className="surface-card mt-6 p-5" role="status" aria-live="polite">
          Checking your application history…
        </div>
      ) : applied ? (
        <div className="surface-card mt-6 p-5">
          <h2 className="font-semibold">You have already applied to this role</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Check your application tracker for the latest status from the employer.
          </p>
          <Button asChild className="mt-3">
            <Link to="/applications">View my applications</Link>
          </Button>
        </div>
      ) : (
        <div className="mt-6">
          <ApplicationWizard job={job} />
        </div>
      )}
    </div>
  );
}
