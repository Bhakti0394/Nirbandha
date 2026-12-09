import { TinyFish } from "@tiny-fish/sdk";

/**
 * TinyFish Web Automation & Search Client
 * Uses the user's TINYFISH_API_KEY from environment to perform real-time web intelligence.
 */

let cachedClient: TinyFish | null = null;

export function getTinyFishClient(): TinyFish | null {
  // SERVER ONLY: read the key from the server's process environment. Never add a
  // VITE_ prefix or an import.meta.env fallback — that would risk shipping the key
  // to the browser. Only import this module from *.server.ts files.
  const apiKey =
    (typeof process !== "undefined" && process.env?.["TINYFISH_API_KEY"]?.trim()) || null;

  if (!apiKey) return null;
  if (!cachedClient) {
    cachedClient = new TinyFish({ apiKey });
  }
  return cachedClient;
}

export type TinyFishJobResult = {
  title: string;
  url: string;
  snippet: string;
  source: string;
};

/**
 * Searches the live web for jobs in Mumbai matching accessibility and tech keywords.
 */
export async function searchMumbaiJobsWithTinyFish(
  query = "accessible jobs hiring Mumbai",
): Promise<TinyFishJobResult[]> {
  try {
    const client = getTinyFishClient();
    if (!client) {
      console.warn("TinyFish API key not configured");
      return [];
    }

    const response = await client.search.query({
      query: `${query} BKC Andheri Powai`,
    });

    return (response.results || []).map((r) => ({
      title: r.title,
      url: r.url,
      snippet: r.snippet || "",
      source: r.site_name || "Web Search",
    }));
  } catch (err) {
    console.error("Failed to query TinyFish:", err);
    return [];
  }
}

export type TinyFishSearchOutcome =
  | { status: "ok"; results: TinyFishJobResult[] }
  | { status: "not_configured"; results: [] }
  | { status: "error"; results: [] };

const SEARCH_TIMEOUT_MS = 15_000;

/**
 * Status-aware job search used by the /jobs page. Unlike
 * searchMumbaiJobsWithTinyFish it tells the caller *why* there are no results
 * (key missing vs. request failed), so the UI never has to guess.
 *
 * The results are plain web-search hits. Nothing here confirms that a role is
 * open or that a workplace is accessible.
 */
export async function searchJobsWithTinyFish(
  query: string,
  supportPreferences: string[] = [],
  options: { domains?: string; timeoutMs?: number } = {},
): Promise<TinyFishSearchOutcome> {
  const client = getTinyFishClient();
  if (!client) return { status: "not_configured", results: [] };

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const response = await Promise.race([
      client.search.query({
        query,
        ...(options.domains ? { include_domains: options.domains } : {}),
        location: "IN",
        language: "en",
        purpose: [
          "Find individual job postings matching the role, skills and location. Prefer postings that explicitly describe workplace or hiring accommodations. Exclude career guides, job lists and inclusion resources.",
          supportPreferences.length
            ? `Prioritize postings that explicitly mention these supports: ${supportPreferences.join("; ")}.`
            : "",
        ]
          .filter(Boolean)
          .join(" "),
      }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("TinyFish search timed out")),
          options.timeoutMs ?? SEARCH_TIMEOUT_MS,
        );
      }),
    ]);
    return {
      status: "ok",
      results: (response.results || []).map((r) => ({
        title: r.title,
        url: r.url,
        snippet: r.snippet || "",
        source: r.site_name,
      })),
    };
  } catch (err) {
    // Log the message only — never the request, which carries the API key.
    console.error("TinyFish search failed:", err instanceof Error ? err.message : "unknown error");
    return { status: "error", results: [] };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
