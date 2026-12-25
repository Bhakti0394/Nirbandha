/**
 * Live web search is opt-in. The outgoing request carries only the search
 * words the candidate typed (or said). Access needs, profile details, saved
 * jobs and every other field stay inside the app.
 */
export type WebSearchRequest = {
  query: string;
  limit: number;
};

/** The one place that builds the web search payload. Access needs never enter it. */
export function buildWebSearchRequest(searchWords: string, limit = 5): WebSearchRequest {
  const query = searchWords.replace(/\s+/g, " ").trim().slice(0, 120);
  return { query, limit };
}

export type WebJobResult = {
  id: string;
  title: string;
  company: string;
  city: string;
  url: string;
};

/** Label used on every web result so the user knows it has no access facts. */
export const WEB_RESULT_TAG = "From the web: no access information";
