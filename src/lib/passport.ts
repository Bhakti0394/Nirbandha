import { ACCESS_FEATURES, type AccessFeature, type AccessStatement, type Job } from "./jobs-data";
import { needAliases, normalisePrefs } from "./prefs";
import { statementOutcome } from "./loop";

/** True when the listing states the need, or an old name for the same need. */
export function jobHasAccess(job: Job, key: AccessFeature): boolean {
  return needAliases(key).some((alias) => job.access.includes(alias));
}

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

export type NeedOutcome = "met" | "not_met" | "unknown";

/**
 * Where a need's status comes from. These five words are used everywhere the
 * Passport is shown, so the wording cannot drift between pages.
 */
export type PassportSource =
  | "candidate_confirmed"
  | "employer_statement"
  | "employer_answered"
  | "employer_claim"
  | "page_check"
  | "listing"
  | "not_stated";

export const STATUS_LABELS: Record<NeedOutcome, string> = {
  met: "Met",
  not_met: "Not met",
  unknown: "Unknown",
};

export const STATUS_HELP: Record<NeedOutcome, string> = {
  met: "The employer listed this support, or said yes to a candidate question.",
  not_met: "The employer said this support is not available.",
  unknown:
    "The employer has not said yet. It is not a no. It is never counted as met or as not met.",
};

export const SOURCE_LABELS: Record<PassportSource, string> = {
  candidate_confirmed: "Candidate confirmed",
  employer_statement: "Employer statement",
  employer_answered: "Employer answered",
  employer_claim: "Employer claim",
  page_check: "Page check",
  listing: "Listing",
  not_stated: "Not stated",
};

export const SOURCE_HELP: Record<PassportSource, string> = {
  candidate_confirmed:
    "The employer answered a candidate question, and at least one candidate who applied confirmed it.",
  employer_statement: "The employer stated this on the job's accessibility form.",
  employer_answered:
    "The employer answered a candidate question about this need in the public Q&A thread.",
  employer_claim: "The employer listed this support on the job. It is not checked by Nirbandha.",
  page_check:
    "An automated check of the employer's application page. It never sets a need to met alone.",
  listing: "The listing itself states the work mode for this role.",
  not_stated: "The employer has not listed or answered this need.",
};

/** A statement older than this many days is shown as stale and not counted as met. */
export const STALE_AFTER_DAYS = 365;

/** Physical workplace needs that may not apply to a fully remote role. */
export const PHYSICAL_NEEDS: AccessFeature[] = [
  "step_free_access",
  "accessible_washrooms",
  "accessible_transport",
  "accessible_workplace",
];

const SORT_ORDER: Record<NeedOutcome, number> = { not_met: 0, unknown: 1, met: 2 };

export function isStale(dateISO: string | undefined, now: number = Date.now()): boolean {
  if (!dateISO) return false;
  const time = new Date(dateISO).getTime();
  if (Number.isNaN(time)) return false;
  return now - time > STALE_AFTER_DAYS * 24 * 60 * 60 * 1000;
}

export function formatPassportDate(dateISO: string | undefined): string {
  if (!dateISO) return "Date not recorded";
  const date = new Date(dateISO);
  if (Number.isNaN(date.getTime())) return "Date not recorded";
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
}

export type PassportEntry = {
  key: AccessFeature;
  label: string;
  outcome: NeedOutcome;
  /** One-sentence plain-words explanation of the status. */
  detail: string;
  /** Fixed set of source words, always present. */
  source: PassportSource;
  sourceLabel: string;
  /** Free text from the employer answer, or a demo-listing note. */
  sourceNote?: string | undefined;
  date?: string | undefined;
  /** Human date, or "Date not recorded" when the source carries no date. */
  dateLabel: string;
  /** The statement is older than a year and is not counted as met. */
  stale: boolean;
  /** More applied candidates disputed it than confirmed it. Not counted as met. */
  contested: boolean;
  /** False when the need is unlikely to apply to this job (for example, workplace access on a remote role). */
  applies: boolean;
  note?: string | undefined;
  /** Full sentence for screen readers. */
  sentence: string;
  /** Only set when the employer answered this need. */
  answer?: AccessAnswer | undefined;
  /** Only set when the Passport read an employer AccessStatement. */
  statement?: AccessStatement | undefined;
};

