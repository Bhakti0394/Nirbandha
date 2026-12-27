import type { Job } from "./jobs-data";

/** Only the latest server-confirmed published employer listings enter candidate discovery. */
export function isOpenEmployerJob(job: Pick<Job, "source" | "jobStatus">): boolean {
  return job.source === "employer" && job.jobStatus === "published";
}
export function publishedJobSnapshot(jobs: readonly Job[]): Job[] {
  const seen = new Set<string>();
  return jobs.filter(job => {
    if (!isOpenEmployerJob(job) || seen.has(job.id)) return false;
    seen.add(job.id);
    return true;
  });
}
