import { z } from "zod";
import { ACCESS_FEATURES, CANONICAL_NEEDS, type AccessFeature } from "./jobs-data";

/**
 * Shared rules for the employer-to-candidate loop: question moderation, answer
 * validation, rate limits and small display helpers. No storage and no network
 * here, so the server, the UI and the tests use the same rules.
 */

export type QuestionStatus = "open" | "answered";
export type QuestionModeration = "ok" | "hidden";
export type AnswerOutcome = "met" | "not_met" | "no_change";
export type AnswerStatus = "draft" | "published";

export const QUESTION_MAX_LENGTH = 500;
export const ANSWER_MAX_LENGTH = 600;
export const STATEMENT_NOTE_MAX_LENGTH = 200;

/** Asking limits: 5 questions per candidate per job per day, 20 per day in total. */
export const QUESTION_RATE_LIMITS = { perJobPerDay: 5, perDay: 20 } as const;

export type PublicAnswer = {
  id: string;
  questionId: string;
  text: string;
  outcome: AnswerOutcome;
  createdAt: string;
  /** Employer company name shown as "Answered by <company>". */
  company: string;
  /** Need the answer changed, when the outcome changed a need. */
  changedNeed: AccessFeature | null;
  changedNeedLabel: string | null;
  /** "Met" or "Not met" when the Passport changed, else null. */
  changedTo: "Met" | "Not met" | null;
};

/**
 * Public thread entry. It never carries askerId, name, account, profile or any
 * access needs of the person who asked.
 */
export type PublicQuestion = {
  id: string;
  jobId: string;
  jobTitle: string;
  company: string;
  needKey: AccessFeature | null;
  needLabel: string | null;
  text: string;
  createdAt: string;
  status: QuestionStatus;
  answer: PublicAnswer | null;
};

/** Employer inbox entry. It also never carries asker information. */
export type EmployerQuestion = PublicQuestion & {
  jobStatus: "draft" | "published" | "closed";
  /** Current Passport state for the related need, before this answer. */
  currentState: "met" | "not_met" | "unknown" | null;
  draft: { text: string; outcome: AnswerOutcome; updatedAt: string } | null;
};

const CANONICAL_TUPLE = CANONICAL_NEEDS as [AccessFeature, ...AccessFeature[]];

export const needKeySchema = z.enum(CANONICAL_TUPLE);
export const statementStateSchema = z.enum(["yes", "no", "not_sure"]);
export const answerOutcomeSchema = z.enum(["met", "not_met", "no_change"]);

export const statementInputSchema = z.object({
  needKey: needKeySchema,
  state: statementStateSchema,
  note: z.string().trim().max(STATEMENT_NOTE_MAX_LENGTH).default(""),
});

export const askQuestionSchema = z.object({
  jobId: z.string().min(1).max(200),
  needKey: needKeySchema.nullable().optional(),
  text: z.string().max(QUESTION_MAX_LENGTH * 2),
});

export const answerInputSchema = z.object({
  questionId: z.string().min(1).max(200),
  text: z.string().max(ANSWER_MAX_LENGTH * 2),
  outcome: answerOutcomeSchema.default("no_change"),
  confirmedAccurate: z.boolean().optional(),
});

// ---------------------------------------------------------------------------
// Moderation
// ---------------------------------------------------------------------------