export type Passport = {
  entries: PassportEntry[];
  met: number;
  notMet: number;
  unknown: number;
  total: number;
  hasNeeds: boolean;
  /** No employer listing and no answers at all for this job. */
  noInfo: boolean;
  /** "2 of 4 confirmed · 1 not met · 1 unknown" — the shared summary line. */
  summary: string;
  /** Needs that still need an employer answer, ready for "Ask employer". */
  unanswered: AccessFeature[];
};

export function answerFor(job: Job, key: AccessFeature): AccessAnswer | null {
  const aliases = needAliases(key);
  return job.accessAnswers?.find((answer) => aliases.includes(answer.key)) ?? null;
}

/** The employer's latest AccessStatement for a need, if any. */
export function statementFor(job: Job, key: AccessFeature): AccessStatement | null {
  const aliases = needAliases(key);
  return job.accessStatements?.find((statement) => aliases.includes(statement.needKey)) ?? null;
}

export function buildPassport(needs: string[], job: Job, now: number = Date.now()): Passport {
  const keys = normalisePrefs(needs);
  const isDemo = job.source !== "employer";
  const entries: PassportEntry[] = keys.map((key) => {
    const label = ACCESS_FEATURES[key];
    const answer = answerFor(job, key);
    const listed = jobHasAccess(job, key);
    const applies = !(job.workMode === "Remote" && PHYSICAL_NEEDS.includes(key));
    const note = applies
      ? undefined
      : "This role is remote. Workplace access may not apply, but interview access can still matter.";

    const base = { key, label, applies, ...(note ? { note } : {}) };
    let entry: Omit<PassportEntry, "sentence">;

    const statement = statementFor(job, key);

    if (statement) {
      // AccessStatement is the employer's own statement, with source and date.
      // yes -> Met, no -> Not met, not_sure -> Unknown. Never "verified".
      const outcome: NeedOutcome = statementOutcome(statement.state);
      const source: PassportSource =
        statement.origin === "employer_answer" ? "employer_answered" : "employer_statement";
      const dateLabel = formatPassportDate(statement.statedAt);
      const detail =
        outcome === "met"
          ? source === "employer_answered"
            ? "The employer answered a candidate question and stated this is available. It is an employer statement, not a verification."
            : "The employer stated this is available. It is an employer statement, not a verification."
          : outcome === "not_met"
            ? "The employer stated this is not available."
            : "The employer is not sure yet. It is shown as unknown, not as a no.";
      entry = {
        ...base,
        outcome,
        detail,
        source,
        sourceLabel: SOURCE_LABELS[source],
        ...(statement.note ? { sourceNote: statement.note } : {}),
        date: statement.statedAt,
        dateLabel,
        stale: false,
        contested: false,
        statement,
      };
    } else if (answer) {
      const confirms = answer.confirms ?? 0;
      const disputes = answer.disputes ?? 0;
      const contested = disputes > confirms;
      const stale = isStale(answer.answeredAt, now);
      const source: PassportSource =
        confirms > 0 && !contested ? "candidate_confirmed" : "employer_statement";
      const dateLabel = formatPassportDate(answer.answeredAt);
      let outcome: NeedOutcome = answer.status === "met" ? "met" : "not_met";
      let detail =
        answer.status === "met"
          ? "The employer states this is available. It is an employer statement, not a verification."
          : "The employer states this is not available.";
      if (contested) {
        outcome = "unknown";
        detail = `Applied candidates disputed this answer more often than they confirmed it (${confirms} confirmed, ${disputes} disputed). It is not counted as met or not met.`;
      } else if (stale) {
        outcome = "unknown";
        detail = `The employer's last answer is older than a year (${dateLabel}). Ask again to check it still applies.`;
      }
      entry = {
        ...base,
        outcome,
        detail,
        source,
        sourceLabel: SOURCE_LABELS[source],
        sourceNote: answer.source,
        date: answer.answeredAt,
        dateLabel,
        stale,
        contested,
        answer,
      };
    } else if (key === "remote_work" && (job.workMode === "Hybrid" || job.workMode === "Remote")) {
      // The listing's own work mode answers "Remote or hybrid work". An
      // employer answer still wins above; On-site and missing mode stay unknown.
      const date = job.source === "employer" ? job.postedAt : undefined;
      const stale = isStale(date, now);
      const source: PassportSource = "listing";
      const dateLabel = formatPassportDate(date);
      entry = {
        ...base,
        outcome: stale ? "unknown" : "met",
        detail: stale
          ? `The listing is older than a year (${dateLabel}) and says this role is ${job.workMode}. Ask the employer to confirm it still applies.`
          : `The listing says this role is ${job.workMode}. It is the employer's own listing, not a check by Nirbandha.`,
        source,
        sourceLabel: SOURCE_LABELS[source],
        sourceNote: `Work mode: ${job.workMode}`,
        ...(date ? { date } : {}),
        dateLabel,
        stale,
        contested: false,
      };
    } else if (listed) {
      const date = job.source === "employer" ? job.postedAt : undefined;
      const stale = isStale(date, now);
      const source: PassportSource = "employer_claim";
      const dateLabel = formatPassportDate(date);
      entry = {
        ...base,
        outcome: stale ? "unknown" : "met",
        detail: stale
          ? `The employer listed this more than a year ago (${dateLabel}). Ask them to confirm it still applies.`
          : isDemo
            ? "Listed on this demo job. Accessibility details are illustrative, not checked."
            : "Listed by the employer on this job. It is an employer claim, not a check by Nirbandha.",
        source,
        sourceLabel: SOURCE_LABELS[source],
        sourceNote: isDemo ? "Demo listing (illustrative)" : "Listed by the employer",
        ...(date ? { date } : {}),
        dateLabel,
        stale,
        contested: false,
      };
    } else {
      entry = {
        ...base,
        outcome: "unknown",
        detail: "The employer has not said. Ask them and the answer is saved here.",
        source: "not_stated",
        sourceLabel: SOURCE_LABELS.not_stated,
        dateLabel: "Date not recorded",
        stale: false,
        contested: false,
      };
    }

    const flags = [
      entry.stale ? "Stale, older than a year." : "",
      entry.contested ? "Disputed by applied candidates." : "",
    ]
      .filter(Boolean)
      .join(" ");
    const sentence = `${label}: ${STATUS_LABELS[entry.outcome]}. ${entry.sourceLabel}, ${entry.dateLabel}.${flags ? ` ${flags}` : ""}`;
    return { ...entry, sentence };
  });

  // Unmet needs first, then unknown, then met: what needs action comes first.
  entries.sort((a, b) => SORT_ORDER[a.outcome] - SORT_ORDER[b.outcome]);

  const met = entries.filter((e) => e.outcome === "met").length;
  const notMet = entries.filter((e) => e.outcome === "not_met").length;
  const unknown = entries.filter((e) => e.outcome === "unknown").length;
  const total = entries.length;
  const summary = total
    ? `${met} of ${total} confirmed · ${notMet} not met · ${unknown} unknown`
    : "Choose your needs to see how this job fits you.";
  const noInfo =
    job.access.length === 0 &&
    (job.accessAnswers?.length ?? 0) === 0 &&
    (job.accessStatements?.length ?? 0) === 0;

  return {
    entries,
    met,
    notMet,
    unknown,
    total,
    hasNeeds: total > 0,
    noInfo,
    summary,
    unanswered: entries.filter((e) => e.outcome === "unknown").map((e) => e.key),
  };
}

