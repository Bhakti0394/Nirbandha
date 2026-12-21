import { describe, expect, it } from "vitest";
import { JOBS, type Job, type WorkMode } from "@/lib/jobs-data";
import { buildPassport } from "@/lib/passport";
import { EMPTY_PROFILE, type Profile } from "@/lib/app-state";
import {
  accessDetailGroups,
  passportCountsLine,
  prepareApplyInfo,
  verdictInfo,
} from "@/lib/job-detail-view";

const base: Job = { ...JOBS[0]!, source: "employer", sample: true };
const postedAt = "2026-12-04T10:00:00.000Z";
const needs = [
  "keyboard_friendly",
  "captioned_meetings",
  "remote_work",
  "flexible_hours",
  "quiet_workspace",
];

function makeJob(overrides: Partial<Job> = {}): Job {
  return {
    ...base,
    id: "detail-test",
    title: "Detail Test",
    company: "Acme Corp",
    city: "Pune",
    workMode: "On-site",
    postedAt,
    access: [],
    accessAnswers: [],
    inclusion: [],
    ...overrides,
  };
}

describe("work mode answers the remote or hybrid need", () => {
  it("marks Hybrid as Met with source Listing and the posting date", () => {
    const passport = buildPassport(["remote_work"], makeJob({ workMode: "Hybrid" }));
    const entry = passport.entries[0];
    expect(entry?.outcome).toBe("met");
    expect(entry?.source).toBe("listing");
    expect(entry?.sourceLabel).toBe("Listing");
    expect(entry?.dateLabel).toBe("4 December 2026");
    expect(passport.met).toBe(1);
    expect(passport.unknown).toBe(0);
  });

  it("marks Remote as Met with source Listing and the posting date", () => {
    const passport = buildPassport(["remote_work"], makeJob({ workMode: "Remote" }));
    expect(passport.entries[0]?.outcome).toBe("met");
    expect(passport.entries[0]?.source).toBe("listing");
    expect(passport.entries[0]?.dateLabel).toBe("4 December 2026");
  });

  it("keeps On-site as Unknown", () => {
    const passport = buildPassport(["remote_work"], makeJob({ workMode: "On-site" }));
    expect(passport.entries[0]?.outcome).toBe("unknown");
    expect(passport.entries[0]?.source).toBe("not_stated");
  });

  it("keeps a missing work mode as Unknown", () => {
    const job = makeJob();
    (job as { workMode?: WorkMode }).workMode = undefined;
    const passport = buildPassport(["remote_work"], job);
    expect(passport.entries[0]?.outcome).toBe("unknown");
  });

  it("still lets an explicit employer answer win over the listing", () => {
    const passport = buildPassport(
      ["remote_work"],
      makeJob({
        workMode: "Hybrid",
        accessAnswers: [
          {
            key: "remote_work",
            status: "not_met",
            source: "Hybrid but role needs 5 days on site",
            answeredAt: postedAt,
          },
        ],
      }),
    );
    expect(passport.entries[0]?.outcome).toBe("not_met");
    expect(passport.entries[0]?.source).toBe("employer_statement");
  });
});

