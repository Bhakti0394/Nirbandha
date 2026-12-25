import { describe, it, expect } from "vitest";
import { EMPTY_PROFILE, type Profile } from "../src/lib/app-state";
import type { Job } from "../src/lib/jobs-data";
import {
  HOME_LAST_VISIT_KEY,
  fitSummaryLine,
  greetingFor,
  greetingName,
  homeLastVisitKey,
  isLiveJob,
  newFitJobs,
  readLastVisit,
  resumeProgress,
  writeLastVisit,
} from "../src/lib/home-dashboard";

function makeJob(overrides: Partial<Job>): Job {
  return {
    id: "job-1",
    title: "UI/UX Designer",
    company: "Pixelmint Design",
    city: "Bengaluru",
    workMode: "Hybrid",
    employment: "Full-time",
    experience: "2-5 years",
    category: "Design",
    posted: "Today",
    about: "",
    responsibilities: [],
    requiredSkills: [],
    preferredSkills: [],
    access: [],
    inclusion: [],
    accessSource: "Provided by employer",
    source: "employer",
    jobStatus: "published",
    ...overrides,
  };
}

function makeProfile(overrides: Partial<Profile>): Profile {
  return { ...EMPTY_PROFILE, ...overrides };
}

class MemoryStorage {
  private map = new Map<string, string>();
  getItem(key: string) {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  setItem(key: string, value: string) {
    this.map.set(key, String(value));
  }
}

describe("home dashboard helpers", () => {
  describe("greetingFor", () => {
    it("says morning before noon", () => {
      expect(greetingFor(new Date(2026, 0, 5, 0, 0))).toBe("Good morning");
      expect(greetingFor(new Date(2026, 0, 5, 11, 59))).toBe("Good morning");
    });

    it("says afternoon from noon to 16:59", () => {
      expect(greetingFor(new Date(2026, 0, 5, 12, 0))).toBe("Good afternoon");
      expect(greetingFor(new Date(2026, 0, 5, 16, 59))).toBe("Good afternoon");
    });

    it("says evening from 17:00", () => {
      expect(greetingFor(new Date(2026, 0, 5, 17, 0))).toBe("Good evening");
      expect(greetingFor(new Date(2026, 0, 5, 23, 59))).toBe("Good evening");
    });
  });

  describe("greetingName", () => {
    it("uses the first name of the full name", () => {
      expect(greetingName("Asha Rao", "asha@example.com")).toBe("Asha");
      expect(greetingName("  komal  ", undefined)).toBe("komal");
    });

    it("falls back to the email local part, then to nothing", () => {
      expect(greetingName("", "komal@nirbandha.example")).toBe("komal");
      expect(greetingName(undefined, "asha@example.com")).toBe("asha");
      expect(greetingName(undefined, undefined)).toBe("");
      expect(greetingName("   ", "")).toBe("");
    });
  });

  describe("resumeProgress", () => {
    it("is 0 of 8 for a new profile", () => {
      expect(resumeProgress(EMPTY_PROFILE)).toEqual({ done: 0, total: 8 });
    });

    it("counts only questions with a non-empty answer", () => {
      const profile = makeProfile({
        name: "Asha Rao",
        headline: "Frontend developer",
        skills: ["Figma", "React"],
        education: "   ",
      });
      expect(resumeProgress(profile)).toEqual({ done: 3, total: 8 });
    });

    it("reaches 8 of 8 when every question is answered", () => {
      const profile = makeProfile({
        name: "Asha Rao",
        headline: "Frontend developer",
        email: "asha@example.com",
        preferredLocation: "Pune",
        skills: ["Figma"],
        education: "B.Sc",
        experience: "3 years",
        certifications: "IAAP CPACC",
      });
      expect(resumeProgress(profile)).toEqual({ done: 8, total: 8 });
    });
  });

  describe("isLiveJob", () => {
    it("accepts sample listings and published employer jobs", () => {
      expect(isLiveJob(makeJob({ source: "static", jobStatus: undefined }))).toBe(true);
      expect(isLiveJob(makeJob({ source: "employer", jobStatus: "published" }))).toBe(true);
    });

    it("rejects draft and closed employer jobs", () => {
      expect(isLiveJob(makeJob({ jobStatus: "draft" }))).toBe(false);
      expect(isLiveJob(makeJob({ jobStatus: "closed" }))).toBe(false);
    });
  });

  describe("newFitJobs", () => {
    const now = Date.parse("2026-03-10T12:00:00.000Z");
    const since = "2026-03-01T00:00:00.000Z";
    const fits = makeJob({
      id: "fits",
      postedAt: "2026-03-05T00:00:00.000Z",
      access: ["captioned_meetings"],
    });
    const older = makeJob({
      id: "older",
      postedAt: "2026-02-01T00:00:00.000Z",
      access: ["captioned_meetings"],
    });
    const newer = makeJob({
      id: "newer",
      postedAt: "2026-03-09T00:00:00.000Z",
      access: ["captioned_meetings"],
    });
    const sample = makeJob({
      id: "sample",
      source: "static",
      jobStatus: undefined,
      access: ["captioned_meetings"],
    });
    const notMet = makeJob({
      id: "not-met",
      postedAt: "2026-03-07T00:00:00.000Z",
      access: ["captioned_meetings"],
      accessStatements: [
        {
          jobId: "not-met",
          needKey: "quiet_workspace",
          state: "no",
          statedBy: "employer-1",
          statedAt: "2026-03-02T00:00:00.000Z",
          origin: "employer_form",
        },
      ],
    });

    it("returns nothing without a previous visit or without needs", () => {
      expect(newFitJobs([fits], ["captioned_meetings"], null, now)).toEqual([]);
      expect(newFitJobs([fits], [], since, now)).toEqual([]);
      expect(newFitJobs([fits], ["captioned_meetings"], "not-a-date", now)).toEqual([]);
    });

    it("counts jobs posted after the last visit that fit", () => {
      const result = newFitJobs([fits, older], ["captioned_meetings"], since, now);
      expect(result.map((job) => job.id)).toEqual(["fits"]);
    });

    it("skips jobs posted after now", () => {
      const future = makeJob({
        id: "future",
        postedAt: "2026-04-01T00:00:00.000Z",
        access: ["captioned_meetings"],
      });
      expect(newFitJobs([future], ["captioned_meetings"], since, now)).toEqual([]);
    });

    it("skips sample listings with no post date", () => {
      expect(newFitJobs([sample], ["captioned_meetings"], since, now)).toEqual([]);
    });

    it("skips jobs that do not meet a saved need", () => {
      const result = newFitJobs([notMet], ["captioned_meetings", "quiet_workspace"], since, now);
      expect(result).toEqual([]);
    });

    it("skips jobs where no saved need is confirmed yet", () => {
      const unknownOnly = makeJob({
        id: "unknown",
        postedAt: "2026-03-05T00:00:00.000Z",
        access: [],
      });
      expect(newFitJobs([unknownOnly], ["captioned_meetings"], since, now)).toEqual([]);
    });

    it("lists the newest job first", () => {
      const result = newFitJobs([fits, newer], ["captioned_meetings"], since, now);
      expect(result.map((job) => job.id)).toEqual(["newer", "fits"]);
    });
  });

  describe("last visit storage", () => {
    it("keeps one key per account", () => {
      expect(homeLastVisitKey(7)).toBe(`${HOME_LAST_VISIT_KEY}:7`);
      expect(homeLastVisitKey(undefined)).toBe(`${HOME_LAST_VISIT_KEY}:guest`);
    });

    it("round-trips a timestamp per account", () => {
      const storage = new MemoryStorage();
      expect(readLastVisit(storage, 7)).toBeNull();
      writeLastVisit(storage, 7, "2026-03-01T00:00:00.000Z");
      writeLastVisit(storage, 8, "2026-03-02T00:00:00.000Z");
      expect(readLastVisit(storage, 7)).toBe("2026-03-01T00:00:00.000Z");
      expect(readLastVisit(storage, 8)).toBe("2026-03-02T00:00:00.000Z");
      expect(readLastVisit(storage, 9)).toBeNull();
    });

    it("ignores an unreadable value and blocked storage", () => {
      const broken = new MemoryStorage();
      broken.setItem(homeLastVisitKey(7), "garbage");
      expect(readLastVisit(broken, 7)).toBeNull();
      const blocked = {
        getItem() {
          throw new Error("blocked");
        },
        setItem() {
          throw new Error("blocked");
        },
      };
      expect(readLastVisit(blocked, 7)).toBeNull();
      expect(() => writeLastVisit(blocked, 7, "2026-03-01T00:00:00.000Z")).not.toThrow();
      expect(readLastVisit(null, 7)).toBeNull();
      expect(() => writeLastVisit(null, 7, "2026-03-01T00:00:00.000Z")).not.toThrow();
    });
  });

  describe("fitSummaryLine", () => {
    it("names confirmed, not met and not stated counts", () => {
      expect(fitSummaryLine(2, 0, 2)).toBe("2 confirmed, 2 not stated yet. Ask before you apply.");
      expect(fitSummaryLine(3, 1, 1)).toBe(
        "3 confirmed, 1 not met, 1 not stated yet. Ask before you apply.",
      );
    });

    it("drops the question when every need is known", () => {
      expect(fitSummaryLine(3, 2, 0)).toBe("3 confirmed, 2 not met.");
      expect(fitSummaryLine(2, 0, 0)).toBe("2 confirmed.");
    });
  });
});
