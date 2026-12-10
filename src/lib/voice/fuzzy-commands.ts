import type { VoiceCommand, VoiceCommandType } from "./types";

/**
 * Tolerant matching for speech recognition mistakes.
 *
 * Speech engines frequently return a near-miss such as "open joe" for
 * "open job". Strict patterns miss these. This module compares the heard text
 * with a small table of aliases using three signals: normalised text, edit
 * distance and a simple phonetic key. A match is accepted only when it is
 * clearly better than the runner-up, so the assistant never guesses.
 */

type AliasEntry = {
  type: VoiceCommandType;
  payload?: string | number;
  /** Canonical phrase shown in "Did you mean …?" prompts. */
  canonical: string;
};

/** Spoken aliases, including common mishearings. */
const ALIASES: Record<string, AliasEntry> = {
  "open job": { type: "open_job", canonical: "open job" },
  "open the job": { type: "open_job", canonical: "open job" },
  "open joe": { type: "open_job", canonical: "open job" },
  "open zune": { type: "open_job", canonical: "open job" },
  "open jub": { type: "open_job", canonical: "open job" },
  "open zob": { type: "open_job", canonical: "open job" },
  "open jobs": { type: "nav_jobs", canonical: "open jobs" },
  "open job search": { type: "nav_jobs", canonical: "open jobs" },
  "open the jobs": { type: "nav_jobs", canonical: "open jobs" },
  "find jobs": { type: "nav_jobs", canonical: "find jobs" },
  "show jobs": { type: "nav_jobs", canonical: "open jobs" },
  "job search": { type: "nav_jobs", canonical: "open jobs" },
  "save job": { type: "click_text", payload: "save job", canonical: "save job" },
  "go back": { type: "nav_back", canonical: "go back" },
  "come back": { type: "nav_back", canonical: "go back" },
  "go forward": { type: "nav_forward", canonical: "go forward" },
  "open dashboard": { type: "nav_dashboard", canonical: "open dashboard" },
  "open my dashboard": { type: "nav_dashboard", canonical: "open dashboard" },
  "show dashboard": { type: "nav_dashboard", canonical: "open dashboard" },
  "open profile": { type: "nav_profile", canonical: "open profile" },
  "open my profile": { type: "nav_profile", canonical: "open profile" },
  "my applications": { type: "nav_applications", canonical: "my applications" },
  "open applications": { type: "nav_applications", canonical: "my applications" },
  "open my applications": { type: "nav_applications", canonical: "my applications" },
  "open settings": { type: "nav_accessibility", canonical: "open accessibility settings" },
  "accessibility settings": {
    type: "nav_accessibility",
    canonical: "open accessibility settings",
  },
  "high contrast": { type: "toggle_contrast", canonical: "high contrast" },
  "dark mode": { type: "toggle_theme", payload: "dark", canonical: "dark mode" },
  "light mode": { type: "toggle_theme", payload: "light", canonical: "light mode" },
  "read page": { type: "read_page", canonical: "read the page" },
  "read aloud": { type: "read_page", canonical: "read the page" },
  "stop reading": { type: "stop_speech", canonical: "stop reading" },
  "scroll down": { type: "scroll_down", canonical: "scroll down" },
  "scroll up": { type: "scroll_up", canonical: "scroll up" },
  "show numbers": { type: "show_numbers", canonical: "show numbers" },
  "next job": { type: "next_job", canonical: "next job" },
  "previous job": { type: "previous_job", canonical: "previous job" },
  sleep: { type: "sleep", canonical: "sleep" },
  "go to sleep": { type: "sleep", canonical: "sleep" },
  wake: { type: "wake", canonical: "wake up" },
  "wake up": { type: "wake", canonical: "wake up" },
  help: { type: "help", canonical: "help" },
};

/** Short phrases shown as hints in the voice panel. */
export const VOICE_PHRASE_HINTS = [
  "Open jobs",
  "Open job",
  "Open first job",
  "Save job",
  "Go back",
  "Show numbers",
  "High contrast",
  "Read the page",
] as const;

const ALIAS_KEYS = Object.keys(ALIASES);

