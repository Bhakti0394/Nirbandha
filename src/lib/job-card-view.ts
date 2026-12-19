import type { Job } from "./jobs-data";
import { buildPassport } from "./passport";

/**
 * Values for the job card fit ring. Everything comes from buildPassport, so
 * the ring always agrees with the Passport on the job page and the dashboard.
 */
export type FitRingValue = {
  met: number;
  total: number;
  /** 0 to 1, the filled part of the ring. */
  fraction: number;
  /** Short text inside the ring, for example "3/5". */
  short: string;
  /** Accessible name for the ring, for example "3 of 5 needs confirmed". */
  label: string;
};

export function fitRingValue(needs: string[], job: Job): FitRingValue {
  const passport = buildPassport(needs, job);
  const met = passport.met;
  const total = passport.total;
  return {
    met,
    total,
    fraction: total > 0 ? met / total : 0,
    short: `${met}/${total}`,
    label: `${met} of ${total} needs confirmed`,
  };
}

const MONO_TINTS = [
  "nb-mono-1",
  "nb-mono-2",
  "nb-mono-3",
  "nb-mono-4",
  "nb-mono-5",
  "nb-mono-6",
] as const;

export function companyHash(company: string): number {
  let h = 0;
  for (let i = 0; i < company.length; i += 1) {
    h = (h * 31 + company.charCodeAt(i)) >>> 0;
  }
  return h;
}

/** Deterministic tint class for a company monogram tile (1 of 6 tokens). */
export function monogramTint(company: string): string {
  return MONO_TINTS[companyHash(company) % MONO_TINTS.length]!;
}

/** One or two initials from the company name. */
export function companyInitials(company: string): string {
  const words = company
    .replace(/[^A-Za-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return "?";
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return (words[0]![0]! + words[1]![0]!).toUpperCase();
}
