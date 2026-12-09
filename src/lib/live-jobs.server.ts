import { searchJobsWithTinyFish, type TinyFishJobResult } from "./tinyfish";
import { ACCESS_FEATURES, CITIES, type AccessFeature } from "./jobs-data";
import { parseCityOrRemoteQuery } from "./search";
import { WORK_SUPPORT_LABELS, type WorkSupportKey } from "./work-support";

/**
 * Server-only. Turns raw TinyFish web-search hits into safe, display-ready
 * "Found online" results for the /jobs page.
 *
 * These are web search results. Nothing here verifies that a job is open or
 * that the workplace is accessible, so no such field exists on purpose.
 */

export type LiveJobResult = {
  id: string;
  title: string;
  /** Link to the page the result was found on. Always http(s). */
  url: string;
  snippet: string;
  company?: string;
  location?: string;
  workMode?: string;
  postedDate?: string;
  /** Explicit wording from the provider's source excerpt, when present. */
  accommodationExcerpt?: string;
  /** Site name reported by the search provider. */
  source: string;
  /** Hostname of `url`, shown so people can see where a link goes. */
  host: string;
};

export type LiveJobsResponse = {
  status: "ok" | "not_configured" | "error";
  /** The (sanitised) query that was actually searched. */
  query: string;
  results: LiveJobResult[];
  emptyReason?: "no_hits" | "no_matching_postings" | "retry_unavailable";
};

export const MAX_LIVE_RESULTS = 10;
const MAX_QUERY_LENGTH = 120;
const CACHE_TTL_MS = 10 * 60_000;
const CACHE_MAX_ENTRIES = 50;
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_CALLS = 30;
const SEARCH_BUDGET_MS = 15_000;
const POSTING_DOMAINS =
  "jobs.smartrecruiters.com,job-boards.greenhouse.io,boards.greenhouse.io,jobs.lever.co,jobs.ashbyhq.com,linkedin.com,indeed.com";

const cache = new Map<string, { at: number; response: LiveJobsResponse }>();
let callTimes: number[] = [];

/** Replace control characters (code < 32 or DEL) with spaces. */
function stripControl(text: string): string {
  let out = "";
  for (const ch of text) {
    const code = ch.charCodeAt(0);
    out += code < 32 || code === 127 ? " " : ch;
  }
  return out;
}

/** Trim, collapse whitespace, drop control characters and cap the length. */
export function sanitizeQuery(raw: string): string {
  return stripControl(raw).replace(/\s+/g, " ").trim().slice(0, MAX_QUERY_LENGTH);
}

export function buildSearchQuery(query: string, cities: string[]): string {
  const alternative = parseCityOrRemoteQuery(query);
  if (alternative.city) {
    return `${alternative.roleQuery} (${JSON.stringify(alternative.city)} OR remote) India jobs apply`;
  }
  const location = cities.map((city) => JSON.stringify(city)).join(" OR ");
  return [query, location && `(${location})`, "India", "jobs apply"].filter(Boolean).join(" ");
}

function clean(text: string, max: number): string {
  const flat = stripControl(text).replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
}

function hashId(value: string): string {
  let h = 5381;
  for (let i = 0; i < value.length; i++) h = ((h << 5) + h + value.charCodeAt(i)) | 0;
  return `live-${(h >>> 0).toString(36)}`;
}

