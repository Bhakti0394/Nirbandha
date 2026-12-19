import { describe, it, expect } from "vitest";
import { JOBS, type Job } from "@/lib/jobs-data";
import { EMPTY_FILTERS, dedupeJobs, filterJobs, sortJobs, countOptionMatches } from "@/lib/search";
import { buildPassport, fitReasonLine } from "@/lib/passport";
import { normalisePrefs, NEED_MERGES } from "@/lib/prefs";
import { buildWebSearchRequest, WEB_RESULT_TAG } from "@/lib/web-search";
import { getDatabase } from "@/lib/auth.server";
import { seedDemoNow } from "@/lib/demo-seed.server";

const base: Job = { ...JOBS[0]!, source: "employer", sample: true };
const day = (n: number) => new Date(Date.UTC(2026, 11, 20 - n)).toISOString();

function makeJob(id: string, overrides: Partial<Job> & { postedAt?: string } = {}): Job {
  return {
    ...base,
    id,
    title: `Role ${id}`,
    company: `Company ${id}`,
    city: "Pune",
    postedAt: day(5),
    access: [],
    accessAnswers: [],
    ...overrides,
  };
}

describe("Jobs page sorting (one rule)", () => {
  const needs = ["screen_reader", "captioned_meetings", "quiet_workspace"];

  const allMet = makeJob("all-met", {
    access: ["screen_reader", "captioned_meetings", "quiet_workspace"],
    postedAt: day(9),
  });
  const oneNotMet = makeJob("one-not-met", {
    access: ["screen_reader", "quiet_workspace"],
    accessAnswers: [
      {
        key: "captioned_meetings",
        status: "not_met",
        source: "Test",
        answeredAt: day(2),
      },
    ],
    postedAt: day(1),
  });
  const allUnknown = makeJob("all-unknown", { access: [], postedAt: day(2) });
  const mostMet = makeJob("most-met", {
    access: ["screen_reader", "captioned_meetings"],
    postedAt: day(7),
  });

  it("sorts by fewest not-met needs, then most confirmed needs, then newest", () => {
    const sorted = sortJobs([oneNotMet, allUnknown, mostMet, allMet], needs, "best_fit");
    expect(sorted.map((j) => j.id)).toEqual([
      "all-met", // 0 not met, 3 met
      "most-met", // 0 not met, 2 met
      "all-unknown", // 0 not met, 0 met (kept, never hidden)
      "one-not-met", // 1 not met
    ]);
  });

  it("never hides jobs with unknown needs", () => {
    const sorted = sortJobs([allUnknown, allMet], needs, "best_fit");
    expect(sorted).toHaveLength(2);
    expect(sorted.some((j) => j.id === "all-unknown")).toBe(true);
  });

  it("does not count unknown needs against a job", () => {
    const passport = buildPassport(needs, allUnknown);
    expect(passport.met).toBe(0);
    expect(passport.notMet).toBe(0);
    expect(passport.unknown).toBe(3);
    expect(passport.summary).toBe("0 of 3 confirmed · 0 not met · 3 unknown");
  });

  it("sorts by newest when asked, and by newest when no needs are saved", () => {
    const newest = sortJobs([allMet, oneNotMet, allUnknown, mostMet], needs, "newest");
    expect(newest.map((j) => j.id)).toEqual(["one-not-met", "all-unknown", "most-met", "all-met"]);
    const noNeeds = sortJobs([allMet, oneNotMet, allUnknown, mostMet], [], "best_fit");
    expect(noNeeds[0]?.id).toBe("one-not-met");
  });

  it("gives one plain reason line per job", () => {
    const line = fitReasonLine(
      ["screen_reader", "captioned_meetings", "quiet_workspace"],
      makeJob("reason", {
        access: ["screen_reader"],
        accessAnswers: [
          { key: "captioned_meetings", status: "not_met", source: "Test", answeredAt: day(1) },
        ],
      }),
    );
    expect(line).toContain("Captioned meetings is not offered.");
    expect(line).toContain("Confirms screen-reader friendly.");
    expect(line).toContain("Quiet workspace not stated yet.");
    expect(line.split("\n")).toHaveLength(1);
  });
});

