import { CITIES, JOBS, type Job } from "./jobs-data";
import type { Profile } from "./app-state";
import { workSupportRank, type WorkSupportKey } from "./work-support";
import { buildPassport } from "./passport";

export type Filters = {
  q: string;
  workModes: string[];
  cities: string[];
  employment: string[];
  experience: string[];
  access: string[];
  inclusion: string[];
};

export const EMPTY_FILTERS: Filters = {
  q: "",
  workModes: [],
  cities: [],
  employment: [],
  experience: [],
  access: [],
  inclusion: [],
};

/** Supports explicit alternatives such as "customer support, Pune or remote". */
export function parseCityOrRemoteQuery(query: string) {
  const parts = query.trim().match(/^(.+?)\s+or\s+remote[.!?]?$/i);
  const beforeRemote = parts?.[1]?.trim() ?? "";
  const city = CITIES.find((name) => beforeRemote.toLowerCase().endsWith(` ${name.toLowerCase()}`));
  return city
    ? { roleQuery: beforeRemote.slice(0, -city.length).replace(/[,\s]+$/, ""), city }
    : { roleQuery: query };
}

function haystack(j: Job) {
  return [
    j.title,
    j.company,
    j.city,
    j.workMode,
    j.category,
    ...j.requiredSkills,
    ...j.preferredSkills,
  ]
    .join(" ")
    .toLowerCase();
}

export function filterJobs(f: Filters, jobs: Job[] = JOBS, workSupport: WorkSupportKey[] = []) {
  const { roleQuery, city } = parseCityOrRemoteQuery(f.q);
  const terms = roleQuery.toLowerCase().split(/\s+/).filter(Boolean);
  const results = jobs.filter((j) => {
    const h = haystack(j);
    if (terms.length && !terms.every((t) => h.includes(t))) return false;
    if (city && j.workMode !== "Remote" && j.city.toLowerCase() !== city.toLowerCase())
      return false;
    if (f.workModes.length && !f.workModes.includes(j.workMode)) return false;
    if (f.cities.length && !f.cities.includes(j.city)) return false;
    if (f.employment.length && !f.employment.includes(j.employment)) return false;
    if (f.experience.length && !f.experience.includes(j.experience)) return false;
    if (f.access.length && !f.access.every((a) => (j.access as string[]).includes(a))) return false;
    if (f.inclusion.length && !f.inclusion.every((i) => (j.inclusion as string[]).includes(i)))
      return false;
    return true;
  });
  return workSupport.length
    ? results.sort(
        (a, b) =>
          workSupportRank(b.workDetails, workSupport) - workSupportRank(a.workDetails, workSupport),
      )
    : results;
}

export type SortKey = "best_fit" | "newest";

function postedTime(job: Job): number {
  if (!job.postedAt) return 0;
  const time = new Date(job.postedAt).getTime();
  return Number.isNaN(time) ? 0 : time;
}

/**
 * Removes duplicate listings that share title, company, city and work mode.
 * The newest copy is kept so the list never shows the same role twice.
 */
export function dedupeJobs(jobs: Job[]): Job[] {
  const best = new Map<string, Job>();
  for (const job of jobs) {
    const key = [job.title, job.company, job.city, job.workMode]
      .join("|")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
    const existing = best.get(key);
    if (!existing || postedTime(job) > postedTime(existing)) best.set(key, job);
  }
  return Array.from(best.values());
}

/**
 * One ordering rule for the Jobs page.
 *
 * Best fit: fewest not-met needs first, then most confirmed (met) needs, then
 * newest. Unknown needs never count for or against a job, and a job with
 * unknown needs is never hidden. Without saved needs, the list is sorted by
 * newest first.
 */
export function sortJobs(jobs: Job[], needs: string[], sort: SortKey = "best_fit"): Job[] {
  const withPassport = jobs.map((job) => ({ job, passport: buildPassport(needs, job) }));
  const byNewest = (a: Job, b: Job) =>
    postedTime(b) - postedTime(a) || a.title.localeCompare(b.title);
  if (sort === "newest" || !needs.length) {
    return withPassport.map((item) => item.job).sort(byNewest);
  }
  return withPassport
    .sort((a, b) => {
      if (a.passport.notMet !== b.passport.notMet) return a.passport.notMet - b.passport.notMet;
      if (a.passport.met !== b.passport.met) return b.passport.met - a.passport.met;
      return byNewest(a.job, b.job);
    })
    .map((item) => item.job);
}

/** How many jobs match if one option of a filter group is switched on. */
export function countOptionMatches(
  filters: Filters,
  jobs: Job[],
  key: keyof Filters,
  value: string,
): number {
  const current = filters[key] as string[];
  const next = current.includes(value) ? current : [...current, value];
  return filterJobs({ ...filters, [key]: next }, jobs).length;
}

export function recommendJobs(profile: Profile, limit = 6) {
  const skills = profile.skills.map((s) => s.toLowerCase());
  const scored = JOBS.map((j) => {
    let score = 0;
    const jobSkills = [...j.requiredSkills, ...j.preferredSkills].map((s) => s.toLowerCase());
    score +=
      skills.filter((s) => jobSkills.some((js) => js.includes(s) || s.includes(js))).length * 3;
    if (profile.workPreference && profile.workPreference === j.workMode) score += 2;
    if (
      profile.preferredLocation &&
      j.city.toLowerCase().includes(profile.preferredLocation.toLowerCase().trim())
    )
      score += 2;
    if (
      profile.headline &&
      j.title
        .toLowerCase()
        .split(" ")
        .some((w) => w.length > 3 && profile.headline.toLowerCase().includes(w))
    )
      score += 2;
    return { job: j, score };
  });
  const any = scored.some((s) => s.score > 0);
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((s) => ({ ...s, matched: any }));
}
