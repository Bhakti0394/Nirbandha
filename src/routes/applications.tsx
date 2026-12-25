import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  Calendar,
  CheckCircle2,
  Clock,
  Sparkles,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Link2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MatchPill } from "@/components/match-insights";
import { AccessibilityFeedbackDialog } from "@/components/accessibility-feedback";
import { CandidateInterviewAccommodations } from "@/components/interview-accommodations";
import {
  APPLICATION_STATUSES,
  useAppState,
  type ApplicationStatus,
  type Application,
} from "@/lib/app-state";
import { useAuth } from "@/lib/auth-context";
import { getMyApplications } from "@/lib/jobs.functions";
import type { StoredApplication } from "@/lib/jobs.server";

export const Route = createFileRoute("/applications")({
  head: () => ({
    meta: [
      { title: "My Applications — Nirbandha" },
      {
        name: "description",
        content:
          "Track your job applications on Nirbandha, including employer status updates, interview links, and any accommodations you chose to share.",
      },
      { property: "og:title", content: "My Applications — Nirbandha" },
      {
        property: "og:description",
        content:
          "Track applications, accommodation requests, and interview accessibility. Disability-first job tracking.",
      },
    ],
  }),
  component: ApplicationsPage,
});

const TONE: Record<ApplicationStatus, string> = {
  Applied: "secondary",
  "Under Review": "secondary",
  Shortlisted: "default",
  Interview: "default",
  Offer: "default",
  Rejected: "outline",
};

function toCandidateApplication(application: StoredApplication): Application {
  const date = new Date(application.createdAt);
  const dateLabel = Number.isNaN(date.getTime())
    ? application.createdAt
    : date.toLocaleDateString();
  const nextStepByStatus: Record<ApplicationStatus, string> = {
    Applied: "Your application has been sent to the employer.",
    "Under Review": "The employer is reviewing your application.",
    Shortlisted: "The employer has shortlisted your application.",
    Interview: "Check the interview details and meeting link below.",
    Offer: "The employer has sent you an offer.",
    Rejected: "The employer has closed this application.",
  };

  return {
    jobId: application.jobId,
    status: application.status,
    date: dateLabel,
    resumeName: application.resumeName,
    coverLetter: application.coverLetter,
    accommodations: application.shareAccommodations ? application.accommodations : [],
    accommodationNote: application.shareAccommodations ? (application.accommodationNote ?? "") : "",
    shareAccommodations: application.shareAccommodations,
    matchScore: application.matchScore,
    nextStep: nextStepByStatus[application.status],
    interviewMeetingLink: application.interviewMeetingLink,
    accommodationConfirmations: application.accommodationConfirmations,
  };
}

