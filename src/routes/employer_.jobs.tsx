import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Briefcase, Eye, Pencil, Plus } from "lucide-react";
import { PortalGate } from "@/components/portal-gate";
import { useAuth } from "@/lib/auth-context";
import { CANONICAL_NEEDS } from "@/lib/jobs-data";
import type { EmployerJob, JobStatus } from "@/lib/jobs.server";
import { useAppState } from "@/lib/app-state";
import { closeJob, listMyJobs, publishJob, updateJob } from "@/lib/jobs.functions";
import { formatShortDate } from "@/lib/loop";

export const Route = createFileRoute("/employer_/jobs")({
  head: () => ({ meta: [{ title: "My jobs — Nirbandha Employer" }] }),
  component: () => (
    <PortalGate role="employer">
      <MyJobsPage />
    </PortalGate>
  ),
});

const STATUS_LABEL: Record<JobStatus, string> = {
  draft: "Draft",
  published: "Published",
  closed: "Closed",
};

const STATUS_STYLE: Record<JobStatus, string> = {
  draft: "border-warning/60 bg-warning/15 text-foreground",
  published: "border-brand/50 bg-brand-soft text-brand-ink",
  closed: "border-border bg-secondary text-muted-foreground",
};

export function MyJobsPage() {
  const { user } = useAuth();
  const { reloadPublicJobs } = useAppState();
  const [jobs, setJobs] = useState<EmployerJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const result = await listMyJobs({ data: undefined });
      if (result.ok) setJobs(result.jobs);
    } catch (err) {
      console.warn("Failed to load jobs:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const act = async (
    job: EmployerJob,
    action: "publish" | "unpublish" | "close",
    successMessage: string,
  ) => {
    setBusyId(job.id);
    try {
      const result =
        action === "publish"
          ? await publishJob({ data: { jobId: job.id } })
          : action === "unpublish"
            ? await updateJob({ data: { jobId: job.id, status: "draft" } })
            : await closeJob({ data: { jobId: job.id } });
      if (result.ok) {
        toast.success(successMessage);
        reloadPublicJobs();
        await load();
      } else {
        toast.error(result.error);
      }
    } catch {
      toast.error("Could not update this job. Try again.");
    } finally {
      setBusyId(null);
    }
  };

  const pending = user?.role === "employer" && user.employerStatus !== "approved";

  return (
    <div className="nb-page-bg min-h-screen">
      <div className="mx-auto max-w-[1240px] px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-ink">
              Employer · My jobs
            </p>
            <h1 className="mt-1 font-serif text-4xl font-semibold text-foreground sm:text-5xl">
              My jobs
            </h1>
            <p className="mt-2 max-w-2xl text-base text-muted-foreground">
              Drafts stay private. Published jobs appear in Jobs for everyone, with the tag
              &ldquo;Posted by the employer&rdquo;.
            </p>
          </div>
          <Link
            to="/employer/post"
            search={{}}
            className="nb-btn-primary inline-flex min-h-[48px] items-center gap-2 rounded-full px-5 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Plus aria-hidden="true" className="size-4" />
            Post a job
          </Link>
        </div>

        {pending ? (
          <p
            role="status"
            className="mt-5 rounded-2xl border border-warning/60 bg-warning/15 p-4 text-sm text-foreground"
          >
            Your employer account is awaiting approval. You can prepare a draft, but publishing
            waits until an administrator approves {user?.companyName || "your company"}.
          </p>
        ) : null}

        {loading ? (
          <p className="mt-10 text-sm text-muted-foreground">Loading your jobs…</p>
        ) : jobs.length === 0 ? (
          <section className="nb-card mt-8 p-8 text-center">
            <Briefcase aria-hidden="true" className="mx-auto size-8 text-brand" />
            <h2 className="mt-3 font-serif text-2xl text-foreground">No jobs yet</h2>
            <p className="mx-auto mt-2 max-w-lg text-sm text-muted-foreground">
              Post a role and state the accessibility details candidates want to know. Anything you
              leave out shows as not stated yet.
            </p>
            <Link
              to="/employer/post"
              search={{}}
              className="nb-btn-primary mt-5 inline-flex min-h-[48px] items-center rounded-full px-5 text-sm font-semibold"
            >
              Post your first job
            </Link>
          </section>
        ) : (
          <ul className="mt-8 space-y-4" aria-label="Your jobs">
            {jobs.map((job) => {
              const stated = (job.accessStatements ?? []).filter(
                (item) => item.state !== "not_sure",
              ).length;
              const openQuestions = job.openQuestionCount ?? 0;
              return (
                <li
                  key={job.id}
                  data-my-job={job.id}
                  data-job-status={job.status}
                  className="nb-card p-5 sm:p-6"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-bold uppercase tracking-[0.08em] ${STATUS_STYLE[job.status]}`}
                        >
                          {STATUS_LABEL[job.status]}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          Updated {formatShortDate(job.updatedAt)}
                        </span>
                      </div>
                      <h2 className="mt-2 font-serif text-2xl text-foreground">{job.title}</h2>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {job.company} · {job.location} · {job.workMode} · {job.employmentType}
                      </p>
                      <p className="mt-2 text-sm text-foreground">
                        <strong data-stated-count="true">{stated}</strong> of{" "}
                        {CANONICAL_NEEDS.length} accessibility items stated.{" "}
                        <Link
                          to="/employer/questions"
                          className="inline-flex min-h-[48px] items-center font-semibold text-brand underline underline-offset-2"
                        >
                          {openQuestions === 0
                            ? "No open questions"
                            : `${openQuestions} question${openQuestions === 1 ? "" : "s"} need${openQuestions === 1 ? "s" : ""} an answer`}
                        </Link>
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to="/employer/post"
                        search={{ jobId: job.id }}
                        className="inline-flex min-h-[48px] items-center gap-2 rounded-full border border-border bg-card px-4 text-sm font-semibold text-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <Pencil aria-hidden="true" className="size-4" />
                        Edit
                      </Link>
                      {job.status === "published" ? (
                        <Link
                          to="/jobs/$jobId"
                          params={{ jobId: job.id }}
                          className="inline-flex min-h-[48px] items-center gap-2 rounded-full border border-border bg-card px-4 text-sm font-semibold text-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <Eye aria-hidden="true" className="size-4" />
                          View job
                        </Link>
                      ) : null}
                      {job.status === "draft" ? (
                        <button
                          type="button"
                          disabled={busyId === job.id}
                          onClick={() => void act(job, "publish", "Job published.")}
                          className="nb-btn-primary inline-flex min-h-[48px] items-center rounded-full px-4 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                        >
                          Publish
                        </button>
                      ) : null}
                      {job.status === "published" ? (
                        <button
                          type="button"
                          disabled={busyId === job.id}
                          onClick={() => void act(job, "unpublish", "Job unpublished to draft.")}
                          className="inline-flex min-h-[48px] items-center rounded-full border border-border bg-card px-4 text-sm font-semibold text-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                        >
                          Unpublish
                        </button>
                      ) : null}
                      {job.status !== "closed" ? (
                        <button
                          type="button"
                          disabled={busyId === job.id}
                          onClick={() => void act(job, "close", "Job closed.")}
                          className="inline-flex min-h-[48px] items-center rounded-full border border-destructive/50 bg-card px-4 text-sm font-semibold text-destructive hover:bg-destructive/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                        >
                          Close
                        </button>
                      ) : null}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
