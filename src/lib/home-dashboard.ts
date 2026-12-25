import type { Profile } from "./app-state";
import type { Job } from "./jobs-data";
import { buildPassport } from "./passport";
import { answerFor, QUESTIONS } from "./resume-questions";

/**
 * Pure helpers for the home dashboard. Everything shown as live comes from
 * the saved profile, the real jobs list and the employer Q&A loop.
 */

export const HOME_LAST_VISIT_KEY = "nirbandha:home:last-visit:v1";

/** "Good morning", "Good afternoon" or "Good evening" for the real local time. */
export function greetingFor(date: Date): string {
  const hour = date.getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

/** The first name to show in the greeting. Empty when signed out. */
export function greetingName(fullName: string | undefined, email: string | undefined): string {
  const name = (fullName || "").trim().split(/\s+/)[0];
  if (name) return name;
  const local = (email || "").split("@")[0];
  return local || "";
}

export type ResumeProgress = { done: number; total: number };

/** How many of the 8 Resume Builder questions have a real answer. */
export function resumeProgress(profile: Profile): ResumeProgress {
  const total = QUESTIONS.length;
  const done = QUESTIONS.filter((item) => answerFor(profile, item.key).trim().length > 0).length;
  return { done, total };
}

/** Live jobs: sample listings plus employer jobs that are published. */
export function isLiveJob(job: Job): boolean {
  return job.source === "static" || job.jobStatus === "published";
}

/**
 * Jobs that appeared after the previous visit and fit the saved needs.
 * A job fits when at least one saved need is Met and none is Not met.
 * With no saved needs, or no previous visit, nothing counts as new yet.
 */
export function newFitJobs(
  jobs: Job[],
  needs: string[],
  sinceISO: string | null,
  now: number = Date.now(),
): Job[] {
  if (!sinceISO || needs.length === 0) return [];
  const since = new Date(sinceISO).getTime();
  if (Number.isNaN(since)) return [];
  return jobs
    .filter(isLiveJob)
    .filter((job) => {
      const posted = job.postedAt ? new Date(job.postedAt).getTime() : Number.NaN;
      return Number.isFinite(posted) && posted > since && posted <= now;
    })
    .filter((job) => {
      const passport = buildPassport(needs, job, now);
      return passport.hasNeeds && passport.met > 0 && passport.notMet === 0;
    })
    .sort((a, b) => (b.postedAt || "").localeCompare(a.postedAt || ""));
}

/** Key for the previous-visit timestamp, kept per account on this device. */
export function homeLastVisitKey(userId: string | number | undefined): string {
  return `${HOME_LAST_VISIT_KEY}:${userId ?? "guest"}`;
}

type ReadStorage = Pick<Storage, "getItem">;

/** Reads the previous visit timestamp, or null on the first visit. */
export function readLastVisit(
  storage: ReadStorage | null,
  userId: string | number | undefined,
): string | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(homeLastVisitKey(userId));
    if (!raw || Number.isNaN(new Date(raw).getTime())) return null;
    return raw;
  } catch {
    return null;
  }
}

/** Stores this visit timestamp for the next visit. */
export function writeLastVisit(
  storage: Pick<Storage, "setItem"> | null,
  userId: string | number | undefined,
  iso: string,
): void {
  if (!storage) return;
  try {
    storage.setItem(homeLastVisitKey(userId), iso);
  } catch {
    // Storage can be blocked; the card then shows its first-visit state.
  }
}

/** One plain line for a role card, built from the Passport counts. */
export function fitSummaryLine(met: number, notMet: number, unknown: number): string {
  const parts = [`${met} confirmed`];
  if (notMet > 0) parts.push(`${notMet} not met`);
  if (unknown > 0) parts.push(`${unknown} not stated yet`);
  const head = `${parts.join(", ")}.`;
  return unknown > 0 ? `${head} Ask before you apply.` : head;
}
