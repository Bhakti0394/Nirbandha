import type { Job } from "./jobs-data";
import type { Filters } from "./search";

/**
 * The one line under the hero count. It is always computed from the results
 * for the current filters, so it can never show a number the list disagrees
 * with. With no filter set it returns "" and the line is not shown.
 */
export function heroCountLine(filters: Filters, results: Job[]): string {
  const count = results.length;
  const city = filters.cities[0];
  const mode = filters.workModes[0];
  const type = filters.employment[0];
  if (city && mode) return `${count} ${mode.toLowerCase()} in ${city}`;
  if (city) return `${count} ${count === 1 ? "job" : "jobs"} in ${city}`;
  if (mode) return `${count} ${mode.toLowerCase()}`;
  if (type) return `${count} ${type.toLowerCase()}`;
  if (filters.q.trim()) return `${count} for “${filters.q.trim()}”`;
  return "";
}