describe("Jobs page filters and duplicates", () => {
  const jobs: Job[] = [
    makeJob("remote", { workMode: "Remote", city: "Remote (India)" }),
    makeJob("hybrid-pune", { workMode: "Hybrid", city: "Pune" }),
    makeJob("onsite-pune", { workMode: "On-site", city: "Pune", postedAt: day(1) }),
  ];

  it("filters by work mode", () => {
    const result = filterJobs({ ...EMPTY_FILTERS, workModes: ["Remote"] }, jobs);
    expect(result.map((j) => j.id)).toEqual(["remote"]);
  });

  it("filters by city and counts matching options", () => {
    const filters = { ...EMPTY_FILTERS, cities: ["Pune"] };
    expect(
      filterJobs(filters, jobs)
        .map((j) => j.id)
        .sort(),
    ).toEqual(["hybrid-pune", "onsite-pune"]);
    expect(countOptionMatches(EMPTY_FILTERS, jobs, "cities", "Pune")).toBe(2);
    expect(countOptionMatches(EMPTY_FILTERS, jobs, "cities", "Remote (India)")).toBe(1);
  });

  it("keeps jobs with unknown or not-met needs in results (needs never hide a job)", () => {
    const unknownNeeds = makeJob("unknown-needs", { access: [], workMode: "Hybrid" });
    const result = filterJobs({ ...EMPTY_FILTERS, workModes: ["Hybrid"] }, [unknownNeeds, ...jobs]);
    expect(result.map((j) => j.id)).toContain("unknown-needs");
  });

  it("removes duplicate listings and keeps the newest copy", () => {
    const older = makeJob("older", {
      title: "Accessibility Engineer",
      company: "Acme",
      postedAt: day(10),
    });
    const newer = makeJob("newer", {
      title: "Accessibility Engineer",
      company: "Acme",
      postedAt: day(1),
    });
    const other = makeJob("other", {
      title: "Accessibility Engineer",
      company: "Acme",
      city: "Remote (India)",
      workMode: "Remote",
    });
    const result = dedupeJobs([older, newer, other]);
    expect(result.map((j) => j.id).sort()).toEqual(["newer", "other"]);
  });
});

describe("One shared list of need names", () => {
  it("merges duplicate need wordings into one key and one label", () => {
    expect(NEED_MERGES).toEqual({
      captions_first: "captioned_meetings",
      chat_interviews: "text_communication",
      flexible_work: "flexible_hours",
      remote_days: "remote_work",
      remote_hybrid_option: "remote_work",
    });
    const merged = normalisePrefs([
      "captions_first",
      "captioned_meetings",
      "flexible_work",
      "flexible_hours",
      "remote_hybrid_option",
      "remote_days",
      "remote_work",
    ]);
    expect(merged).toEqual(["captioned_meetings", "flexible_hours", "remote_work"]);
  });

  it("counts an old need name against a job that lists the merged key", () => {
    const job = makeJob("aliases", {
      access: ["captions_first", "flexible_work", "remote_hybrid_option"],
    });
    const passport = buildPassport(["captioned_meetings", "flexible_hours", "remote_work"], job);
    expect(passport.met).toBe(3);
    expect(passport.notMet).toBe(0);
  });
});

describe("Web search privacy", () => {
  it("sends search words only and never sends access needs", () => {
    const needs = ["screen_reader", "captioned_meetings", "quiet_workspace"];
    const request = buildWebSearchRequest("remote data analyst");
    const body = JSON.stringify(request);
    expect(request).toEqual({ query: "remote data analyst", limit: 5 });
    expect(Object.keys(request).sort()).toEqual(["limit", "query"]);
    expect(body).not.toContain("screen");
    expect(body).not.toContain("caption");
    expect(body).not.toContain("quiet");
    for (const need of needs) expect(body).not.toContain(need);
    // The builder takes only search words: it has no parameter for needs.
    expect(buildWebSearchRequest.length).toBe(1);
  });

  it("labels every web result as having no access information", () => {
    expect(WEB_RESULT_TAG).toBe("From the web: no access information");
  });
});

describe("Demo seeding is idempotent", () => {
  it("seeding twice gives the same sample job count and no duplicates", async () => {
    await seedDemoNow();
    const first = await countDemoRows();
    await seedDemoNow();
    const second = await countDemoRows();
    expect(first).toBe(20);
    expect(second).toBe(first);

    const db = await getDatabase();
    const distinct = db
      .prepare("SELECT COUNT(DISTINCT id) AS c FROM employer_jobs WHERE id LIKE 'demo-job-%'")
      .get() as { c: number };
    expect(distinct.c).toBe(20);

    const duplicates = db
      .prepare(
        `SELECT title, company, COUNT(*) AS c FROM employer_jobs
         WHERE id LIKE 'demo-job-%' GROUP BY title, company HAVING c > 1`,
      )
      .all();
    expect(duplicates).toEqual([]);
  });

  it("has a mix of met, not met, unknown and not-stated needs", async () => {
    const db = await getDatabase();
    const jobs = db
      .prepare("SELECT id, accessibility_features FROM employer_jobs WHERE id LIKE 'demo-job-%'")
      .all() as { id: string; accessibility_features: string }[];
    const withNone = jobs.filter((j) => {
      const features = JSON.parse(j.accessibility_features) as unknown[];
      return features.length === 0;
    });
    const answers = db
      .prepare(
        `SELECT status, COUNT(*) AS c FROM job_access_answers
         WHERE job_id LIKE 'demo-job-%' GROUP BY status`,
      )
      .all() as { status: string; c: number }[];
    expect(withNone.length).toBeGreaterThanOrEqual(2);
    expect(answers.some((a) => a.status === "met")).toBe(true);
    expect(answers.some((a) => a.status === "not_met")).toBe(true);
  });
});

async function countDemoRows() {
  const db = await getDatabase();
  const row = db
    .prepare("SELECT COUNT(*) AS c FROM employer_jobs WHERE id LIKE 'demo-job-%'")
    .get() as { c: number };
  return row.c;
}
