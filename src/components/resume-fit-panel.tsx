import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { BriefcaseBusiness } from "lucide-react";
import type { Profile } from "@/lib/app-state";
import type { Job } from "@/lib/jobs-data";
import { rankFitJobs } from "@/lib/resume-fit";

function monogram(company: string) {
  const letters = company
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? "")
    .join("");
  return letters || "?";
}

export type ResumeFitPanelProps = {
  profile: Profile;
  jobs: Job[];
  onAddSkill: (skill: string) => void;
};

export function ResumeFitPanel({ profile, jobs, onAddSkill }: ResumeFitPanelProps) {
  const ranked = useMemo(() => rankFitJobs(profile, jobs), [profile, jobs]);
  const [announcement, setAnnouncement] = useState("");
  const hasSkills = profile.skills.length > 0;

  const addSkill = (skill: string, job: Job) => {
    onAddSkill(skill);
    setAnnouncement(`Added ${skill} to your resume. The job list is updated for ${job.company}.`);
  };

  return (
    <section
      aria-label="Jobs that fit this resume"
      data-fit-panel="true"
      className="rounded-[28px] border border-border bg-card p-5 shadow-sm sm:p-6"
    >
      <div className="flex items-start gap-3">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-brand/10 text-brand">
          <BriefcaseBusiness className="size-6" aria-hidden="true" />
        </span>
        <div>
          <h2 className="font-display text-2xl font-semibold">Jobs that fit this resume</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Ranked by your existing skills match.
          </p>
        </div>
      </div>

      <p role="status" aria-live="polite" className="sr-only" data-fit-live="true">
        {announcement}
      </p>

      <div className="mt-4">
        {!hasSkills ? (
          <p className="rounded-2xl border border-dashed border-border bg-background p-4 text-sm text-muted-foreground">
            Add your skills to see which jobs fit.
          </p>
        ) : ranked.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-border bg-background p-4 text-sm text-muted-foreground">
            No published jobs list required skills right now.
          </p>
        ) : (
          <ul className="space-y-3">
            {ranked.map(({ job, met, total, missing }) => (
              <li
                key={job.id}
                data-fit-job={job.id}
                className="rounded-2xl border border-border bg-background p-4"
              >
                <div className="flex items-start gap-3">
                  <span
                    aria-hidden="true"
                    className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-brand/10 font-display text-base font-semibold text-brand"
                  >
                    {monogram(job.company)}
                  </span>
                  <div className="min-w-0">
                    <Link
                      to="/jobs/$jobId"
                      params={{ jobId: job.id }}
                      className="inline-flex min-h-12 items-center font-semibold text-foreground underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {job.title}
                    </Link>
                    <p className="text-sm text-muted-foreground">{job.company}</p>
                    <p data-fit-count="true" className="mt-1 text-sm font-medium text-brand">
                      {met} of {total} required skills
                    </p>
                  </div>
                </div>
                {missing.length > 0 && (
                  <div className="mt-3">
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Missing required skills
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {missing.slice(0, 3).map((skill) => (
                        <button
                          key={skill}
                          type="button"
                          onClick={() => addSkill(skill, job)}
                          className="inline-flex min-h-12 items-center rounded-2xl border border-brand/60 bg-card px-4 text-sm font-semibold text-brand transition-colors hover:bg-brand/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          Add {skill}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <p className="mt-4 text-sm text-muted-foreground">Only add skills you really have.</p>
    </section>
  );
}
