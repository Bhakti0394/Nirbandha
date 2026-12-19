import { buildWebSearchRequest, type WebJobResult } from "./web-search";

/**
 * Server side of the opt-in live web search.
 *
 * It receives the search words and nothing else. The request body sent to the
 * external service is built by buildWebSearchRequest, so no access needs can
 * be added by accident.
 */
export async function searchWebJobsHandler(
  searchWords: string,
): Promise<{ ok: true; jobs: WebJobResult[] } | { ok: false; error: string }> {
  const request = buildWebSearchRequest(searchWords);
  if (!request.query) return { ok: false, error: "Type a role, skill or city to search the web." };

  const key = process.env["TINYFISH_API_KEY"];
  if (!key) {
    return { ok: false, error: "Web search is not set up on this server. Job search still works." };
  }

  try {
    const response = await fetch("https://api.tinyfish.ai/v1/search", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify(request),
    });
    if (!response.ok) {
      return { ok: false, error: "Web search did not answer. Try again in a moment." };
    }
    const data = (await response.json()) as {
      results?: { title?: string; company?: string; city?: string; url?: string }[];
    };
    const jobs: WebJobResult[] = (data.results ?? [])
      .slice(0, request.limit)
      .map((item, index) => ({
        id: `web-${index}-${item.url ?? ""}`,
        title: String(item.title ?? "Job listing"),
        company: String(item.company ?? "Company not listed"),
        city: String(item.city ?? "Location not listed"),
        url: String(item.url ?? ""),
      }));
    return { ok: true, jobs };
  } catch {
    return { ok: false, error: "Could not reach web search. Check your connection and try again." };
  }
}
