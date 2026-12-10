import { CITIES } from "../jobs-data";

/**
 * Small, pure helpers for the voice question flow.
 *
 * The Hands-free HUD asks one question at a time ("What job title?", "Which
 * location?"). These helpers keep that logic out of the React hook so it can be
 * tested without a microphone or a browser.
 */

export type JobSearchDraft = {
  title: string;
  /** Empty string means the user skipped the location question. */
  location: string;
};

const CANCEL =
  /^(?:cancel|stop|cancel that|never mind|nevermind|forget it|go back|back|no|no thanks|exit|quit|leave it)$/i;

export function isCancelPhrase(text: string): boolean {
  return CANCEL.test(text.trim().replace(/[.!?]+$/, ""));
}

const REPEAT =
  /^(?:repeat|repeat that|say again|say that again|what did you say|again|again please|pardon)$/i;

export function isRepeatPhrase(text: string): boolean {
  return REPEAT.test(text.trim().replace(/[.!?]+$/, ""));
}

const AFFIRMATIVE =
  /^(?:yes|yeah|yep|yes please|confirm|confirmed|correct|do it|go ahead|go for it|sure|ok|okay|please do|submit|proceed|that's right|thats right)$/i;

export function isAffirmative(text: string): boolean {
  return AFFIRMATIVE.test(text.trim().replace(/[.!?]+$/, ""));
}

const NEGATIVE = /^(?:no|nope|no thanks|don't|do not|not now|cancel|stop|discard)$/i;

export function isNegative(text: string): boolean {
  return NEGATIVE.test(text.trim().replace(/[.!?]+$/, ""));
}

const SKIP =
  /^(?:skip|skip it|any|anywhere|any location|all|all cities|no preference|does not matter|doesn't matter|remote or anywhere)$/i;

export function isSkipPhrase(text: string): boolean {
  return SKIP.test(text.trim().replace(/[.!?]+$/, ""));
}

/** True for text that reads as a question, e.g. "how does matching work?" */
export function looksLikeQuestion(text: string): boolean {
  const clean = text.trim().toLowerCase();
  return (
    clean.endsWith("?") ||
    /^(?:what|how|why|when|where|who|which|can|could|do|does|did|is|are|should|would)\b/.test(clean)
  );
}

const LEAD_IN =
  /^(?:i(?:'m| am)? (?:looking|searching|hunting) for|i want|i would like|i'd like|find me|search for|show me|looking for|search|find|a|an|the)\s+/i;

/** Turns a spoken answer into a short search phrase, e.g. "a data analyst" -> "data analyst". */
export function cleanAnswer(text: string): string {
  let value = text
    .toLowerCase()
    .replace(/[.!?,;:]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  let changed = true;
  while (changed) {
    changed = false;
    const next = value.replace(LEAD_IN, "").trim();
    if (next !== value) {
      value = next;
      changed = true;
    }
  }
  value = value
    .replace(/\b(?:jobs?|roles?|positions?|openings?|vacancies)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return value;
}

/** Resolves a spoken place to one of the project's real cities, or to Remote. */
export function matchLocation(text: string): string | null {
  const clean = text
    .toLowerCase()
    .replace(/[.!?,;:]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (/\b(remote|work from home|wfh|from home)\b/.test(clean)) return "Remote";

  const city = CITIES.find((name) => {
    const base = name.toLowerCase();
    return (
      clean === base ||
      new RegExp(`\\b${base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(clean)
    );
  });
  return city ?? null;
}

/** Builds a query the job search already understands, e.g. "data analyst, Pune or remote". */
export function buildJobSearchQuery({ title, location }: JobSearchDraft): string {
  const cleanTitle = cleanAnswer(title);
  if (!location) return cleanTitle;
  if (location === "Remote") return `${cleanTitle} remote`.trim();
  return `${cleanTitle}, ${location} or remote`.trim();
}

/** Names of key actions that must never run straight from speech. */
const CONSEQUENTIAL =
  /(?:^|\b)(apply|submit|send|delete|remove|withdraw|confirm|pay|publish|post job|sign out|log out|deactivate)(?:\b|$)/i;

export function isConsequentialLabel(label: string): boolean {
  return CONSEQUENTIAL.test(label);
}

/** A short, spoken list of choices, e.g. "Save job, Apply now, or Share". */
export function describeChoices(labels: string[]): string {
  const unique = Array.from(new Set(labels)).slice(0, 4);
  if (unique.length <= 1) return unique[0] ?? "";
  return `${unique.slice(0, -1).join(", ")}, or ${unique[unique.length - 1]}`;
}