export function normalizeSpoken(text: string): string {
  return text
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Small domain-specific phonetic key: enough for near-miss speech, not a full Soundex. */
function phoneticKey(word: string): string {
  return word
    .replace(/ph/g, "f")
    .replace(/[ck]s/g, "x")
    .replace(/z/g, "s")
    .replace(/j/g, "g")
    .replace(/y/g, "i")
    .replace(/[aeiou]+/g, "a")
    .replace(/(.)\1+/g, "$1");
}

function editDistance(a: string, b: string): number {
  const rows = a.length + 1;
  const cols = b.length + 1;
  const grid: number[][] = Array.from({ length: rows }, () => new Array<number>(cols).fill(0));
  for (let i = 0; i < rows; i++) grid[i]![0] = i;
  for (let j = 0; j < cols; j++) grid[0]![j] = j;
  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      grid[i]![j] = Math.min(
        grid[i - 1]![j]! + 1,
        grid[i]![j - 1]! + 1,
        grid[i - 1]![j - 1]! + cost,
      );
    }
  }
  return grid[a.length]![b.length]!;
}

function similarity(heard: string, alias: string): number {
  const distance = editDistance(heard, alias);
  const maxLen = Math.max(heard.length, alias.length, 1);
  let score = 1 - distance / maxLen;
  const heardWords = heard.split(" ");
  const aliasWords = alias.split(" ");
  if (heardWords.length === aliasWords.length) {
    const phoneticHits = heardWords.filter((word, index) => {
      const target = aliasWords[index]!;
      return phoneticKey(word) === phoneticKey(target) || editDistance(word, target) <= 1;
    }).length;
    score += (phoneticHits / aliasWords.length) * 0.15;
  }
  return Math.min(1, score);
}

export type FuzzyMatch = {
  command: VoiceCommand;
  confidence: number;
  corrected: string;
};

/**
 * Returns the single best near-match, or null when the speech is too far from
 * every alias or two aliases fit equally well.
 */
export function matchFuzzyCommand(rawText: string): FuzzyMatch | null {
  const heard = normalizeSpoken(rawText);
  if (!heard) return null;
  // Long sentences are search text or questions, not commands.
  if (heard.split(" ").length > 5) return null;

  // Several aliases can mean the same command ("open job", "open joe").
  // Compare whole intents, not single spellings, or two spellings of one
  // command would look like a tie and block the match.
  const groups = new Map<string, { alias: string; entry: AliasEntry; score: number }>();
  for (const alias of ALIAS_KEYS) {
    const entry = ALIASES[alias]!;
    const score = similarity(heard, alias);
    const current = groups.get(entry.canonical);
    if (!current || score > current.score) {
      groups.set(entry.canonical, { alias, entry, score });
    }
  }

  let best: { alias: string; entry: AliasEntry; score: number } | null = null;
  let second = 0;
  for (const group of groups.values()) {
    if (!best || group.score > best.score) {
      if (best) second = Math.max(second, best.score);
      best = group;
    } else if (group.score > second) {
      second = group.score;
    }
  }

  if (!best) return null;

  const length = normalizeSpoken(best.alias).length;
  // Short phrases must match almost exactly; long phrases tolerate more.
  const threshold = length <= 6 ? 0.82 : length <= 10 ? 0.74 : 0.68;
  const margin = best.score - second;

  if (best.score < threshold) return null;
  // Two very close aliases mean the intent is unclear.
  if (margin < 0.06) return null;

  const entry = best.entry;
  return {
    command: {
      type: entry.type,
      ...(entry.payload !== undefined ? { payload: entry.payload } : {}),
      rawText,
      confidence: Number(best.score.toFixed(2)),
      corrected: entry.canonical,
    },
    confidence: best.score,
    corrected: entry.canonical,
  };
}

/**
 * Returns the best command for any of the recognition alternatives. Strict
 * parsing runs elsewhere first; this only compares alternatives to each other.
 */
export function matchBestAlternative(alternatives: string[]): FuzzyMatch | null {
  let best: FuzzyMatch | null = null;
  for (const alternative of alternatives) {
    const match = matchFuzzyCommand(alternative);
    if (match && (!best || match.confidence > best.confidence)) best = match;
  }
  return best;
}