function postingKey(url: URL, excerpt: string): string | undefined {
  const path = url.pathname.replace(/\/$/, "").toLowerCase();
  const host = url.hostname.toLowerCase();
  if ((host === "indeed.com" || host.endsWith(".indeed.com")) && path === "/viewjob") {
    const id = url.searchParams.get("jk");
    if (id) return `${host}${path}?jk=${id}`;
  }
  if (
    ["jobs.lever.co", "jobs.eu.lever.co", "jobs.ashbyhq.com"].includes(host) &&
    /^\/[^/]+\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}(?:\/apply)?$/.test(path)
  ) {
    return `${host}${path.replace(/\/apply$/, "")}`;
  }
  const smartRecruitersId = path.match(/^\/([^/]+)\/(\d{8,})(?:-[^/]+)?(?:\/apply)?$/);
  if (host === "jobs.smartrecruiters.com" && smartRecruitersId) {
    return `${host}/${smartRecruitersId[1]}/${smartRecruitersId[2]}`;
  }
  const linkedInId = path.match(/^\/jobs\/view\/(?:[^/]+-)?(\d+)$/);
  if ((host === "linkedin.com" || host.endsWith(".linkedin.com")) && linkedInId) {
    return `linkedin.com/jobs/view/${linkedInId[1]}`;
  }
  // A job-specific path still only identifies a likely posting, not an active vacancy.
  const slug = path.split("/").at(-1) ?? "";
  if (
    /(?:^|\/)(?:job|jobs|job-details|jobdetail|position|positions|vacancies|opening|openings)\/(?:[^/]+\/)*[^/]+$/.test(
      path,
    ) &&
    (/^\d+$|[-_](?:[a-z]{1,6})?\d+$/i.test(slug) ||
      (/^[a-z0-9]+(?:-[a-z0-9]+)+$/.test(slug) &&
        /\b(?:apply (?:for|to) this (?:job|position|role)|job (?:id|description)|requisition (?:id|number))\b/i.test(
          excerpt,
        ))) &&
    !/^(?:search|browse|all-|view-all|job-search|job-list|jobs-in|jobs-for|careers|career-|resources?|how-to-|hiring-process)/.test(
      slug,
    ) &&
    !/(?:^|[-_])(?:jobs-(?:in|for|at)|job-board|career-guide|inclusion-resources|disability-resources)(?:[-_]|$)/.test(
      slug,
    )
  ) {
    return `${host}${path}`;
  }
  return undefined;
}

const GENERIC_TITLE =
  /^(?:how to\b|(?:search|browse|explore|view|find)\s+(?:all\s+)?(?:jobs|careers|openings)\b|(?:jobs|careers)\s+(?:in|at|for)\b|(?:career|inclusion|accessibility|disability|job seeker)\s+(?:resources|guide|program|centre|center)\b|(?:careers|jobs|job search|current openings|diversity and inclusion)(?:\s*[|:–—-]|$))|\b(?:jobs|vacancies|openings)\s+(?:in|near|for)\b/i;
const CLOSED_POSTING =
  /\b(?:this (?:job|role|position|posting|vacancy) (?:is (?:no longer available|closed)|has (?:expired|been filled))|this job is no longer accepting applications)\b/i;
const QUERY_FILLER = new Set([
  "job",
  "jobs",
  "hiring",
  "opening",
  "openings",
  "find",
  "a",
  "an",
  "for",
  "in",
  "with",
  "the",
  "india",
  "remote",
  "hybrid",
]);

function terms(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}+#]+/gu) ?? [];
}

function explicitAccommodation(snippet: string): string | undefined {
  // Keep complete, literal statements. General inclusion language and search keywords
  // are insufficient evidence, and the source page itself has not been checked.
  return (
    snippet.match(
      /(?:^|[.!?]\s+)((?:reasonable accommodations? (?:is|are) available|we (?:provide|offer|support|allow) (?:reasonable accommodations?|sign[- ]language interpreters|live captions|captioned meetings|alternative interview formats|step[- ]free workplace access|accessible washrooms|flexible hours|extended time for assessments|written instructions|voice dictation|switch input|eye[- ]gaze input|assistive technology|help with frequent manual tasks))(?: (?:upon request|during the (?:application|interview|hiring) process|for (?:applicants|candidates) with disabilities))*\.)/i,
    )?.[1] ??
    snippet.match(
      /(?:^|[.!?]\s+)((?:if you (?:need|require) (?:a )?(?:reasonable |disability[- ]related )?accommodations?[, ]+[^!?…]{8,180}?|(?:applicants|candidates) (?:can|may) request (?:reasonable )?accommodations?[^!?…]{0,150}?)[.!?])(?=\s|$)/i,
    )?.[1]
  );
}

