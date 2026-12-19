import {
  ACCESS_FEATURES,
  INCLUSION_FEATURES,
  type AccessFeature,
  type InclusionFeature,
  type Job,
} from "./jobs-data";
import { buildPassport, jobHasAccess } from "./passport";
import { normalisePrefs, prefLabels } from "./prefs";

export { normalisePrefs, prefLabels };

/**
 * Accessibility Fit + transparency helpers.
 *
 * PRINCIPLE: nothing here is a "disability score". We only compare the
 * accessibility features an employer has stated for a role against the
 * access needs a candidate has explicitly chosen. The skills match score never
 * uses disability or access needs. Access needs are used only to show the
 * candidate how well each job supports them, and are not shared with employers
 * unless the candidate agrees when they apply.
 */

/**
 * Nirbandha does not run an independent accessibility verification
 * programme, so there is deliberately no "verified" level. Everything an
 * employer reports is labelled as employer-provided.
 */
export type TransparencyLevel = "employer" | "unspecified";

export const TRANSPARENCY_LABEL: Record<TransparencyLevel, string> = {
  employer: "Employer provided",
  unspecified: "Not specified",
};

export const TRANSPARENCY_HELP: Record<TransparencyLevel, string> = {
  employer: "Supplied by the employer. Nirbandha does not independently verify it.",
  unspecified: "The employer has not provided this information.",
};

export type TransparencyRow = {
  key: string;
  label: string;
  level: TransparencyLevel;
};

/** Candidate-selectable preferences, using the same taxonomy as job listings. */
export const ACCESS_PREFERENCE_OPTIONS: { key: AccessFeature; label: string }[] = (
  Object.entries(ACCESS_FEATURES) as [AccessFeature, string][]
).map(([key, label]) => ({ key, label }));

function levelFor(_job: Job, provided: boolean): TransparencyLevel {
  return provided ? "employer" : "unspecified";
}

export function accessTransparency(job: Job): TransparencyRow[] {
  return (Object.entries(ACCESS_FEATURES) as [AccessFeature, string][]).map(([key, label]) => ({
    key,
    label,
    level: levelFor(job, jobHasAccess(job, key)),
  }));
}

export function inclusionTransparency(job: Job): TransparencyRow[] {
  return (Object.entries(INCLUSION_FEATURES) as [InclusionFeature, string][]).map(
    ([key, label]) => ({
      key,
      label,
      level: levelFor(job, job.inclusion.includes(key)),
    }),
  );
}

export function transparencyCounts(job: Job) {
  const rows = [...accessTransparency(job), ...inclusionTransparency(job)];
  return {
    employer: rows.filter((r) => r.level === "employer").length,
    unspecified: rows.filter((r) => r.level === "unspecified").length,
  };
}

export type AccessibilityFit = {
  /**
   * Share of *answered* needs that are met. Unknown needs are excluded from
   * both the numerator and the denominator: an employer who has not said is
   * not scored as a "no". 0 when nothing is answered.
   */
  score: number;
  /** Backward-compatible alias for score. */
  fitScore: number;
  hasPreferences: boolean;
  preferenceCount: number;
  /** Needs the employer listed or answered as available. */
  availableCount: number;
  /** Needs the employer explicitly answered as not available. */
  notMetCount: number;
  /** Needs with no information at all. Never counted for or against. */
  unknownCount: number;
  /** Whether any need has an answer (listed counts as an answer). */
  hasAnswered: boolean;
  available: TransparencyRow[];
  /** Explicitly answered "not available". */
  missing: TransparencyRow[];
  /** Not stated and not answered. */
  unknown: TransparencyRow[];
  /** Everything the employer states for this role, regardless of preferences. */
  provided: TransparencyRow[];
  summary: string;
};

export function accessibilityFit(preferences: string[], job: Job): AccessibilityFit {
  const prefs = normalisePrefs(preferences);
  const rows = accessTransparency(job);
  const provided = rows.filter((r) => r.level !== "unspecified");
  const myRows = rows.filter((r) => prefs.includes(r.key as AccessFeature));

  // The Passport is the single place that decides met, not met and unknown.
  // The fit numbers are read from it, so the list, card and dashboard agree.
  const passport = buildPassport(preferences, job);
  const outcomeByKey = new Map(passport.entries.map((entry) => [entry.key, entry.outcome]));
  const available: TransparencyRow[] = [];
  const missing: TransparencyRow[] = [];
  const unknown: TransparencyRow[] = [];
  for (const row of myRows) {
    const outcome = outcomeByKey.get(row.key as AccessFeature);
    if (outcome === "met") available.push(row);
    else if (outcome === "not_met") missing.push(row);
    else unknown.push(row);
  }

  const answered = available.length + missing.length;
  const score = answered ? Math.round((available.length / answered) * 100) : 0;
  const summary = passport.hasNeeds
    ? passport.summary
    : "Choose the support you need once, and every job will show what is met, not met or unknown.";
  return {
    score,
    fitScore: score,
    hasPreferences: prefs.length > 0,
    preferenceCount: prefs.length,
    availableCount: available.length,
    notMetCount: missing.length,
    unknownCount: unknown.length,
    hasAnswered: answered > 0,
    available,
    missing,
    unknown,
    provided,
    summary,
  };
}