/**
 * One plain-language line that says why a job fits the chosen needs.
 * Uses the same Passport outcomes as the card summary, so the words agree.
 */
export function fitReasonLine(needs: string[], job: Job): string {
  const passport = buildPassport(needs, job);
  if (!passport.hasNeeds) return "";
  const parts: string[] = [];
  const met = passport.entries.filter((e) => e.outcome === "met");
  const notMet = passport.entries.filter((e) => e.outcome === "not_met");
  const unknown = passport.entries.filter((e) => e.outcome === "unknown");
  if (notMet.length) {
    parts.push(`${notMet[0]!.label} is not offered.`);
  }
  if (met.length) {
    const names = met.slice(0, 2).map((e) => e.label.toLowerCase());
    parts.push(`Confirms ${names.join(" and ")}.`);
  }
  if (unknown.length) {
    parts.push(`${unknown[0]!.label} not stated yet.`);
  }
  return parts.join(" ");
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
  if (answers > 0 || audit) level = 2;
  if (confirmations > 0) level = 3;
  if (audit && audit.critical === 0 && !audit.incomplete) level = 4;
  // A disputed answer cannot outrank the employer's own statement.
  if (disputed && level > 2 && !(audit && audit.critical === 0 && !audit.incomplete)) level = 2;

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
