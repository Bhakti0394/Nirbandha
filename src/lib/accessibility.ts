import {
  ACCESS_FEATURES,
  INCLUSION_FEATURES,
  type AccessFeature,
  type InclusionFeature,
  type Job,
} from "./jobs-data";

/**
 * Accessibility Fit + transparency helpers.
 *
 * PRINCIPLE: nothing here is a "disability score". We only compare the
 * accessibility features an employer has stated for a role against the
 * accessibility preferences a candidate has explicitly chosen. Identity,
 * disability and gender are never inputs, and Accessibility Fit never changes
 * the professional match score or any ranking of candidates.
 */

/**
 * AccessPath/Ableo does not run an independent accessibility verification
 * programme, so there is deliberately no "verified" level. Everything an
 * employer reports is labelled as employer-provided.
 */
export type TransparencyLevel = "employer" | "unspecified";

export const TRANSPARENCY_LABEL: Record<TransparencyLevel, string> = {
  employer: "Employer provided",
  unspecified: "Not specified",
};

export const TRANSPARENCY_HELP: Record<TransparencyLevel, string> = {
  employer: "Supplied by the employer. Ableo does not independently verify it.",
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

const LEGACY_PREFS: Record<string, AccessFeature> = {
  "screen reader user": "screen_reader",
  "keyboard-only navigation": "keyboard_friendly",
  "magnification / large text": "screen_reader",
  "captions for meetings": "captioned_meetings",
  "captions-first meetings": "captions_first",
  "sign language interpreter": "sign_interpreter",
  "text-based communication": "text_communication",
  "chat-based interview": "chat_interviews",
  "step-free access": "step_free_access",
  "accessible washrooms": "accessible_washrooms",
  "accessible parking / transport": "accessible_transport",
  "plain language": "plain_language",
  "quiet workspace": "quiet_workspace",
  "written instructions": "written_instructions",
  "extended assessment time": "extended_time_assessments",
  "flexible hours": "flexible_hours",
  "remote days": "remote_days",
  "rest breaks": "rest_breaks",
  "leave flexibility": "leave_flexibility",
  "assistive technology at work": "assistive_tech",
  "flexible or remote working": "flexible_work",
  "accessible interview format": "accessible_interview",
  neuro_quiet_workspace: "quiet_workspace",
  neuro_written_instructions: "written_instructions",
  neuro_extended_time: "extended_time_assessments",
  health_flexible_hours: "flexible_hours",
  health_rest_breaks: "rest_breaks",
  health_medical_leave: "leave_flexibility",
  health_wfh_flares: "remote_days",
};

export function normalisePrefs(list: string[] | undefined = []): AccessFeature[] {
  if (!list || !Array.isArray(list)) return [];
  const keys = Object.keys(ACCESS_FEATURES) as AccessFeature[];
  const out: AccessFeature[] = [];
  for (const raw of list) {
    const direct = keys.find((k) => k === raw);
    const legacy = LEGACY_PREFS[raw.toLowerCase()];
    const byLabel = keys.find((k) => ACCESS_FEATURES[k].toLowerCase() === raw.toLowerCase());
    const key = direct ?? legacy ?? byLabel;
    if (key && !out.includes(key)) out.push(key);
  }
  return out;
}

export function prefLabels(list: string[]) {
  return normalisePrefs(list).map((k) => ACCESS_FEATURES[k]);
}

function levelFor(_job: Job, provided: boolean): TransparencyLevel {
  return provided ? "employer" : "unspecified";
}

export function accessTransparency(job: Job): TransparencyRow[] {
  return (Object.entries(ACCESS_FEATURES) as [AccessFeature, string][]).map(([key, label]) => ({
    key,
    label,
    level: levelFor(job, job.access.includes(key)),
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

  const answerFor = (key: string) => job.accessAnswers?.find((answer) => answer.key === key);
  const available: TransparencyRow[] = [];
  const missing: TransparencyRow[] = [];
  const unknown: TransparencyRow[] = [];
  for (const row of myRows) {
    const answer = answerFor(row.key);
    if (answer) {
      if (answer.status === "met") available.push(row);
      else missing.push(row);
    } else if (row.level !== "unspecified") {
      available.push(row);
    } else {
      unknown.push(row);
    }
  }

  const answered = available.length + missing.length;
  const score = answered ? Math.round((available.length / answered) * 100) : 0;
  const summary = !prefs.length
    ? "Choose the support you need once, and every job will show what is met, not met or unknown."
    : answered
      ? `${available.length} of ${answered} answered needs are met${unknown.length ? ` • ${unknown.length} unknown (not counted for or against)` : ""}.`
      : "The employer has not answered any of your needs yet. Unknown is not a no.";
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