function postingDetails(title: string, excerpt: string, host: string) {
  // Extract only explicit source labels or clearly delimited titles from known boards.
  const linkedIn =
    host === "linkedin.com" || host.endsWith(".linkedin.com")
      ? title.match(/^(.+?) hiring (.+?) in (.+?) \| LinkedIn$/i)
      : null;
  const lever = /^jobs\.(?:eu\.)?lever\.co$/.test(host) ? title.match(/^(.+?) - (.+)$/) : null;
  const company =
    excerpt
      .match(
        /(?:^|[.!?]\s+)(?:Company|Employer|Legal Entity):\s*([^.!?…|]{2,100})(?=[.!?…|]|$)/i,
      )?.[1]
      ?.trim() ||
    linkedIn?.[1] ||
    lever?.[1];
  const location =
    excerpt.match(/(?:^|[.!?]\s+)Location:\s*([^.!?…|]{2,100})(?=[.!?…|]|$)/i)?.[1]?.trim() ||
    linkedIn?.[3];
  const workMode = excerpt.match(
    /\b(?:work mode|workplace type):\s*(remote|hybrid|on[- ]site)\b/i,
  )?.[1];
  const postedDate = excerpt.match(
    /\b(?:date posted:|posted(?: on)?[: ]+)\s*(\d{4}-\d{2}-\d{2})\b/i,
  )?.[1];
  return {
    title: linkedIn?.[2] || lever?.[2] || title,
    ...(company ? { company } : {}),
    ...(location ? { location } : {}),
    ...(workMode ? { workMode } : {}),
    ...(postedDate &&
    !Number.isNaN(Date.parse(postedDate)) &&
    new Date(postedDate).toISOString().startsWith(postedDate)
      ? { postedDate }
      : {}),
  };
}

/** Filters to likely individual postings and ranks them before applying the cap. */
export function normalizeResults(
  raw: TinyFishJobResult[],
  query = "",
  cities: string[] = [],
  supportPreferences: string[] = [],
): LiveJobResult[] {
  const seen = new Set<string>();
  const out: { result: LiveJobResult; score: number }[] = [];
  const alternative = parseCityOrRemoteQuery(query);
  const queryText = ` ${terms(query).join(" ")} `;
  const locations = [
    ...new Set([
      ...cities,
      ...CITIES.filter((city) => queryText.includes(` ${terms(city).join(" ")} `)),
    ]),
  ];
  const locationTerms = new Set(locations.flatMap(terms));
  const queryTerms = [
    ...new Set(
      terms(alternative.roleQuery).filter(
        (term) => !QUERY_FILLER.has(term) && !locationTerms.has(term),
      ),
    ),
  ];
  for (const r of raw) {
    let parsed: URL;
    try {
      parsed = new URL(r.url);
    } catch {
      continue;
    }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") continue;
    parsed.username = "";
    parsed.password = "";
    const url = parsed.toString();
    const title = clean(r.title || "", 160);
    const snippet = clean(r.snippet || "", 300);
    const excerpt = clean(r.snippet || "", 2000);
    const dedupeKey = postingKey(parsed, excerpt);
    if (!dedupeKey || seen.has(dedupeKey) || !title || GENERIC_TITLE.test(title)) continue;
    if (CLOSED_POSTING.test(`${r.title} ${r.snippet}`)) continue;
    const titleTerms = new Set(terms(title));
    const snippetTerms = new Set(terms(excerpt));
    const relevance = queryTerms.reduce(
      (score, term) => score + (titleTerms.has(term) ? 3 : snippetTerms.has(term) ? 1 : 0),
      0,
    );
    if (queryTerms.length && !relevance) continue;
    const text = ` ${terms(`${title} ${excerpt}`).join(" ")} `;
    const locationMatch =
      locations.some((city) => text.includes(` ${terms(city).join(" ")} `)) ||
      (alternative.city && /\b(?:work mode|workplace type):\s*remote\b/i.test(excerpt));
    const accommodationExcerpt = explicitAccommodation(excerpt);
    const supportText = ` ${terms(accommodationExcerpt ?? "").join(" ")} `;
    const preferredSupport = supportPreferences.some((label) =>
      supportText.includes(` ${terms(label).join(" ")} `),
    );
    seen.add(dedupeKey);
    out.push({
      score:
        relevance +
        (locationMatch ? 4 : 0) +
        (accommodationExcerpt ? 2 : 0) +
        (preferredSupport ? 4 : 0),
      result: {
        id: hashId(dedupeKey),
        ...postingDetails(title, excerpt, parsed.hostname),
        url,
        snippet,
        ...(accommodationExcerpt ? { accommodationExcerpt } : {}),
        source: clean(r.source || "", 80) || parsed.hostname,
        host: parsed.hostname.replace(/^www\./, ""),
      },
    });
  }
  return out
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_LIVE_RESULTS)
    .map(({ result }) => result);
}

