import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { JobCard } from "@/components/job-card";
import { useAppState } from "@/lib/app-state";

export const Route = createFileRoute("/saved")({
  head: () => ({
    meta: [
      { title: "Saved Jobs — Nirbandha" },
      {
        name: "description",
        content: "Review the jobs you saved on Nirbandha and decide where to apply.",
      },
      { property: "og:title", content: "Saved Jobs — Nirbandha" },
      { property: "og:description", content: "Your shortlist of inclusive job opportunities." },
    ],
  }),
  component: SavedPage,
});

function SavedPage() {
  const { savedJobs, allJobs, publicJobsLoaded, publicJobsError } = useAppState();
  const jobs = allJobs.filter((j) => savedJobs.includes(j.id));

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
      <h1 className="text-2xl font-bold tracking-tight sm:text-[1.65rem]">Saved jobs</h1>
      <p className="mt-2 text-muted-foreground" aria-live="polite">
        {jobs.length} {jobs.length === 1 ? "job" : "jobs"} saved on this device.
      </p>

      {!publicJobsLoaded ? <p role="status" className="mt-6 text-muted-foreground">Checking saved job availability…</p> : publicJobsError ? <p role="alert" className="mt-6 text-muted-foreground">Could not check saved jobs. Please reconnect and retry.</p> : jobs.length === 0 ? (
        <div className="surface-card mt-6 p-6">
          <h2 className="font-semibold">{savedJobs.length ? "No saved jobs are currently open" : "Nothing saved yet"}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Only currently open listings are shown here. Save roles while you search to compare them.
          </p>
          <Button asChild className="mt-4">
            <Link to="/jobs" search={{ q: "" }}>
              Find jobs
            </Link>
          </Button>
        </div>
      ) : (
        <ul className="mt-6 grid gap-4">
          {jobs.map((job) => (
            <li key={job.id}>
              <JobCard job={job} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
