import type { Profile } from "./app-state";
import type { Job } from "./jobs-data";
import { skillsMatchInfo } from "./job-detail-view";
import { scoreJob } from "./matching";

export type FitJob = {
  job: Job;
  /** Required skills the resume has. */
  met: number;
  /** Required skills the job lists. */
  total: number;
  /** Required skills that are missing from the resume. */
  missing: string[];
  /** Existing overall match score. */
  score: number;
};

/** Published jobs with required skills, best existing match first. */
export function rankFitJobs(profile: Profile, jobs: Job[], limit = 3): FitJob[] {
  const seen = new Set<string>();
  const list: FitJob[] = [];
  for (const job of jobs) {
    if (job.source !== "static" && job.jobStatus !== "published") continue;
    if (!job.requiredSkills.length || seen.has(job.id)) continue;
    seen.add(job.id);
    const info = skillsMatchInfo(profile, job);
    list.push({
      job,
      met: info.met,
      total: info.total,
      missing: info.missing,
      score: scoreJob(profile, job).total,
    });
  }
  return list
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.met / b.total - a.met / a.total ||
        a.job.title.localeCompare(b.job.title),
    )
    .slice(0, limit);
}

/** Adds one skill without changing the existing save behaviour. */
export function addSkillToProfile(profile: Profile, skill: string): Profile {
  const trimmed = skill.trim();
  if (!trimmed) return profile;
  if (profile.skills.some((item) => item.toLowerCase() === trimmed.toLowerCase())) return profile;
  return { ...profile, skills: [...profile.skills, trimmed] };
}