/** Remove HTML tags and collapse whitespace. Answers and questions are plain text. */
export function stripHtml(value: string): string {
  return value
    .replace(/<[^>]*>/g, " ")
    .replace(/&(?:nbsp|amp|lt|gt|quot|#39);/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const LINK_PATTERN =
  /(?:https?:\/\/|www\.)\S+|\b[a-z0-9][a-z0-9-]*\.(?:com|net|org|io|co|in|xyz|info|biz|app|dev|me|site|online)\b/i;

/** True when text contains a web link or a bare domain. */
export function containsLink(value: string): boolean {
  return LINK_PATTERN.test(value);
}

const PROFANITY = [
  "fuck",
  "fucking",
  "shit",
  "bitch",
  "asshole",
  "bastard",
  "cunt",
  "dick",
  "whore",
  "slut",
  "motherfucker",
];

/** True when the text contains a basic blocked word (word boundary match). */
export function containsProfanity(value: string): boolean {
  const lower = value.toLowerCase();
  return PROFANITY.some((word) => new RegExp(`\\b${word}\\b`, "i").test(lower));
}

export type TextCheck = { ok: true; value: string } | { ok: false; error: string };

/** Validate a public question. Strips HTML, blocks links and profanity. */
export function validateQuestionText(raw: string): TextCheck {
  const value = stripHtml(raw);
  if (!value) return { ok: false, error: "Write a question before you send it." };
  if (value.length < 5) return { ok: false, error: "Write at least 5 characters." };
  if (value.length > QUESTION_MAX_LENGTH) {
    return { ok: false, error: `Questions can be up to ${QUESTION_MAX_LENGTH} characters.` };
  }
  if (containsLink(raw) || containsLink(value)) {
    return { ok: false, error: "Links are not allowed in questions." };
  }
  if (containsProfanity(value)) {
    return { ok: false, error: "Please remove offensive language." };
  }
  return { ok: true, value };
}

/** Validate an employer answer. Plain text only, max 600 characters. */
export function validateAnswerText(raw: string): TextCheck {
  const value = stripHtml(raw);
  if (!value) return { ok: false, error: "Write an answer before you publish it." };
  if (value.length < 2) return { ok: false, error: "Write at least 2 characters." };
  if (value.length > ANSWER_MAX_LENGTH) {
    return { ok: false, error: `Answers can be up to ${ANSWER_MAX_LENGTH} characters.` };
  }
  if (containsProfanity(value)) {
    return { ok: false, error: "Please remove offensive language." };
  }
  return { ok: true, value };
}

export function validateStatementNote(raw: string | undefined): string {
  return stripHtml(raw ?? "").slice(0, STATEMENT_NOTE_MAX_LENGTH);
}

/** True when the candidate went over either asking limit. */
export function isOverQuestionRateLimit(counts: { jobToday: number; today: number }): boolean {
  return (
    counts.jobToday >= QUESTION_RATE_LIMITS.perJobPerDay ||
    counts.today >= QUESTION_RATE_LIMITS.perDay
  );
}

// ---------------------------------------------------------------------------
// Display helpers
// ---------------------------------------------------------------------------

export function statementOutcome(state: "yes" | "no" | "not_sure"): "met" | "not_met" | "unknown" {
  if (state === "yes") return "met";
  if (state === "no") return "not_met";
  return "unknown";
}

export function outcomeToStatement(outcome: AnswerOutcome): "yes" | "no" | null {
  if (outcome === "met") return "yes";
  if (outcome === "not_met") return "no";
  return null;
}

export function outcomeLabel(outcome: AnswerOutcome): string {
  if (outcome === "met") return "Met";
  if (outcome === "not_met") return "Not met";
  return "Don't change";
}

export function needLabel(key: AccessFeature | null | undefined): string | null {
  if (!key) return null;
  return ACCESS_FEATURES[key] ?? null;
}

/** Short relative time such as "2 days ago" or "5 hours ago". */
export function relativeTime(iso: string, now: number = Date.now()): string {
  const time = new Date(iso).getTime();
  if (Number.isNaN(time)) return "";
  const diff = Math.max(0, now - time);
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} day${days === 1 ? "" : "s"} ago`;
  const months = Math.floor(days / 30);
  return `${months} month${months === 1 ? "" : "s"} ago`;
}

/** Short date used in the public thread, for example "22 Dec 2026". */
export function formatShortDate(dateISO: string | undefined): string {
  if (!dateISO) return "Date not recorded";
  const date = new Date(dateISO);
  if (Number.isNaN(date.getTime())) return "Date not recorded";
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/** The sentence shown in the inbox before an employer publishes an answer. */
export function answerPassportSentence(input: {
  needKey: AccessFeature | null;
  outcome: AnswerOutcome;
  dateLabel: string;
}): string {
  const label = needLabel(input.needKey);
  if (!label) {
    return "This question is not about a listed access need. The answer appears in the public thread and the Passport does not change.";
  }
  if (input.outcome === "no_change") {
    return `${label} stays as it is now. The answer appears in the public thread, and the Passport does not change.`;
  }
  return `${label} will show ${outcomeLabel(input.outcome)} to every candidate, with source "Employer answered, ${input.dateLabel}".`;
}
