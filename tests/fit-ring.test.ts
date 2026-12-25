import { describe, expect, it } from "vitest";
import { JOBS, type Job } from "@/lib/jobs-data";
import { fitRingValue, companyInitials, monogramTint, companyHash } from "@/lib/job-card-view";

const base: Job = { ...JOBS[0]!, source: "employer", sample: true };
const needs = [
  "screen_reader",
  "captioned_meetings",
  "quiet_workspace",
  "flexible_hours",
  "remote_work",
];

function makeJob(overrides: Partial<Job> = {}): Job {
  return {
    ...base,
    id: "fit-test",
    title: "Fit Test",
    company: "Acme Corp",
    // On-site so the listing work mode does not answer remote_work by itself.
    workMode: "On-site",
    access: [],
    accessAnswers: [],
    ...overrides,
  };
}

describe("fit ring values", () => {
  it("shows 0/5 when no needs are met", () => {
    const job = makeJob({ access: [], accessAnswers: [] });
    const ring = fitRingValue(needs, job);
    expect(ring.met).toBe(0);
    expect(ring.total).toBe(5);
    expect(ring.fraction).toBe(0);
    expect(ring.short).toBe("0/5");
    expect(ring.label).toBe("0 of 5 needs confirmed");
  });

  it("shows 3/5 when three needs are met", () => {
    const job = makeJob({ access: ["screen_reader", "captioned_meetings", "quiet_workspace"] });
    const ring = fitRingValue(needs, job);
    expect(ring.met).toBe(3);
    expect(ring.total).toBe(5);
    expect(ring.fraction).toBe(3 / 5);
    expect(ring.short).toBe("3/5");
    expect(ring.label).toBe("3 of 5 needs confirmed");
  });

  it("shows 5/5 when all needs are met", () => {
    const job = makeJob({ access: [...needs] });
    const ring = fitRingValue(needs, job);
    expect(ring.met).toBe(5);
    expect(ring.total).toBe(5);
    expect(ring.fraction).toBe(1);
    expect(ring.short).toBe("5/5");
    expect(ring.label).toBe("5 of 5 needs confirmed");
  });

  it("shows 0/5 for unknown-only (unknown is never counted as met)", () => {
    const job = makeJob({ access: [], accessAnswers: [] });
    const ring = fitRingValue(needs, job);
    expect(ring.met).toBe(0);
    expect(ring.total).toBe(5);
    expect(ring.fraction).toBe(0);
    expect(ring.short).toBe("0/5");
  });
});

describe("monogram tile helpers", () => {
  it("hashes a company name deterministically", () => {
    expect(companyHash("Acme Corp")).toBe(companyHash("Acme Corp"));
  });

  it("picks one of six tint classes", () => {
    const tint = monogramTint("Acme Corp");
    expect(tint).toMatch(/^nb-mono-[1-6]$/);
  });

  it("takes initials from one or two words", () => {
    expect(companyInitials("Acme Corp")).toBe("AC");
    expect(companyInitials("Acme")).toBe("AC");
    expect(companyInitials("")).toBe("?");
  });
});
