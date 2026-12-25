import { ACCESS_FEATURES, type AccessFeature, type Job } from "./jobs-data";
import { normalisePrefs } from "./accessibility";

/**
 * Accessibility Passport + evidence-based trust.
 *
 * The passport answers the question a candidate actually asks: "for the needs
 * I stated, is this job met, not met, or simply unknown?" It only ever uses
 * information the employer supplied or answered, or that candidates who
 * actually applied confirmed. Nothing here is inferred about a person.
 */

export type NeedAnswerStatus = "met" | "not_met";

export type AccessAnswer = {
  key: AccessFeature;
  status: NeedAnswerStatus;
  /** Where the answer came from, in the employer's or candidate's words. */
  source: string;
  answeredAt: string;
  /** Candidates who applied and confirmed this employer statement. */
  confirms?: number | undefined;
  /** Candidates who applied and disputed it. */
  disputes?: number | undefined;
};

export const DEFAULT_ANSWER_STALE_DAYS = 180;

export type AnswerFreshness = {
  ageDays: number;
  isStale: boolean;
  ageLabel: string;
};

/** Compute age in days and whether an employer answer exceeds the staleness limit. */
export function getAnswerFreshness(
  answeredAt: string,
  now: Date = new Date(),
  maxAgeDays: number = DEFAULT_ANSWER_STALE_DAYS,
): AnswerFreshness | null {
  const answeredMs = Date.parse(answeredAt);
  if (!Number.isFinite(answeredMs)) return null;
  const ageDays = Math.max(0, Math.floor((now.getTime() - answeredMs) / 86_400_000));
  const ageLabel = ageDays === 0 ? "today" : ageDays === 1 ? "1 day ago" : `${ageDays} days ago`;
  return {
    ageDays,
    isStale: ageDays > maxAgeDays,
    ageLabel,
  };
}

export type NeedOutcome = "met" | "not_met" | "unknown";

export type PassportEntry = {
  key: AccessFeature;
  label: string;
  outcome: NeedOutcome;
  detail: string;
  source?: string | undefined;
  date?: string | undefined;
  ageDays?: number | undefined;
  ageLabel?: string | undefined;
  needsRecheck?: boolean | undefined;
  /** Only set when the employer answered this need. */
  answer?: AccessAnswer | undefined;
};

export type Passport = {
  entries: PassportEntry[];
  met: number;
  notMet: number;
  unknown: number;
  hasNeeds: boolean;
  /** Needs that still need an employer answer, ready for "Ask employer". */
  unanswered: AccessFeature[];
};

export function answerFor(job: Job, key: AccessFeature): AccessAnswer | null {
  return job.accessAnswers?.find((answer) => answer.key === key) ?? null;
}

export function buildPassport(
  needs: string[],
  job: Job,
  options?: { now?: Date; maxAgeDays?: number },
): Passport {
  const keys = normalisePrefs(needs);
  const now = options?.now ?? new Date();
  const maxAgeDays = options?.maxAgeDays ?? DEFAULT_ANSWER_STALE_DAYS;
  const entries: PassportEntry[] = keys.map((key) => {
    const label = ACCESS_FEATURES[key];
    const answer = answerFor(job, key);
    if (answer) {
      const freshness = getAnswerFreshness(answer.answeredAt, now, maxAgeDays);
      return {
        key,
        label,
        outcome: answer.status === "met" ? "met" : "not_met",
        detail:
          answer.status === "met"
            ? "The employer states this is available. It is an employer statement, not a verification."
            : "The employer states this is not available.",
        source: answer.source,
        date: answer.answeredAt,
        ...(freshness
          ? {
              ageDays: freshness.ageDays,
              ageLabel: freshness.ageLabel,
              needsRecheck: freshness.isStale,
            }
          : {}),
        answer,
      };
    }
    if (job.access.includes(key)) {
      return {
        key,
        label,
        outcome: "met",
        detail: "Listed by the employer on this job.",
        ...(job.source === "employer" ? { date: job.posted } : {}),
      };
    }
    return {
      key,
      label,
      outcome: "unknown",
      detail: "The employer has not said. Ask them and the answer is saved here.",
    };
  });

  return {
    entries,
    met: entries.filter((e) => e.outcome === "met").length,
    notMet: entries.filter((e) => e.outcome === "not_met").length,
    unknown: entries.filter((e) => e.outcome === "unknown").length,
    hasNeeds: entries.length > 0,
    unanswered: entries.filter((e) => e.outcome === "unknown").map((e) => e.key),
  };
}

