import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { SlidersHorizontal, WifiOff, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { JobCard } from "@/components/job-card";
import { CoachMarks } from "@/components/coach-marks";
import { ThreeStepStrip } from "@/components/three-step-strip";
import { markProgress } from "@/lib/first-run";
import { JobSearchBar } from "@/components/job-search-bar";
import { NeedsEditorDialog } from "@/components/needs-picker";
import { ACCESS_FEATURES, INCLUSION_FEATURES } from "@/lib/jobs-data";
import {
  EMPTY_FILTERS,
  countOptionMatches,
  dedupeJobs,
  filterJobs,
  sortJobs,
  type Filters,
  type SortKey,
} from "@/lib/search";
import { normalisePrefs } from "@/lib/prefs";
import { useAppState } from "@/lib/app-state";
import { useIsMobile } from "@/hooks/use-mobile";
import type { QueryChip } from "@/lib/voice-query";
import { WEB_RESULT_TAG, type WebJobResult } from "@/lib/web-search";

export const Route = createFileRoute("/jobs/")({
  validateSearch: (search: Record<string, unknown>): { q?: string | undefined } => ({
    q: typeof search["q"] === "string" ? (search["q"] as string) : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Job Search — Nirbandha" },
      {
        name: "description",
        content:
          "Search jobs in India and see how well each job supports your access needs before you apply.",
      },
      { property: "og:title", content: "Job Search — Nirbandha" },
      {
        property: "og:description",
        content: "Find jobs that work for you. Know how each job supports you before you apply.",
      },
    ],
  }),
  component: JobsPage,
});

const WORK_MODES = ["Remote", "Hybrid", "On-site"] as const;
const EMPLOYMENT_TYPES = ["Full-time", "Part-time", "Internship", "Contract"] as const;
const EXPERIENCE_BANDS = ["Fresher", "0-2 years", "2-5 years", "5+ years"] as const;
const PAGE_SIZE = 10;

const MORE_GROUPS: {
  key: "cities" | "experience" | "inclusion";
  legend: string;
  options: { value: string; label: string }[];
}[] = [
  { key: "cities", legend: "City", options: [] },
  {
    key: "experience",
    legend: "Experience",
    options: EXPERIENCE_BANDS.map((v) => ({ value: v, label: v })),
  },
  {
    key: "inclusion",
    legend: "Inclusive workplace information",
    options: Object.entries(INCLUSION_FEATURES).map(([value, label]) => ({ value, label })),
  },
];

