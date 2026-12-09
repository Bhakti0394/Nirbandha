import { useRef, useState } from "react";
import { ExternalLink, Globe, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ACCESS_FEATURES, type AccessFeature } from "@/lib/jobs-data";
import type { LiveJobsResponse } from "@/lib/live-jobs.server";
import { WorkSupportSummary } from "@/components/work-support-summary";
import {
  WORK_SUPPORT_LABELS,
  workSupportExcerptRank,
  type WorkSupportKey,
} from "@/lib/work-support";

type State =
  | { phase: "idle" }
  | { phase: "loading" }
  | { phase: "done"; response: LiveJobsResponse; searchKey: string }
  | { phase: "failed" };

/**
 * "Found online" web results for the /jobs page.
 *
 * These come from a web search run on the server. AccessPath has not checked
 * that any of these roles is open, or that any workplace is accessible, so the
 * UI says so and never uses the word "Verified" here.
 */
export function LiveJobResults({
  query,
  cities,
  access,
  workSupport,
}: {
  query: string;
  cities: string[];
  access: string[];
  workSupport: WorkSupportKey[];
}) {
  const [state, setState] = useState<State>({ phase: "idle" });
  const [includeAccess, setIncludeAccess] = useState(false);
  const requestId = useRef(0);
  const trimmed = query.trim();
  const shareAccess = includeAccess && (access.length > 0 || workSupport.length > 0);
  const searchKey = JSON.stringify([
    trimmed,
    [...cities].sort(),
    [...access].sort(),
    shareAccess ? [...workSupport].sort() : [],
    shareAccess,
  ]);

  async function run() {
    const id = ++requestId.current;
    setState({ phase: "loading" });
    try {
      const { searchLiveJobs } = await import("@/lib/jobs.functions");
      const response = await searchLiveJobs({
        data: {
          query: trimmed,
          cities,
          access: shareAccess ? [...access, ...workSupport] : access,
          shareAccess,
        },
      });
      if (id === requestId.current) setState({ phase: "done", response, searchKey });
    } catch {
      if (id === requestId.current) setState({ phase: "failed" });
    }
  }

  const loading = state.phase === "loading";
  const response = state.phase === "done" ? state.response : null;
  const staleQuery = state.phase === "done" && state.searchKey !== searchKey;
  const ranked = response
    ? [...response.results].sort(
        (a, b) =>
          workSupportExcerptRank(b.accommodationExcerpt, workSupport) -
          workSupportExcerptRank(a.accommodationExcerpt, workSupport),
      )
    : [];

  return (
    <section aria-labelledby="live-results-heading" className="mt-10 border-t border-border pt-8">
      <h2 id="live-results-heading" className="text-lg font-semibold" tabIndex={-1}>
        Found online
      </h2>
      <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
        Search for the work you want and look for postings that describe the support you need. Your
        search terms and selected cities are sent to the provider. Check availability and
        accommodations at the original posting.
      </p>

      {access.length || workSupport.length ? (
        <div className="mt-3 max-w-2xl">
          <label className="flex items-start gap-2 text-sm font-medium">
            <input
              type="checkbox"
              className="mt-0.5 size-4 shrink-0 accent-brand"
              checked={includeAccess}
              aria-describedby="live-access-help"
              onChange={(event) => setIncludeAccess(event.target.checked)}
            />
            Share my selected support preferences with web search
          </label>
          <p id="live-access-help" className="mt-1 text-xs text-muted-foreground">
            Ableo uses these preferences to rank results. Turn this on to also send them to the web
            provider as search hints.
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {[
              ...access.map((key) => ACCESS_FEATURES[key as AccessFeature]),
              ...workSupport.map((key) => WORK_SUPPORT_LABELS[key]),
            ].join(", ")}
          </p>
        </div>
      ) : (
        <p className="mt-2 text-sm text-muted-foreground">
          Select Accessibility support filters above to search for needs such as captioned meetings,
          step-free access, or extra time for assessments.
        </p>
      )}

      <div className="mt-4">
        <Button type="button" variant="outline" onClick={run} disabled={loading}>
          {loading ? (
            <Loader2 aria-hidden="true" className="size-4 animate-spin" />
          ) : (
            <Globe aria-hidden="true" className="size-4" />
          )}
          {loading
            ? "Searching the web…"
            : trimmed
              ? `Search the web for “${trimmed}”`
              : "Search the web for jobs"}
        </Button>
      </div>

      <div aria-live="polite" className="mt-4">
        {state.phase === "failed" ? (
          <p className="surface-card p-4 text-sm text-muted-foreground">
            Web search didn’t work just now. The jobs above are still displayed. You can try again
            in a moment.
          </p>
        ) : null}

        {response?.status === "not_configured" ? (
          <p className="surface-card p-4 text-sm text-muted-foreground">
            Web search isn’t turned on for this site yet. You can browse the listings above.
          </p>
        ) : null}

        {response?.status === "error" ? (
          <p className="surface-card p-4 text-sm text-muted-foreground">
            Web search didn’t work just now. You can try again in a moment.
          </p>
        ) : null}

        {response?.status === "ok" && staleQuery ? (
          <p className="text-sm text-muted-foreground">
            Your web search options changed. Search again to see updated results.
          </p>
        ) : null}

        {response?.status === "ok" && !staleQuery && response.results.length === 0 ? (
          <div className="surface-card p-4">
            <h3 className="font-semibold">No individual postings found in this search</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              {response.emptyReason === "no_hits"
                ? "The provider returned no results, including on job-board and employer hiring sites."
                : response.emptyReason === "retry_unavailable"
                  ? "The first search found no matching postings and the targeted retry could not finish."
                  : "The provider returned links, but none could be identified as individual postings matching this search."}{" "}
              Try a role or skill and a city, such as “software engineer Pune”.
            </p>
          </div>
        ) : null}

        {response?.status === "ok" && !staleQuery && response.results.length > 0 ? (
          <>
            <p className="text-sm font-medium">
              {response.results.length} likely{" "}
              {response.results.length === 1 ? "posting" : "postings"} found online
              {response.query ? ` for “${response.query}”` : ""}
            </p>
            <ul className="mt-3 grid gap-4">
              {ranked.map((r) => (
                <li key={r.id}>
                  <article className="surface-card p-5">
                    <span className="inline-flex items-center gap-1 rounded-full border border-border bg-secondary px-2.5 py-1 text-xs font-semibold">
                      <Globe aria-hidden="true" className="size-3" />
                      Found online
                    </span>
                    <h3 className="mt-2 text-base font-semibold leading-snug">
                      <a
                        href={r.url}
                        target="_blank"
                        rel="noopener noreferrer nofollow"
                        className="inline-flex items-start gap-1.5 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span>{r.title}</span>
                        <ExternalLink aria-hidden="true" className="mt-1 size-3.5 shrink-0" />
                        <span className="sr-only">(opens source in a new tab)</span>
                      </a>
                    </h3>
                    {r.snippet ? (
                      <p className="mt-2 text-sm text-muted-foreground">
                        Search excerpt: {r.snippet}
                      </p>
                    ) : null}
                    <p className="mt-3 text-xs text-muted-foreground">
                      Source: {r.source}
                      {r.host && r.host.toLowerCase() !== r.source.toLowerCase() ? (
                        <> ({r.host})</>
                      ) : null}
                    </p>
                    <dl className="mt-2 space-y-1 text-sm text-muted-foreground">
                      {(
                        [
                          ["Company", r.company],
                          ["Location", r.location],
                          ["Work mode", r.workMode],
                          ["Posted", r.postedDate],
                        ] as const
                      ).map(([label, value]) =>
                        value ? (
                          <div key={label}>
                            <dt className="inline font-medium">{label}: </dt>
                            <dd className="inline">{value}</dd>
                          </div>
                        ) : null,
                      )}
                      <div>
                        <dt className="inline font-medium">Availability: </dt>
                        <dd className="inline">Unconfirmed</dd>
                      </div>
                    </dl>
                    <WorkSupportSummary
                      title={r.title}
                      preferences={workSupport}
                      sourceExcerpt={r.accommodationExcerpt}
                    />
                  </article>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </div>

      <section aria-labelledby="disability-job-sources" className="surface-card mt-4 p-4">
        <h3 id="disability-job-sources" className="font-semibold">
          Disability employment services in India
        </h3>
        <ul className="mt-2 space-y-3 text-sm">
          <li>
            <a
              href="https://portal.swarajability.org/find-jobs/ALL/ALL/ALL"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-brand underline"
            >
              Browse jobs on SwarajAbility <span className="sr-only">(opens in a new tab)</span>
            </a>
            <p className="text-muted-foreground">
              Youth4Jobs’ job board for people with disabilities.
            </p>
          </li>
          <li>
            <a
              href="https://www.enableindia.org/livelihood/wage-employment/"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-brand underline"
            >
              Explore job placement support from EnAble India{" "}
              <span className="sr-only">(opens in a new tab)</span>
            </a>
            <p className="text-muted-foreground">
              Employment and skills support for job seekers with disabilities.
            </p>
          </li>
        </ul>
      </section>
    </section>
  );
}
