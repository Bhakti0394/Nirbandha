import { ACCESS_FEATURES, INCLUSION_FEATURES, type AccessFeature, type Job } from "./jobs-data";
import { NEED_MERGES, canonicalNeed, normalisePrefs } from "./prefs";
import { formatPassportDate, type Passport } from "./passport";
import { scoreJob } from "./matching";
import type { Profile } from "./app-state";

/**
 * One place for every number and sentence on the job detail page.
 *
 * All counts come from buildPassport, so the verdict bar, the header ring,
 * the Passport card and the Accessibility details always agree. Nothing here
 * computes a second "compatibility" percentage.
 */

export type VerdictTone = "met" | "unknown" | "not_met" | "none";

export type VerdictInfo = {
  tone: VerdictTone;
  copy: string;
  /** Which action the verdict bar shows. */
  action: "ask" | "add_needs" | "none";
};

export function verdictInfo(passport: Passport): VerdictInfo {
  const { met, total, notMet, unknown, hasNeeds } = passport;
  if (!hasNeeds) {
    return {
      tone: "none",
      copy: "Set your access needs to see how this job supports you.",
      action: "add_needs",
    };
  }
  if (notMet === 0 && unknown === 0) {
    return {
      tone: "met",
      copy: `Fits all ${total} of your access needs. Every one is stated by the employer.`,
      action: "none",
    };
  }
  if (notMet === 0) {
    return {
      tone: "unknown",
      copy: `Fits ${met} of your ${total} access needs. ${unknown} are not stated yet, so ask the employer before you apply.`,
      action: "ask",
    };
  }
  return {
    tone: "not_met",
    copy: `${met} of your ${total} needs are met, ${notMet} are not. Check the details before you apply.${unknown ? ` ${unknown} are not stated yet.` : ""}`,
    action: unknown > 0 ? "ask" : "none",
  };
}

/** "0 not met · 2 unknown" for the Passport card explanation line. */
export function passportCountsLine(passport: Passport): string {
  if (!passport.hasNeeds) return "";
  return `${passport.notMet} not met · ${passport.unknown} unknown`;
}

const CANONICAL_ACCESS = (Object.keys(ACCESS_FEATURES) as AccessFeature[]).filter(
  (key) => !(key in NEED_MERGES),
);
const TOTAL_TRACKED = CANONICAL_ACCESS.length + Object.keys(INCLUSION_FEATURES).length;

export type AccessDetailItem = {
  label: string;
  sourceLabel: string;
  dateLabel: string;
  /** Set for access-need rows so the row can show the shared need icon. */
  need?: AccessFeature;
};

export type AccessDetailGroup = {
  key: "workplace" | "work_mode" | "inclusion";
  title: string;
  items: AccessDetailItem[];
};

/**
 * Accessibility details: only items the employer actually stated, de-duplicated
 * by canonical need key, each with its source and date.
 */
export function accessDetailGroups(job: Job): {
  groups: AccessDetailGroup[];
  stated: number;
  notStated: number;
  total: number;
} {
  const isSample = job.source !== "employer";
  const sourceLabel = isSample ? "Sample listing" : "Employer claim";
  const date = job.source === "employer" ? job.postedAt : undefined;
  const dateLabel = formatPassportDate(date);

  const seen = new Set<AccessFeature>();
  const workplace: AccessDetailItem[] = [];
  for (const raw of job.access) {
    const key = canonicalNeed(raw);
    if (key === "remote_work" || seen.has(key)) continue;
    seen.add(key);
    workplace.push({ label: ACCESS_FEATURES[key], sourceLabel, dateLabel, need: key });
  }

  const groups: AccessDetailGroup[] = [];
  if (workplace.length) {
    groups.push({ key: "workplace", title: "Hiring and workplace", items: workplace });
  }

  const workModeItems: AccessDetailItem[] = [];
  if (job.workMode) {
    const parts = [job.workMode, job.city, job.employment.toLowerCase()].filter(Boolean);
    workModeItems.push({
      label: parts.join(", "),
      sourceLabel: "Listing",
      dateLabel,
    });
  }
  if (workModeItems.length) {
    groups.push({ key: "work_mode", title: "Work mode", items: workModeItems });
  }

  const included = new Set<string>();
  const inclusion: AccessDetailItem[] = [];
  for (const key of job.inclusion) {
    if (included.has(key)) continue;
    included.add(key);
    inclusion.push({
      label: INCLUSION_FEATURES[key],
      sourceLabel,
      dateLabel,
    });
  }
  if (inclusion.length) {
    groups.push({ key: "inclusion", title: "Inclusion", items: inclusion });
  }

  // Stated = unique stated needs (+ inclusion). The work mode row is the
  // listing's own fact and also answers remote_work when Hybrid or Remote.
  const statedAccess = new Set<AccessFeature>(seen);
  if (job.workMode === "Hybrid" || job.workMode === "Remote") statedAccess.add("remote_work");
  const stated = Math.min(TOTAL_TRACKED, statedAccess.size + included.size);
  return {
    groups,
    stated,
    notStated: Math.max(0, TOTAL_TRACKED - stated),
    total: TOTAL_TRACKED,
  };
}

export type SkillsMatchInfo = {
  met: number;
  total: number;
  missing: string[];
  sentence: string;
};

export function skillsMatchInfo(profile: Profile, job: Job): SkillsMatchInfo {
  const match = scoreJob(profile, job);
  const total = job.requiredSkills.length;
  const met = match.matchedRequired.length;
  const missing = match.missingRequired;
  const sentence =
    total === 0
      ? "No required skills are listed."
      : missing.length
        ? `Missing: ${missing.join(", ")}.`
        : `You list all ${total} required skills.`;
  return { met, total, missing, sentence };
}

export type ChecklistItem = { label: string; done: boolean };

export type PrepareApplyInfo = {
  skills: SkillsMatchInfo;
  questions: number;
  checklist: { done: number; total: number; items: ChecklistItem[] };
};

export function prepareApplyInfo(profile: Profile, job: Job, passport: Passport): PrepareApplyInfo {
  const skills = skillsMatchInfo(profile, job);
  const items: ChecklistItem[] = [
    { label: "Skills added to your profile", done: profile.skills.length > 0 },
    {
      label: "Required skills matched",
      done: skills.total > 0 && skills.missing.length === 0,
    },
    { label: "Access needs chosen", done: passport.hasNeeds },
    {
      label: "No unknown access needs",
      done: passport.hasNeeds && passport.unknown === 0,
    },
    { label: "Resume added", done: Boolean(profile.resumeName || profile.resumeText) },
    {
      label: "Ready to apply",
      done: skills.met > 0 && passport.hasNeeds && passport.unknown === 0,
    },
  ];
  return {
    skills,
    questions: passport.unknown,
    checklist: {
      done: items.filter((item) => item.done).length,
      total: items.length,
      items,
    },
  };
}

/** Needs the Ask-the-employer dialog should preselect: the unknown needs. */
export function unknownNeeds(passport: Passport): AccessFeature[] {
  return normalisePrefs(passport.unanswered);
}
