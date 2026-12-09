import type { Feedback, FeedbackCategory } from "./app-state";
import { FEEDBACK_CATEGORIES } from "./app-state";

export type InsightRow = { key: FeedbackCategory; label: string; average: number; count: number };

export type EmployerInsights = {
  rows: InsightRow[];
  responses: number;
  /** Retained for API compatibility; there is no demo data any more. */
  demo: boolean;
  enough: boolean;
};

/** Minimum submissions before any aggregate is shown, to protect anonymity. */
export const MIN_RESPONSES = 3;

/**
 * Ratings are shown only when real submissions reach MIN_RESPONSES. There are
 * deliberately no demo/seed ratings: a number shown here always came from
 * candidates.
 */
export function employerInsights(company: string, feedback: Feedback[]): EmployerInsights {
  const mine = feedback.filter((f) => f.company === company);
  if (mine.length >= MIN_RESPONSES) {
    const rows = FEEDBACK_CATEGORIES.map(({ key, label }) => {
      const values = mine.map((f) => f.ratings[key]).filter((v): v is number => Boolean(v));
      const average = values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;
      return { key, label, average, count: values.length };
    });
    return { rows, responses: mine.length, demo: false, enough: true };
  }

  return { rows: [], responses: mine.length, demo: false, enough: false };
}