function ApplicationsPage() {
  const { applications: localApplications, findJob } = useAppState();
  const { user, isLoading: authLoading } = useAuth();
  const getMyApplicationsFn = useServerFn(getMyApplications);
  const [serverApplications, setServerApplications] = useState<{
    userId: string;
    applications: Application[];
  } | null>(null);
  const [applicationsLoading, setApplicationsLoading] = useState(true);
  const [applicationsError, setApplicationsError] = useState(false);
  const [filter, setFilter] = useState<"All" | ApplicationStatus>("All");
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    if (authLoading) return;
    setApplicationsError(false);
    setApplicationsLoading(true);
    if (!user || user.role !== "candidate") {
      setServerApplications(null);
      setApplicationsLoading(false);
      return;
    }

    let cancelled = false;
    getMyApplicationsFn({ data: {} })
      .then((result) => {
        if (cancelled) return;
        if (!result.ok) {
          setApplicationsError(true);
          return;
        }
        setServerApplications({
          userId: String(user.id),
          applications: result.applications.map(toCandidateApplication),
        });
      })
      .catch(() => {
        if (!cancelled) setApplicationsError(true);
      })
      .finally(() => {
        if (!cancelled) setApplicationsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [authLoading, getMyApplicationsFn, user]);

  const applications =
    user?.role === "candidate"
      ? serverApplications && String(serverApplications.userId) === String(user.id)
        ? serverApplications.applications
        : []
      : localApplications;

  const visible = applications.filter((a) => filter === "All" || a.status === filter);

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-[1.65rem]">My Applications</h1>
          <p className="mt-1 text-muted-foreground" aria-live="polite">
            {applications.length} {applications.length === 1 ? "application" : "applications"}{" "}
            tracked on Nirbandha.
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link to="/jobs" search={{ q: "" }}>
            Explore More Jobs
          </Link>
        </Button>
      </div>

      <div
        role="group"
        aria-label="Filter applications by status"
        className="mt-6 flex flex-wrap gap-2"
      >
        {(["All", ...APPLICATION_STATUSES] as const).map((s) => (
          <Button
            key={s}
            size="sm"
            variant={filter === s ? "default" : "outline"}
            aria-pressed={filter === s}
            onClick={() => setFilter(s)}
          >
            {s}
          </Button>
        ))}
      </div>

      {applicationsError ? (
        <p
          className="mt-4 rounded-md border border-destructive/40 p-3 text-sm text-destructive"
          role="alert"
        >
          We couldn't load your saved applications. Check your connection and refresh this page.
        </p>
      ) : null}

      {applicationsLoading ? (
        <div className="surface-card mt-6 p-8 text-center" role="status" aria-live="polite">
          Loading your applications…
        </div>
      ) : visible.length === 0 ? (
        <div className="surface-card mt-6 p-8 text-center">
          <h2 className="font-semibold text-lg">No applications found</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {applications.length
              ? "No applications with this status filter."
              : "Apply to a job using Nirbandha's Accessible Application Assistant and it will appear here."}
          </p>
          <Button asChild className="mt-4">
            <Link to="/jobs" search={{ q: "" }}>
              Find jobs
            </Link>
          </Button>
        </div>
      ) : (
        <ul className="mt-6 grid gap-5">
          {visible.map((a) => {
            const job = findJob(a.jobId);
            const jobTitle = job?.title ?? "Job listing no longer available";
            const companyName = job?.company ?? "Employer";
            const jobCity = job?.city ?? "Location unavailable";
            const open = openId === a.jobId;
            const isInterview = a.status === "Interview";

            return (
              <li key={a.jobId} className="surface-card p-5 transition-shadow hover:shadow-md">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-bold">
                      <Link
                        to="/jobs/$jobId"
                        params={{ jobId: a.jobId }}
                        className="hover:underline"
                      >
                        {jobTitle}
                      </Link>
                    </h2>
                    <p className="text-sm text-muted-foreground mt-0.5">
                      <strong>{companyName}</strong> • {jobCity} • Applied {a.date}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge
                      variant={TONE[a.status] as "default" | "secondary" | "outline"}
                      className="font-semibold px-2.5 py-1"
                    >
                      {a.status}
                    </Badge>
                    {a.matchScore ? <MatchPill score={a.matchScore} /> : null}
                  </div>
                </div>

                {/* Progress Tracker Stepper */}
                <div className="mt-4 rounded-lg bg-secondary/40 p-3 border border-border/60">
                  <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                    <span
                      className={
                        a.status === "Applied" ? "font-bold text-brand" : "text-foreground"
                      }
                    >
                      1. Applied
                    </span>
                    <span>→</span>
                    <span className={a.status === "Under Review" ? "font-bold text-brand" : ""}>
                      2. Under Review
                    </span>
                    <span>→</span>
                    <span className={a.status === "Shortlisted" ? "font-bold text-brand" : ""}>
                      3. Shortlisted
                    </span>
                    <span>→</span>
                    <span
                      className={
                        a.status === "Interview"
                          ? "font-bold text-success flex items-center gap-1"
                          : ""
                      }
                    >
                      {a.status === "Interview" ? (
                        <CheckCircle2 className="size-3 text-success" />
                      ) : null}{" "}
                      4. Interview
                    </span>
                    <span>→</span>
                    <span className={a.status === "Offer" ? "font-bold text-success" : ""}>
                      5. Offer
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-foreground font-medium flex items-center gap-1.5">
                    <Clock className="size-3.5 text-brand" />
                    <strong>Next step: </strong> {a.nextStep}
                  </p>
                </div>

                {/* Interview & Calendar Integration Section (Slide 4 Feature) */}
                {isInterview ? (
                  <div className="mt-4 rounded-xl border-2 border-brand/30 bg-brand-soft/30 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-brand/20 pb-3">
                      <div className="flex items-center gap-2">
                        <Calendar className="size-5 text-brand" />
                        <div>
                          <h3 className="font-bold text-sm text-foreground">Interview stage</h3>
                          <p className="text-xs text-muted-foreground">
                            The employer has moved your application to the interview stage.
                          </p>
                        </div>
                      </div>
                      <Badge variant="secondary" className="text-xs font-semibold">
                        {a.accommodations.length
                          ? "Accommodation request shared"
                          : "No accommodation requests selected"}
                      </Badge>
                    </div>

                    {a.interviewDate ||
                    a.interviewTime ||
                    a.interviewFormat ||
                    a.interviewLocation ? (
                      <p className="mt-3 text-xs text-muted-foreground">
                        {[a.interviewDate, a.interviewTime, a.interviewFormat, a.interviewLocation]
                          .filter(Boolean)
                          .join(" • ")}
                      </p>
                    ) : null}

                    {a.interviewMeetingLink ? (
                      <a
                        href={a.interviewMeetingLink}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:underline"
                      >
                        <Link2 className="size-4" />
                        Join interview meeting
                        <ExternalLink className="size-3.5" />
                      </a>
                    ) : (
                      <p className="mt-3 text-xs text-muted-foreground">
                        Your employer will add the meeting link here.
                      </p>
                    )}

                    <CandidateInterviewAccommodations
                      accommodations={a.accommodations}
                      confirmations={a.accommodationConfirmations}
                    />
                  </div>
                ) : null}

                {/* Details Accordion */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border/70 pt-3">
                  <button
                    type="button"
                    onClick={() => setOpenId(open ? null : a.jobId)}
                    className="flex items-center gap-1.5 text-xs font-semibold text-brand hover:underline"
                    aria-expanded={open}
                  >
                    <span>{open ? "Hide application details" : "View application details"}</span>
                    {open ? (
                      <ChevronUp className="size-3.5" />
                    ) : (
                      <ChevronDown className="size-3.5" />
                    )}
                  </button>

                  <div className="flex items-center gap-2">
                    <AccessibilityFeedbackDialog jobId={a.jobId} company={companyName} />
                  </div>
                </div>

                {open ? (
                  <div className="mt-3 rounded-lg border border-border bg-secondary/30 p-4 text-xs space-y-3">
                    <div>
                      <h4 className="font-semibold text-foreground">Requested Accommodations:</h4>
                      {a.accommodations.length ? (
                        <div className="mt-1 flex flex-wrap gap-1.5">
                          {a.accommodations.map((acc) => (
                            <Badge
                              key={acc}
                              variant="secondary"
                              className="text-[11px] font-normal"
                            >
                              ✓ {acc}
                            </Badge>
                          ))}
                        </div>
                      ) : (
                        <p className="mt-1 text-muted-foreground">
                          Standard application without custom accommodations.
                        </p>
                      )}
                    </div>
                    {a.accommodationNote ? (
                      <div>
                        <h4 className="font-semibold text-foreground">Candidate Note:</h4>
                        <p className="mt-0.5 text-muted-foreground">{a.accommodationNote}</p>
                      </div>
                    ) : null}
                    <div>
                      <h4 className="font-semibold text-foreground">Resume Attached:</h4>
                      <p className="mt-0.5 text-muted-foreground">{a.resumeName}</p>
                    </div>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