// ---------------------------------------------------------------------------
// Trust: levels are earned from evidence, never from a badge we made up.
// ---------------------------------------------------------------------------

export type TrustLevel = 0 | 1 | 2 | 3 | 4;

export const TRUST_LEVELS: Record<
  TrustLevel,
  { label: string; description: string; short: string }
> = {
  0: {
    label: "No accessibility information",
    description: "The employer has not stated any accessibility support for this role.",
    short: "No access info",
  },
  1: {
    label: "Employer claim",
    description:
      "Accessibility support is listed by the employer. It is not independently verified.",
    short: "Employer claim",
  },
  2: {
    label: "Employer statement",
    description:
      "The employer answered a candidate's accessibility question. This is still an employer statement until candidates who applied confirm it.",
    short: "Employer statement",
  },
  3: {
    label: "Confirmed by candidates",
    description:
      "Candidates who applied to this employer confirmed the process accessibility in their feedback.",
    short: "Candidate confirmed",
  },
  4: {
    label: "Basic checks passed",
    description:
      "Basic automated checks of the application page found no critical HTML failures. This is not a full accessibility audit and does not mean the page is accessible.",
    short: "Basic checks passed",
  },
};

export type TrustSummary = {
  level: TrustLevel;
  label: string;
  description: string;
  confirmations: number;
  lastConfirmedAt?: string | undefined;
  answers: number;
  answerConfirmations: number;
  answerDisputes: number;
  disputed: boolean;
  audit?: Job["audit"];
};

const RATING_KEYS = ["application", "interview", "communication", "assessment"] as const;

export function isPositiveFeedbackRatings(raw: unknown): boolean {
  let obj: unknown = raw;
  if (typeof raw === "string") {
    try {
      obj = JSON.parse(raw);
    } catch {
      return false;
    }
  }
  if (!obj || typeof obj !== "object") return false;
  const record = obj as Record<string, unknown>;
  const values: number[] = [];
  for (const key of RATING_KEYS) {
    const n = Number(record[key]);
    if (Number.isFinite(n) && n >= 1 && n <= 5) values.push(n);
  }
  if (values.length === 0) return false;
  if (values.some((v) => v <= 2)) return false;
  const avg = values.reduce((a, b) => a + b, 0) / values.length;
  return avg >= 3.5;
}

export function jobTrust(job: Job): TrustSummary {
  const feedbackConfirmations = job.candidateConfirmations ?? 0;
  const answerConfirmations = job.answerConfirmations ?? 0;
  const answerDisputes = job.answerDisputes ?? 0;
  const confirmations = feedbackConfirmations + answerConfirmations;
  const answers = job.accessAnswers?.length ?? 0;
  const audit = job.audit ?? null;
  const disputed = answerDisputes > answerConfirmations;

  let level: TrustLevel = 0;
  if (job.access.length > 0) level = 1;
  if (answers > 0) level = 2;
  if (confirmations > 0) level = 3;
  // A disputed answer cannot outrank the employer's own statement.
  if (disputed && level > 2) level = 2;

  return {
    level,
    label: TRUST_LEVELS[level].label,
    description: TRUST_LEVELS[level].description,
    confirmations,
    ...(job.lastCandidateConfirmation ? { lastConfirmedAt: job.lastCandidateConfirmation } : {}),
    answers,
    answerConfirmations,
    answerDisputes,
    disputed,
    ...(audit ? { audit } : {}),
  };
}

/**
 * Public commitments badge rule: every core need is listed or answered. It
 * rewards employers who fill the passport, not employers who claim the most.
 */
export function hasAccessCommitment(job: Job): boolean {
  return CORE_NEEDS.every((need) => {
    if (job.access.includes(need)) return true;
    const answer = answerFor(job, need);
    return Boolean(answer && answer.status === "met");
  });
}