function withinRateLimit(now: number): boolean {
  callTimes = callTimes.filter((t) => now - t < RATE_WINDOW_MS);
  if (callTimes.length >= RATE_MAX_CALLS) return false;
  callTimes.push(now);
  return true;
}

export async function searchLiveJobsHandler(
  rawQuery: string,
  rawCities: string[] = [],
  rawAccess: string[] = [],
  shareAccess = false,
): Promise<LiveJobsResponse> {
  const query = sanitizeQuery(rawQuery);
  const cities = [
    ...new Set(
      rawCities.map((city) => sanitizeQuery(city).replace(/ \(India\)$/i, "")).filter(Boolean),
    ),
  ].sort();
  const supportPreferences = [...new Set(rawAccess)].sort().flatMap((key) => {
    if (Object.hasOwn(ACCESS_FEATURES, key)) return [ACCESS_FEATURES[key as AccessFeature]];
    if (Object.hasOwn(WORK_SUPPORT_LABELS, key))
      return [WORK_SUPPORT_LABELS[key as WorkSupportKey]];
    return [];
  });
  const now = Date.now();
  const cacheKey = JSON.stringify([
    query.toLowerCase(),
    cities.map((city) => city.toLowerCase()),
    supportPreferences,
    shareAccess,
  ]);

  const hit = cache.get(cacheKey);
  if (hit && now - hit.at < CACHE_TTL_MS) return hit.response;

  const base = { query, results: [] as LiveJobResult[] };

  if (!withinRateLimit(now)) return { ...base, status: "error" };

  const searchQuery = buildSearchQuery(query, cities);
  const sharedPreferences = shareAccess ? supportPreferences : [];
  const outcome = await searchJobsWithTinyFish(searchQuery, sharedPreferences);
  if (outcome.status !== "ok") return { ...base, status: outcome.status };

  let results = normalizeResults(outcome.results, query, cities, supportPreferences);
  let hitCount = outcome.results.length;
  let retryUnavailable = false;
  if (!results.length) {
    const remaining = SEARCH_BUDGET_MS - (Date.now() - now);
    if (remaining > 1000 && withinRateLimit(Date.now())) {
      const retry = await searchJobsWithTinyFish(searchQuery, sharedPreferences, {
        domains: POSTING_DOMAINS,
        timeoutMs: remaining,
      });
      if (retry.status === "ok") {
        hitCount += retry.results.length;
        results = normalizeResults(retry.results, query, cities, supportPreferences);
      } else {
        retryUnavailable = true;
      }
    } else {
      retryUnavailable = true;
    }
  }
  const response: LiveJobsResponse = {
    ...base,
    status: "ok",
    results,
    ...(!results.length
      ? {
          emptyReason: retryUnavailable
            ? "retry_unavailable"
            : hitCount
              ? "no_matching_postings"
              : "no_hits",
        }
      : {}),
  };
  if (!results.length) return response;
  if (cache.size >= CACHE_MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(cacheKey, { at: now, response });
  return response;
}