describe("verdict copy", () => {
  it("all met", () => {
    const job = makeJob({ workMode: "On-site", access: [...needs] as Job["access"] });
    const passport = buildPassport(needs, job);
    const verdict = verdictInfo(passport);
    expect(verdict.tone).toBe("met");
    expect(verdict.copy).toBe(
      "Fits all 5 of your access needs. Every one is stated by the employer.",
    );
    expect(verdict.action).toBe("none");
  });

  it("3 confirmed and 2 unknown", () => {
    const job = makeJob({
      workMode: "Hybrid",
      access: ["keyboard_friendly", "captioned_meetings"],
    });
    const passport = buildPassport(needs, job);
    expect(passport.met).toBe(3);
    expect(passport.unknown).toBe(2);
    const verdict = verdictInfo(passport);
    expect(verdict.tone).toBe("unknown");
    expect(verdict.copy).toBe(
      "Fits 3 of your 5 access needs. 2 are not stated yet, so ask the employer before you apply.",
    );
    expect(verdict.action).toBe("ask");
  });

  it("1 not met includes the not-met wording", () => {
    const job = makeJob({
      workMode: "Hybrid",
      access: ["keyboard_friendly", "captioned_meetings"],
      accessAnswers: [
        {
          key: "flexible_hours",
          status: "not_met",
          source: "Fixed shifts",
          answeredAt: postedAt,
        },
      ],
    });
    const passport = buildPassport(needs, job);
    expect(passport.notMet).toBe(1);
    const verdict = verdictInfo(passport);
    expect(verdict.tone).toBe("not_met");
    expect(verdict.copy).toContain("3 of your 5 needs are met, 1 are not.");
    expect(verdict.copy).toContain("Check the details before you apply.");
    expect(verdict.copy).toContain("1 are not stated yet.");
  });

  it("all unknown", () => {
    const job = makeJob({ workMode: "On-site", access: [] });
    const passport = buildPassport(needs, job);
    const verdict = verdictInfo(passport);
    expect(verdict.tone).toBe("unknown");
    expect(verdict.copy).toBe(
      "Fits 0 of your 5 access needs. 5 are not stated yet, so ask the employer before you apply.",
    );
  });

  it("no needs set", () => {
    const job = makeJob();
    const passport = buildPassport([], job);
    const verdict = verdictInfo(passport);
    expect(verdict.tone).toBe("none");
    expect(verdict.copy).toBe("Set your access needs to see how this job supports you.");
    expect(verdict.action).toBe("add_needs");
  });
});

describe("one source of truth for numbers", () => {
  it("verdict, counts line and Passport all agree", () => {
    const job = makeJob({
      workMode: "Hybrid",
      access: ["keyboard_friendly", "captioned_meetings"],
      accessAnswers: [
        {
          key: "flexible_hours",
          status: "not_met",
          source: "Fixed shifts",
          answeredAt: postedAt,
        },
      ],
    });
    const passport = buildPassport(needs, job);
    const verdict = verdictInfo(passport);
    const line = passportCountsLine(passport);
    expect(verdict.copy).toContain(`${passport.met} of your ${passport.total}`);
    expect(line).toBe(`${passport.notMet} not met · ${passport.unknown} unknown`);
    expect(passport.summary).toBe(
      `${passport.met} of ${passport.total} confirmed · ${passport.notMet} not met · ${passport.unknown} unknown`,
    );
  });

  it("never mentions a compatibility percentage", () => {
    const job = makeJob({ workMode: "Hybrid" });
    const passport = buildPassport(needs, job);
    const profile: Profile = { ...EMPTY_PROFILE, accessibilityPreferences: needs };
    const text = [
      verdictInfo(passport).copy,
      passportCountsLine(passport),
      ...accessDetailGroups(job).groups.flatMap((g) => g.items.map((i) => i.label)),
      prepareApplyInfo(profile, job, passport).skills.sentence,
    ].join(" ");
    expect(text).not.toContain("100%");
    expect(text).not.toContain("Compatibility");
  });

  it("accessibility details count stated + not stated = total with no duplicate labels", () => {
    const job = makeJob({
      workMode: "Hybrid",
      access: [
        "captions_first",
        "captioned_meetings",
        "remote_days",
        "remote_work",
        "flexible_work",
        "flexible_hours",
      ],
      inclusion: ["equal_opportunity", "equal_opportunity", "lgbtq_policy"],
    });
    const details = accessDetailGroups(job);
    expect(details.stated + details.notStated).toBe(details.total);
    const labels = details.groups.flatMap((g) => g.items.map((i) => i.label));
    expect(new Set(labels).size).toBe(labels.length);
    expect(labels.filter((l) => l === "Captioned meetings")).toHaveLength(1);
    expect(labels.filter((l) => l === "Flexible hours")).toHaveLength(1);
    expect(labels.filter((l) => l === "Remote or hybrid work")).toHaveLength(0);
    expect(details.groups.some((g) => g.key === "work_mode")).toBe(true);
  });

  it("prepare to apply uses the same unknown count as the Passport", () => {
    const job = makeJob({ workMode: "Hybrid", access: ["keyboard_friendly"] });
    const passport = buildPassport(needs, job);
    const profile: Profile = { ...EMPTY_PROFILE, accessibilityPreferences: needs };
    const info = prepareApplyInfo(profile, job, passport);
    expect(info.questions).toBe(passport.unknown);
    expect(info.checklist.total).toBe(6);
    expect(info.checklist.done).toBeLessThanOrEqual(6);
  });
});