export function trustEvidenceLine(trust: TrustSummary): string {
  const parts: string[] = [];
  if (trust.confirmations > 0) {
    parts.push(
      `${trust.confirmations} candidate${trust.confirmations === 1 ? "" : "s"} confirmed` +
        (trust.lastConfirmedAt
          ? ` • last ${new Date(trust.lastConfirmedAt).toLocaleDateString()}`
          : ""),
    );
  } else {
    parts.push("No candidate confirmations yet");
  }
  if (trust.answers > 0)
    parts.push(`${trust.answers} employer answer${trust.answers === 1 ? "" : "s"} on record`);
  if (trust.answerConfirmations > 0)
    parts.push(
      `${trust.answerConfirmations} applied candidate${trust.answerConfirmations === 1 ? "" : "s"} confirmed an answer`,
    );
  if (trust.answerDisputes > 0) parts.push(`${trust.answerDisputes} disputed`);
  if (trust.audit)
    parts.push(
      `basic checks on the application page ${new Date(trust.audit.checkedAt).toLocaleDateString()} • ${trust.audit.failures} issue${trust.audit.failures === 1 ? "" : "s"}${trust.audit.incomplete ? " (incomplete)" : ""}`,
    );
  return parts.join(" • ");
}

// ---------------------------------------------------------------------------
// Employer view: a score with concrete, data-backed fixes.
// ---------------------------------------------------------------------------

/** Needs that decide whether a candidate can take part at all. */
export const CORE_NEEDS: AccessFeature[] = [
  "captioned_meetings",
  "step_free_access",
  "written_instructions",
  "screen_reader",
  "flexible_hours",
  "accessible_interview",
];

export type EmployerAccessJob = {
  id: string;
  title: string;
  status: "draft" | "published" | "closed";
  access: AccessFeature[];
  answeredNeeds: AccessFeature[];
};

export type EmployerAccessInput = {
  jobs: EmployerAccessJob[];
  pendingQuestions: number;
  /**
   * Applications where a shared accommodation request is not mentioned on the
   * listing. This is not proof of rejection, so it is never called that.
   */
  unmentionedRequests: number;
  confirmations: number;
};

export type AccessFix = {
  need: AccessFeature;
  label: string;
  detail: string;
  impact: string;
};

export type EmployerAccessScore = {
  score: number;
  publishedJobs: number;
  answeredSlots: number;
  totalSlots: number;
  fixes: AccessFix[];
  unmentionedRequests: number;
  pendingQuestions: number;
  confirmations: number;
  /** True when every core need is stated/answered on every live job. */
  commitmentsMet: boolean;
};

export function employerAccessScore(input: EmployerAccessInput): EmployerAccessScore {
  const live = input.jobs.filter((job) => job.status === "published");
  let answeredSlots = 0;
  const missing = new Map<AccessFeature, string[]>();

  for (const job of live) {
    for (const need of CORE_NEEDS) {
      const covered = job.access.includes(need) || job.answeredNeeds.includes(need);
      if (covered) answeredSlots += 1;
      else {
        const titles = missing.get(need) ?? [];
        titles.push(job.title);
        missing.set(need, titles);
      }
    }
  }

  const totalSlots = live.length * CORE_NEEDS.length;
  const score = totalSlots ? Math.round((answeredSlots / totalSlots) * 100) : 0;

  const fixes: AccessFix[] = Array.from(missing.entries())
    .map(([need, titles]) => {
      const label = ACCESS_FEATURES[need];
      return {
        need,
        label,
        detail: `${titles.length} live job${titles.length === 1 ? "" : "s"} do${titles.length === 1 ? "es" : ""} not state this: ${titles.slice(0, 3).join(", ")}${titles.length > 3 ? "…" : ""}.`,
        impact:
          input.unmentionedRequests > 0
            ? `${input.unmentionedRequests} applicant request${input.unmentionedRequests === 1 ? "" : "s"} are not mentioned on your live listings. That is not proof anyone was rejected, but it is what candidates see as unknown.`
            : "Candidates see this as “unknown” and have to ask before applying.",
      };
    })
    .sort((a, b) => a.label.localeCompare(b.label));

  return {
    score,
    publishedJobs: live.length,
    answeredSlots,
    totalSlots,
    fixes,
    unmentionedRequests: input.unmentionedRequests,
    pendingQuestions: input.pendingQuestions,
    confirmations: input.confirmations,
    commitmentsMet: totalSlots > 0 && answeredSlots === totalSlots,
  };
}