function JobsPage() {
  const { q } = Route.useSearch();
  const searchQ = q ?? "";
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const {
    allJobs,
    eyeTrackingConfig,
    profile,
    publicJobsLoaded,
    publicJobsError,
    reloadPublicJobs,
  } = useAppState();

  const [filters, setFilters] = useState<Filters>({ ...EMPTY_FILTERS, q: searchQ });
  const [draft, setDraft] = useState<Filters>({ ...EMPTY_FILTERS, q: searchQ });
  const [moreOpen, setMoreOpen] = useState(false);
  const [sort, setSort] = useState<SortKey>("best_fit");
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [hideSamples, setHideSamples] = useState(false);
  const [needsOpen, setNeedsOpen] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [online, setOnline] = useState(true);
  const [webOptIn, setWebOptIn] = useState(false);
  const [webQuery, setWebQuery] = useState("");
  const [webNonce, setWebNonce] = useState(0);
  const [webState, setWebState] = useState<{
    status: "idle" | "loading" | "done" | "error";
    jobs: WebJobResult[];
    error: string;
  }>({ status: "idle", jobs: [], error: "" });
  const [pending, setPending] = useState<{
    filters: Filters;
    chips: QueryChip[];
    heard: string;
  } | null>(null);

  const needs = normalisePrefs(profile.accessibilityPreferences);
  const query = filters.q || searchQ;

  // Real progress for the dashboard "Start here" card.
  useEffect(() => {
    if (needs.length > 0) markProgress({ sawJobs: true });
  }, [needs.length]);

  useEffect(() => {
    const update = () => setOnline(typeof navigator === "undefined" ? true : navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  useEffect(() => {
    setFilters((prev) => (prev.q === searchQ ? prev : { ...prev, q: searchQ }));
  }, [searchQ]);

  // One list: employer postings plus sample listings. Static bundle rows stay
  // out of the list; the sample listings come from the demo seed.
  const baseJobs = useMemo(
    () => dedupeJobs(allJobs.filter((job) => job.source === "employer")),
    [allJobs],
  );
  const cityOptions = useMemo(
    () =>
      Array.from(new Set(baseJobs.map((job) => job.city)))
        .sort((a, b) => a.localeCompare(b))
        .map((city) => ({ value: city, label: city })),
    [baseJobs],
  );

  const visibleJobs = useMemo(
    () => (hideSamples ? baseJobs.filter((job) => !job.sample) : baseJobs),
    [baseJobs, hideSamples],
  );

  const results = useMemo(() => {
    const filtered = filterJobs({ ...filters, q: query }, visibleJobs);
    return sortJobs(filtered, needs, sort);
  }, [filters, query, visibleJobs, needs, sort]);

  // Live web search is opt-in and sends search words only.
  useEffect(() => {
    if (!webOptIn || !webQuery.trim()) {
      setWebState({ status: "idle", jobs: [], error: "" });
      return;
    }
    let cancelled = false;
    setWebState({ status: "loading", jobs: [], error: "" });
    import("@/lib/web-search.functions")
      .then(({ searchWebJobs }) => searchWebJobs({ data: { q: webQuery } }))
      .then((res) => {
        if (cancelled) return;
        if (res.ok) setWebState({ status: "done", jobs: res.jobs, error: "" });
        else setWebState({ status: "error", jobs: [], error: res.error });
      })
      .catch(() => {
        if (!cancelled) {
          setWebState({
            status: "error",
            jobs: [],
            error: "Could not reach web search. Check your connection and try again.",
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [webOptIn, webQuery, webNonce]);

  const toggle = (key: keyof Filters, value: string) =>
    setFilters((prev) => {
      const list = prev[key] as string[];
      return {
        ...prev,
        [key]: list.includes(value) ? list.filter((v) => v !== value) : [...list, value],
      };
    });

  const toggleDraft = (key: keyof Filters, value: string) =>
    setDraft((prev) => {
      const list = prev[key] as string[];
      return {
        ...prev,
        [key]: list.includes(value) ? list.filter((v) => v !== value) : [...list, value],
      };
    });

  const setQuery = (value: string) => {
    setFilters((prev) => ({ ...prev, q: value }));
    navigate({ to: "/jobs", search: { q: value }, replace: true });
  };

  const applyParsed = (next: Filters) => {
    setFilters(next);
    navigate({ to: "/jobs", search: { q: next.q }, replace: true });
  };

  const activeChips: QueryChip[] = [
    ...(query ? [{ group: "q" as keyof Filters, value: query, label: `“${query}”` }] : []),
    ...(filters.workModes as string[]).map((v) => ({
      group: "workModes" as keyof Filters,
      value: v,
      label: v,
    })),
    ...(filters.employment as string[]).map((v) => ({
      group: "employment" as keyof Filters,
      value: v,
      label: v,
    })),
    ...(filters.cities as string[]).map((v) => ({
      group: "cities" as keyof Filters,
      value: v,
      label: v,
    })),
    ...(filters.experience as string[]).map((v) => ({
      group: "experience" as keyof Filters,
      value: v,
      label: v,
    })),
    ...(filters.inclusion as string[]).map((v) => ({
      group: "inclusion" as keyof Filters,
      value: v,
      label: INCLUSION_FEATURES[v as keyof typeof INCLUSION_FEATURES] ?? v,
    })),
  ];
  const moreActiveCount =
    filters.cities.length + filters.experience.length + filters.inclusion.length;
  const anyFilterActive = activeChips.length > 0 || hideSamples;

  const clearAll = () => {
    setFilters({ ...EMPTY_FILTERS });
    setDraft({ ...EMPTY_FILTERS });
    setHideSamples(false);
    navigate({ to: "/jobs", search: { q: "" }, replace: true });
    setLimit(PAGE_SIZE);
    setAnnouncement("All filters cleared.");
  };

  const removeChip = (chip: QueryChip) => {
    if (chip.group === "q") {
      setQuery("");
      setWebQuery("");
      setAnnouncement("Removed search words.");
      return;
    }
    toggle(chip.group, chip.value);
    setAnnouncement(`Removed ${chip.label}.`);
  };

  const openMore = () => {
    setDraft({ ...filters });
    setMoreOpen(true);
  };

  const applyMore = () => {
    setFilters((prev) => ({
      ...prev,
      cities: draft.cities,
      experience: draft.experience,
      inclusion: draft.inclusion,
    }));
    setMoreOpen(false);
    setAnnouncement("More filters applied.");
  };

  const clearMoreDraft = () => {
    setDraft((prev) => ({ ...prev, cities: [], experience: [], inclusion: [] }));
  };

  const jobCountLabel = needs.length
    ? `${results.length} ${results.length === 1 ? "job fits" : "jobs fit"} your needs`
    : "Not matched to your needs yet";
  const plainCount = `${results.length} ${results.length === 1 ? "job" : "jobs"}`;
  const shown = results.slice(0, limit);

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
      <h1 className="font-serif text-3xl font-normal tracking-tight text-foreground sm:text-4xl">
        Find a job that works for you
      </h1>
      <p className="mt-2 max-w-2xl text-base text-muted-foreground">
        Search jobs, then see how well each one supports your access needs.
      </p>

      {!online ? (
        <p
          role="status"
          className="mt-4 flex items-center gap-[8px] rounded-xl border border-warning/50 bg-warning/10 px-4 py-3 text-base text-foreground"
        >
          <WifiOff aria-hidden="true" className="size-4" />
          You are offline. The list below may be out of date.
        </p>
      ) : null}

      {!needs.length ? <ThreeStepStrip className="mt-4" /> : null}

      <div className="mt-5">
        <JobSearchBar
          value={query}
          onChange={setQuery}
          onSubmit={(value) => {
            setQuery(value);
            setWebQuery(value);
            setLimit(PAGE_SIZE);
          }}
          onVoiceParse={(result) => setPending(result)}
        />
      </div>

      <section aria-labelledby="needs-line-heading" className="mt-4">
        <h2 id="needs-line-heading" className="sr-only">
          Matching your needs
        </h2>
        <div className="flex flex-wrap items-center gap-[8px] rounded-xl border border-border bg-secondary/40 px-3 py-2">
          <span className="text-base font-semibold text-foreground">Matching your needs:</span>
          {needs.length ? (
            <ul className="flex flex-wrap gap-[8px]">
              {needs.map((key) => (
                <li
                  key={key}
                  className="rounded-full border border-border bg-background px-3 py-1 text-base text-foreground"
                >
                  {ACCESS_FEATURES[key]}
                </li>
              ))}
            </ul>
          ) : (
            <span className="text-base text-muted-foreground">
              Tell us what helps you work. It takes 30 seconds.
            </span>
          )}
          <Button
            type="button"
            variant="outline"
            className="ml-auto min-h-[48px] gap-1.5"
            onClick={() => setNeedsOpen(true)}
          >
            {needs.length ? "Edit" : "Tell us what helps you work (30 seconds)"}
          </Button>
        </div>
        {!needs.length ? (
          <p className="mt-2 text-base text-muted-foreground">
            Saved on this device. Sign up to keep it.
          </p>
        ) : null}
        <NeedsEditorDialog open={needsOpen} onOpenChange={setNeedsOpen} />
      </section>

      <fieldset className="mt-4">
        <legend className="mb-2 text-base font-semibold text-foreground">Work mode</legend>
        <div className="flex flex-wrap gap-[8px]">
          {WORK_MODES.map((mode) => {
            const checked = filters.workModes.includes(mode);
            return (
              <label
                key={mode}
                className={`inline-flex min-h-[48px] cursor-pointer items-center gap-[8px] rounded-full border px-4 text-base transition-colors focus-within:ring-2 focus-within:ring-ring ${
                  checked
                    ? "border-foreground bg-brand font-semibold text-brand-foreground"
                    : "border-border bg-background text-foreground hover:bg-secondary"
                }`}
              >
                <input
                  type="checkbox"
                  className="size-4 accent-foreground"
                  checked={checked}
                  onChange={() => toggle("workModes", mode)}
                />
                {mode}
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="mt-3 flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor="jobs-type" className="mb-1 block text-base font-medium text-foreground">
            Job type
          </label>
          <select
            id="jobs-type"
            className="min-h-[48px] rounded-md border border-input bg-background px-3 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            value={filters.employment[0] ?? ""}
            onChange={(event) => {
              const value = event.target.value;
              setFilters((prev) => ({ ...prev, employment: value ? [value] : [] }));
              setAnnouncement(value ? `Showing ${value} jobs.` : "Showing all job types.");
            }}
          >
            <option value="">Any job type</option>
            {EMPLOYMENT_TYPES.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </select>
        </div>
        <Button
          type="button"
          variant="outline"
          className="min-h-[48px] gap-[8px] px-4 text-base"
          aria-haspopup="dialog"
          onClick={openMore}
        >
          <SlidersHorizontal aria-hidden="true" className="size-4" />
          More filters{moreActiveCount > 0 ? ` (${moreActiveCount})` : ""}
        </Button>
      </div>

      {activeChips.length || hideSamples ? (
        <div className="mt-4">
          <h2 className="text-base font-semibold text-foreground">Active filters</h2>
          <ul className="mt-2 flex flex-wrap items-center gap-[8px]">
            {activeChips.map((chip) => (
              <li key={`${chip.group}-${chip.value}`}>
                <button
                  type="button"
                  onClick={() => removeChip(chip)}
                  className="inline-flex min-h-[48px] items-center gap-[8px] rounded-full border border-border bg-secondary px-4 text-base text-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  aria-label={`Remove filter ${chip.label}`}
                >
                  {chip.label}
                  <X aria-hidden="true" className="size-4" />
                </button>
              </li>
            ))}
            {hideSamples ? (
              <li>
                <button
                  type="button"
                  onClick={() => setHideSamples(false)}
                  className="inline-flex min-h-[48px] items-center gap-[8px] rounded-full border border-border bg-secondary px-4 text-base text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  aria-label="Show sample listings"
                >
                  Sample listings hidden
                  <X aria-hidden="true" className="size-4" />
                </button>
              </li>
            ) : null}
            <li>
              <Button
                type="button"
                variant="ghost"
                className="min-h-[48px] px-4 text-base underline"
                onClick={clearAll}
              >
                Clear all
              </Button>
            </li>
          </ul>
        </div>
      ) : null}

      <p aria-live="polite" role="status" className="sr-only">
        {announcement}
      </p>

      {pending ? (
        <section
          aria-labelledby="voice-understood"
          className="surface-card mt-4 border-brand/40 p-4"
        >
          <h2 id="voice-understood" className="font-semibold">
            I understood:
          </h2>
          <p className="mt-1 text-base text-muted-foreground">You said: “{pending.heard}”</p>
          <ul className="mt-3 flex flex-wrap gap-[8px]">
            {pending.chips.length ? (
              pending.chips.map((c) => (
                <li
                  key={`${c.group}-${c.value}`}
                  className="rounded-full border border-border bg-secondary px-3 py-1 text-base"
                >
                  {c.label}
                </li>
              ))
            ) : (
              <li className="text-base text-muted-foreground">No filters — all jobs.</li>
            )}
          </ul>
          <div className="mt-4 flex flex-wrap gap-[8px]">
            <Button
              className="min-h-[48px]"
              onClick={() => {
                applyParsed(pending.filters);
                setWebQuery(pending.filters.q);
                setAnnouncement("Filters applied from your voice search.");
                setPending(null);
              }}
            >
              Apply filters
            </Button>
            <Button
              variant="outline"
              className="min-h-[48px]"
              onClick={() => {
                applyParsed(pending.filters);
                setPending(null);
                setAnnouncement("Filters applied. You can adjust them below.");
              }}
            >
              Edit filters
            </Button>
            <Button
              variant="ghost"
              className="min-h-[48px]"
              onClick={() => {
                setPending(null);
                setAnnouncement("Voice search cancelled. Your filters are unchanged.");
              }}
            >
              Cancel
            </Button>
          </div>
        </section>
      ) : null}

      <section aria-labelledby="results-heading" className="mt-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="results-heading" className="text-xl font-semibold text-foreground">
              {jobCountLabel}
            </h2>
            {!needs.length ? (
              <p aria-live="polite" role="status" className="text-base text-muted-foreground">
                Showing {plainCount}. Add your needs to see how each job fits you.
              </p>
            ) : null}
          </div>
          <div className="flex items-center gap-[8px]">
            <label htmlFor="jobs-sort" className="text-base font-medium text-foreground">
              Sort by
            </label>
            <select
              id="jobs-sort"
              className="min-h-[48px] rounded-md border border-input bg-background px-3 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              value={sort}
              onChange={(event) => {
                const next = event.target.value as SortKey;
                setSort(next);
                setAnnouncement(
                  next === "best_fit"
                    ? "Sorted by best fit: fewest needs not met first, then most needs confirmed, then newest."
                    : "Sorted by newest.",
                );
              }}
            >
              <option value="best_fit">Best fit</option>
              <option value="newest">Newest</option>
            </select>
          </div>
        </div>
        <p className="mt-2 text-base text-muted-foreground">
          Best fit shows the fewest needs not met first, then the most needs confirmed, then the
          newest job. Unknown needs never count against a job, and those jobs are never hidden.
        </p>

        {query.trim() || webOptIn ? (
          <label className="mt-3 flex min-h-[48px] cursor-pointer items-center gap-[8px] text-base text-foreground">
            <input
              type="checkbox"
              className="size-4 accent-foreground"
              checked={webOptIn}
              onChange={(event) => {
                setWebOptIn(event.target.checked);
                if (event.target.checked) setWebQuery(query);
              }}
            />
            Also search the web: sends your search words only
          </label>
        ) : null}

        {webOptIn && webState.status !== "idle" ? (
          <section
            aria-labelledby="web-results-heading"
            className="mt-3 rounded-xl border border-border bg-card p-4"
          >
            <h3 id="web-results-heading" className="text-base font-semibold text-foreground">
              {WEB_RESULT_TAG}
            </h3>
            {webState.status === "loading" ? (
              <p role="status" className="mt-2 text-base text-muted-foreground">
                Searching the web…
              </p>
            ) : webState.status === "error" ? (
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <p role="alert" className="text-base text-foreground">
                  {webState.error}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-[48px]"
                  onClick={() => setWebNonce((n) => n + 1)}
                >
                  Retry web search
                </Button>
              </div>
            ) : webState.jobs.length ? (
              <ul className="mt-2 space-y-[8px]">
                {webState.jobs.map((item) => (
                  <li
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-[8px]"
                  >
                    <span className="text-base text-foreground">
                      {item.title} — {item.company}, {item.city}
                    </span>
                    {item.url ? (
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex min-h-[48px] items-center text-base font-medium text-brand underline"
                      >
                        Open web listing
                      </a>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-base text-muted-foreground">No web listings found.</p>
            )}
          </section>
        ) : null}

        {eyeTrackingConfig.enabled ? (
          <p
            data-gaze-job-results="true"
            className="mt-3 rounded-lg border border-brand/30 bg-brand/5 px-3 py-2 text-base text-foreground"
          >
            <strong>Gaze selection is ready.</strong> Look steadily at a job card or a button and
            keep your gaze still for a moment, then blink once to open it. Looking at empty space
            selects nothing.
          </p>
        ) : null}

        {publicJobsError ? (
          <div role="alert" className="surface-card mt-4 p-6">
            <p className="text-base font-semibold text-foreground">We could not load jobs.</p>
            <p className="mt-1 text-base text-muted-foreground">
              Check your connection, then try again.
            </p>
            <Button type="button" className="mt-3 min-h-[48px]" onClick={reloadPublicJobs}>
              Retry
            </Button>
          </div>
        ) : !publicJobsLoaded ? (
          <div aria-busy="true" aria-live="polite" className="mt-4 space-y-4">
            <p className="sr-only">Loading jobs…</p>
            {[0, 1, 2].map((item) => (
              <div
                key={item}
                className="animate-pulse rounded-2xl border border-border bg-card p-5"
                aria-hidden="true"
              >
                <div className="h-6 w-2/3 rounded bg-secondary" />
                <div className="mt-3 h-4 w-1/2 rounded bg-secondary" />
                <div className="mt-4 h-3 w-1/3 rounded bg-secondary" />
                <div className="mt-4 h-10 w-32 rounded-full bg-secondary" />
              </div>
            ))}
          </div>
        ) : results.length === 0 ? (
          <div className="surface-card mt-4 p-6">
            <p className="text-base font-semibold text-foreground">
              No jobs match these filters yet.
            </p>
            <p className="mt-1 text-base text-muted-foreground">Try one of these next steps:</p>
            <div className="mt-3 flex flex-wrap gap-[8px]">
              {activeChips.map((chip) => (
                <Button
                  key={`empty-${chip.group}-${chip.value}`}
                  type="button"
                  variant="outline"
                  className="min-h-[48px]"
                  onClick={() => removeChip(chip)}
                >
                  Remove {chip.label}
                </Button>
              ))}
              {hideSamples ? (
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-[48px]"
                  onClick={() => setHideSamples(false)}
                >
                  Show sample listings
                </Button>
              ) : null}
              <Button
                type="button"
                className="min-h-[48px]"
                onClick={clearAll}
                disabled={!anyFilterActive}
              >
                Show all jobs
              </Button>
            </div>
          </div>
        ) : (
          <>
            <ul className="mt-4 grid gap-4">
              {shown.map((job) => (
                <li key={job.id}>
                  <JobCard job={job} />
                </li>
              ))}
            </ul>
            {shown.length < results.length ? (
              <div className="mt-5 flex justify-center">
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-[48px] px-6 text-base"
                  onClick={() => setLimit((n) => n + PAGE_SIZE)}
                >
                  Load more ({results.length - shown.length} left)
                </Button>
              </div>
            ) : null}
          </>
        )}
      </section>

      <CoachMarks />

      <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
        <SheetContent
          side={isMobile ? "bottom" : "right"}
          className="flex max-h-[85vh] w-full flex-col overflow-y-auto sm:max-w-md"
        >
          <SheetHeader>
            <SheetTitle>More filters</SheetTitle>
            <SheetDescription>
              Choose any number of options in each group. The number shows how many jobs match.
            </SheetDescription>
          </SheetHeader>

          <div className="mt-2 space-y-4">
            <fieldset>
              <legend className="sr-only">Sample listings</legend>
              <div className="flex min-h-[48px] items-center gap-3">
                <Checkbox
                  id="more-hide-samples"
                  className="size-5"
                  checked={hideSamples}
                  onCheckedChange={(checked) => {
                    setHideSamples(checked === true);
                    setAnnouncement(
                      checked === true ? "Sample listings hidden." : "Sample listings shown.",
                    );
                  }}
                />
                <label
                  htmlFor="more-hide-samples"
                  className="cursor-pointer text-base text-foreground"
                >
                  Hide sample listings
                </label>
              </div>
            </fieldset>
            {MORE_GROUPS.map((group) => {
              const options = group.key === "cities" ? cityOptions : group.options;
              return (
                <fieldset key={group.key}>
                  <legend className="mb-2 text-base font-semibold text-foreground">
                    {group.legend}
                  </legend>
                  <ul className="space-y-[8px]">
                    {options.map((opt) => {
                      const id = `more-${group.key}-${opt.value}`;
                      const checked = (draft[group.key] as string[]).includes(opt.value);
                      const count = countOptionMatches(
                        { ...filters, q: query },
                        visibleJobs,
                        group.key,
                        opt.value,
                      );
                      return (
                        <li key={id} className="flex min-h-[48px] items-center gap-3">
                          <Checkbox
                            id={id}
                            className="size-5"
                            checked={checked}
                            onCheckedChange={() => toggleDraft(group.key, opt.value)}
                          />
                          <label
                            htmlFor={id}
                            className="flex flex-1 cursor-pointer items-center justify-between gap-[8px] text-base text-foreground"
                          >
                            <span>{opt.label}</span>
                            <span aria-hidden="true" className="text-base text-muted-foreground">
                              {count}
                            </span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                </fieldset>
              );
            })}
          </div>

          <div className="mt-5 flex flex-wrap gap-[8px] border-t border-border pt-4">
            <Button type="button" className="min-h-[48px] flex-1" onClick={applyMore}>
              Apply filters
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-[48px] flex-1"
              onClick={clearMoreDraft}
            >
              Clear
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
