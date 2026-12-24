import { describe, expect, it } from "vitest";
import { EMPTY_PROFILE } from "@/lib/app-state";
import { JOBS } from "@/lib/jobs-data";
import { skillsMatchInfo } from "@/lib/job-detail-view";
import { addSkillToProfile, rankFitJobs } from "@/lib/resume-fit";

describe("Jobs that fit this resume", () => {
  const job = JOBS.find((item) => item.requiredSkills.length >= 2)!;

  it("adding a missing skill raises 'x of y' by exactly 1", () => {
    const before = { ...EMPTY_PROFILE, skills: [job.requiredSkills[0]!] };
    const start = skillsMatchInfo(before, job);
    const missing = start.missing[0]!;

    const after = addSkillToProfile(before, missing);
    const result = skillsMatchInfo(after, job);

    expect(result.met).toBe(start.met + 1);
    expect(result.total).toBe(start.total);
  });

  it("does not add a skill that is already there", () => {
    const before = { ...EMPTY_PROFILE, skills: ["React"] };
    expect(addSkillToProfile(before, "react").skills).toEqual(["React"]);
  });

  it("returns at most 3 published jobs with required skills", () => {
    const profile = { ...EMPTY_PROFILE, skills: ["React", "TypeScript", "Communication"] };
    const closed = {
      ...job,
      id: "closed-job",
      source: "employer" as const,
      jobStatus: "closed" as const,
    };
    const list = rankFitJobs(profile, [...JOBS, closed], 3);
    expect(list).toHaveLength(3);
    expect(list.every((item) => item.job.id !== "closed-job")).toBe(true);
    expect(list.every((item) => item.total > 0)).toBe(true);
    for (let i = 1; i < list.length; i += 1) {
      expect(list[i - 1]!.score).toBeGreaterThanOrEqual(list[i]!.score);
    }
  });
});
