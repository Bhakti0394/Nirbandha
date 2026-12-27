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
import { useLiveJob } from "@/lib/use-live-job";
import { Briefcase, ArrowLeft, ShieldCheck } from "lucide-react";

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
  const { profile } = useAppState();
  const { user, isLoading: authLoading } = useAuth();
  const getMyApplicationsFn = useServerFn(getMyApplications);
  const [alreadyAppliedOnServer, setAlreadyAppliedOnServer] = useState(false);
  const [applicationCheckLoaded, setApplicationCheckLoaded] = useState(false);
  const availability = useLiveJob(jobId);
  const job = availability.job;

  useEffect(() => {
    if (authLoading || !user || user.role !== "candidate") {
      if (!authLoading) setApplicationCheckLoaded(true);
      return;
    }
    let cancelled = false;
    setApplicationCheckLoaded(false);
    setAlreadyAppliedOnServer(false);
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

  if (!job && availability.state === "loading") {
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
        <h1 className="text-2xl font-bold">{availability.state === "error" ? "Could not verify this job" : "This job is no longer available"}</h1>
        <p className="mt-2 text-muted-foreground">{availability.state === "error" ? "Check your connection and try again." : "The employer is no longer accepting applications for this listing."}</p>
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

  const applied = alreadyAppliedOnServer;

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <Link
        to="/jobs/$jobId"
        params={{ jobId: job.id }}
        className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-brand hover:underline"
      >
        <ArrowLeft className="size-4" aria-hidden="true" /> Back to job details
      </Link>
      <header className="mt-3 rounded-3xl border border-border bg-card p-5 sm:p-7">
        <div className="flex items-start gap-4">
          <div className="grid size-12 shrink-0 place-items-center rounded-2xl bg-brand-soft text-brand"><Briefcase aria-hidden="true" className="size-6"/></div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-brand">Applying to</p>
            <h1 className="mt-1 font-serif text-3xl font-semibold leading-tight text-foreground sm:text-4xl">{job.title}</h1>
            <p className="mt-2 text-muted-foreground">{job.company} · {job.city} · {job.workMode}</p>
            {match ? <div className="mt-3"><MatchPill score={match.total}/></div> : null}
          </div>
        </div>
        <p className="mt-4 flex items-center gap-2 border-t border-border pt-4 text-sm text-muted-foreground"><ShieldCheck className="size-4 shrink-0 text-brand" aria-hidden="true"/> Your accessibility information is shared only when you choose.</p>
      </header>
      {authLoading || !applicationCheckLoaded ? (
        <div className="surface-card mt-6 p-5" role="status" aria-live="polite">
          Checking your application history…
        </div>
      ) : !user || user.role !== "candidate" ? (
        <div className="surface-card mt-6 p-5"><h2 className="font-semibold">Sign in as a job seeker to apply</h2><Button asChild className="mt-3"><Link to="/login" search={{ role: "candidate" }}>Sign in</Link></Button></div>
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
          {availability.state === "error" ? <p role="alert" className="mb-4 rounded-xl border border-border bg-card p-4 text-sm">Connection lost. Your draft is still here, but submission is paused until job availability can be verified.</p> : null}
          <ApplicationWizard key={job.id} job={job} canSubmit={availability.state === "open"} />
        </div>
      )}
    </div>
  );
}
