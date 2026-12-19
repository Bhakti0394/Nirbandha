import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Accessibility, Check, Info, SlidersHorizontal, WifiOff, X } from "lucide-react";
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
import { JobSearchBar } from "@/components/job-search-bar";
import { CoachMarks } from "@/components/coach-marks";
import { EmptyIllustration } from "@/components/empty-illustration";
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
import { NEED_ICONS, shortNeedLabel } from "@/lib/need-icons";
import { markProgress } from "@/lib/first-run";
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

const SORT_HELP =
  "Best fit puts the jobs with the fewest needs not met first. Then it shows the jobs with the most needs confirmed. Then it shows the newest job. Unknown needs never count against a job, and those jobs are never hidden.";

const MORE_GROUPS: {
  key: "cities" | "employment" | "experience" | "inclusion";
  legend: string;
  options: { value: string; label: string }[];
}[] = [
  { key: "cities", legend: "City", options: [] },
  {
    key: "employment",
    legend: "Job type",
    options: [
      { value: "", label: "Any job type" },
      ...EMPLOYMENT_TYPES.map((v) => ({ value: v, label: v })),
    ],
  },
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
  const [sortHelpOpen, setSortHelpOpen] = useState(false);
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
      employment: draft.employment,
      experience: draft.experience,
      inclusion: draft.inclusion,
    }));
    setMoreOpen(false);
    setAnnouncement("More filters applied.");
  };

  const clearMoreDraft = () => {
    setDraft((prev) => ({
      ...prev,
      cities: [],
      employment: [],
      experience: [],
      inclusion: [],
    }));
  };

  const jobCountLabel = needs.length
    ? `${results.length} ${results.length === 1 ? "job fits" : "jobs fit"} your needs`
    : "Not matched to your needs yet";
  const plainCount = `${results.length} ${results.length === 1 ? "job" : "jobs"}`;
  const shown = results.slice(0, limit);

  return (
    <div className="nb-page-bg min-h-screen">
      {/* Hero band: full width dark brand colour, decorative rings behind content. */}
      <section data-jobs-hero="true" className="nb-hero-band relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
        >
          <span className="absolute -right-28 top-1/2 size-[430px] -translate-y-1/2 rounded-full border border-band-muted/20" />
          <span className="absolute -right-12 top-1/2 size-[310px] -translate-y-1/2 rounded-full border border-band-muted/25" />
          <span className="absolute right-4 top-1/2 size-[200px] -translate-y-1/2 rounded-full border border-band-muted/30" />
        </div>
        <div className="relative mx-auto w-full max-w-[1240px] px-4 pb-6 pt-6 sm:px-6 sm:pb-8 sm:pt-9">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-band-accent">
            Job search
          </p>
          <h1 className="mt-2 font-serif text-[34px] font-normal leading-[1.1] tracking-tight text-band-foreground sm:text-[52px]">
            Find a job that <span className="italic text-band-accent">works for you.</span>
          </h1>
          <p className="mt-2 max-w-2xl text-base text-band-muted">
            Search jobs. See how each one supports your needs before you apply.
          </p>

          {!online ? (
            <p
              role="status"
              className="mt-3 flex items-center gap-[8px] rounded-2xl border border-warning/60 bg-band px-4 py-3 text-base text-band-foreground"
            >
              <WifiOff aria-hidden="true" className="size-4" strokeWidth={1.8} />
              You are offline. The list below may be out of date.
            </p>
          ) : null}

          <div className="mt-4 max-w-3xl">
            <JobSearchBar
              value={query}
              onChange={setQuery}
              compact
              onSubmit={(value) => {
                setQuery(value);
                setWebQuery(value);
                setLimit(PAGE_SIZE);
              }}
              onVoiceParse={(result) => setPending(result)}
            />
          </div>

          {/* One source of truth for access needs: the saved profile needs. */}
          <div className="mt-3">
            <p
              id="needs-line-heading"
              className="text-xs font-semibold uppercase tracking-[0.16em] text-band-accent"
            >
              Matching your needs
            </p>
            {needs.length ? (
              <div className="mt-1 flex flex-wrap items-center gap-x-1 gap-y-2">
                <ul
                  aria-labelledby="needs-line-heading"
                  className="flex flex-wrap items-center gap-[8px]"
                >
                  {needs.map((key) => {
                    const Icon = NEED_ICONS[key];
                    return (
                      <li
                        key={key}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-band-muted/30 bg-band-foreground/10 px-3 py-1 text-sm text-band-foreground"
                      >
                        <Icon
                          aria-hidden="true"
                          className="size-4 text-band-accent"
                          strokeWidth={1.8}
                        />
                        {shortNeedLabel(key)}
                      </li>
                    );
                  })}
                </ul>
                <button
                  type="button"
                  data-needs-edit="true"
                  onClick={() => setNeedsOpen(true)}
                  className="inline-flex min-h-[48px] items-center rounded-full px-2 text-base font-semibold text-band-accent underline underline-offset-4 hover:no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-band-foreground"
                >
                  Edit
                </button>
              </div>
            ) : (
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-2">
                <button
                  type="button"
                  data-needs-edit="true"
                  onClick={() => setNeedsOpen(true)}
                  className="inline-flex min-h-[48px] items-center gap-2 rounded-full border border-band-accent bg-band-foreground/10 px-4 text-base font-semibold text-band-foreground hover:bg-band-foreground/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-band-foreground"
                >
                  <Accessibility aria-hidden="true" className="size-4" strokeWidth={1.8} />
                  Set your access needs
                </button>
                <p className="text-sm text-band-muted">
                  Tell us what helps you work, 30 seconds.
                </p>
              </div>
            )}
          </div>
          {/* The one needs editor for this page. */}
          <NeedsEditorDialog open={needsOpen} onOpenChange={setNeedsOpen} />
        </div>
      </section>

      <div className="mx-auto max-w-5xl px-4 pb-10 pt-6 sm:px-6">
        {/* One compact filter row: work mode, job type, More filters. */}
        <div className="mt-2 flex flex-wrap items-end gap-x-2 gap-y-2 sm:mt-3">
          <fieldset className="min-w-0">
            <legend className="sr-only text-sm font-semibold text-foreground sm:not-sr-only sm:mb-1 sm:block">
              Work mode
            </legend>
            <div className="flex flex-wrap gap-[8px]">
              {WORK_MODES.map((mode) => {
                const checked = filters.workModes.includes(mode);
                return (
                  <label
                    key={mode}
                    className={`nb-chip inline-flex min-h-[48px] cursor-pointer items-center gap-[8px] rounded-full border px-4 text-base focus-within:ring-2 focus-within:ring-ring ${
                      checked
                        ? "border-brand bg-brand font-semibold text-brand-foreground"
                        : "border-border bg-card text-foreground hover:bg-secondary"
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={checked}
                      onChange={() => toggle("workModes", mode)}
                    />
                    {checked ? (
                      <Check aria-hidden="true" className="size-4" strokeWidth={2.2} />
                    ) : null}
                    {mode}
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div className="hidden sm:block">
            <label
              htmlFor="jobs-type"
              className="sr-only text-sm font-semibold text-foreground sm:not-sr-only sm:mb-1 sm:block"
            >
              Job type
            </label>
            <select
              id="jobs-type"
              aria-label="Job type"
              className="h-[48px] rounded-full border border-input bg-card px-4 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
            className="h-[48px] gap-[8px] rounded-full border-border bg-card px-4 text-base"
            aria-haspopup="dialog"
            onClick={openMore}
          >
            <SlidersHorizontal aria-hidden="true" className="size-4" strokeWidth={1.8} />
            More filters{moreActiveCount > 0 ? ` (${moreActiveCount})` : ""}
          </Button>
        </div>

        {sortHelpOpen ? (
          <p
            id="jobs-sort-help"
            role="note"
            className="mt-2 rounded-2xl border border-border bg-card px-4 py-3 text-base text-foreground"
          >
            {SORT_HELP}
          </p>
        ) : null}

        {activeChips.length || hideSamples ? (
          <div className="mt-3">
            <ul className="flex flex-wrap items-center gap-[8px]" aria-label="Active filters">
              {activeChips.map((chip) => (
                <li key={`${chip.group}-${chip.value}`}>
                  <button
                    type="button"
                    onClick={() => removeChip(chip)}
                    className="inline-flex min-h-[48px] items-center gap-[8px] rounded-full border border-border bg-card px-4 text-base text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    aria-label={`Remove filter ${chip.label}`}
                  >
                    {chip.label}
                    <X aria-hidden="true" className="size-4" strokeWidth={1.8} />
                  </button>
                </li>
              ))}
              {hideSamples ? (
                <li>
                  <button
                    type="button"
                    onClick={() => setHideSamples(false)}
                    className="inline-flex min-h-[48px] items-center gap-[8px] rounded-full border border-border bg-card px-4 text-base text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    aria-label="Show sample listings"
                  >
                    Sample listings hidden
                    <X aria-hidden="true" className="size-4" strokeWidth={1.8} />
                  </button>
                </li>
              ) : null}
              <li>
                <button
                  type="button"
                  onClick={clearAll}
                  className="inline-flex min-h-[48px] items-center rounded-full px-4 text-base font-semibold text-brand-ink underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Clear all
                </button>
              </li>
            </ul>
          </div>
        ) : null}

        <p aria-live="polite" role="status" className="sr-only">
          {announcement}
        </p>

        {pending ? (
          <section aria-labelledby="voice-understood" className="nb-card mt-3 p-4">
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

        <section aria-labelledby="results-heading" className="mt-2 sm:mt-4">
          <div className="flex flex-wrap items-center justify-between gap-[8px]">
            <div role="status" aria-live="polite">
              <h2 id="results-heading" className="font-serif text-2xl font-normal text-foreground">
                {jobCountLabel}
              </h2>
              {!needs.length ? (
                <p className="mt-0.5 text-base text-muted-foreground">
                  Showing {plainCount}. Add your needs to see how each job fits you.
                </p>
              ) : null}
            </div>
            <div className="flex items-center gap-[2px]">
              <label
                htmlFor="jobs-sort"
                className="sr-only text-sm font-semibold text-foreground sm:not-sr-only sm:mr-1 sm:block"
              >
                Sort
              </label>
              <select
                id="jobs-sort"
                aria-label="Sort jobs"
                title={SORT_HELP}
                className="h-[48px] rounded-full border border-input bg-card px-4 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
              <button
                type="button"
                aria-label="How Best fit sorts jobs"
                aria-expanded={sortHelpOpen}
                aria-controls="jobs-sort-help"
                onClick={() => setSortHelpOpen((open) => !open)}
                className="inline-flex h-[48px] w-[48px] items-center justify-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground sr-only focus:not-sr-only focus:static focus:ring-2 focus:ring-ring"
              >
                <Info aria-hidden="true" className="size-4" strokeWidth={1.8} />
              </button>
            </div>
          </div>
          <p id="jobs-sort-rule" className="sr-only">
            {SORT_HELP}
          </p>

          {query.trim() || webOptIn ? (
            <label className="mt-2 flex min-h-[48px] cursor-pointer items-center gap-[8px] text-base text-foreground">
              <input
                type="checkbox"
                className="size-4 accent-current"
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
            <section aria-labelledby="web-results-heading" className="nb-card mt-3 p-4">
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
              className="mt-3 rounded-2xl border border-brand/30 bg-brand-soft px-3 py-2 text-base text-foreground"
            >
              <strong>Gaze selection is ready.</strong> Look steadily at a job card or a button and
              keep your gaze still for a moment, then blink once to open it. Looking at empty space
              selects nothing.
            </p>
          ) : null}

          {publicJobsError ? (
            <div role="alert" className="nb-card mt-3 flex flex-col items-center p-6 text-center">
              <EmptyIllustration />
              <p className="mt-2 font-serif text-xl text-foreground">We could not load jobs.</p>
              <p className="mt-1 text-base text-muted-foreground">
                Check your connection, then try again.
              </p>
              <Button
                type="button"
                className="mt-3 min-h-[48px] rounded-full"
                onClick={reloadPublicJobs}
              >
                Retry
              </Button>
            </div>
          ) : !publicJobsLoaded ? (
            <div aria-busy="true" aria-live="polite" className="mt-3 space-y-3">
              <p className="sr-only">Loading jobs…</p>
              {[0, 1, 2].map((item) => (
                <div key={item} className="nb-card p-5" aria-hidden="true">
                  <div className="skeleton-block h-6 w-2/3" />
                  <div className="skeleton-block mt-3 h-4 w-1/2" />
                  <div className="skeleton-block mt-4 h-3 w-1/3" />
                  <div className="skeleton-block mt-4 h-10 w-32 rounded-full" />
                </div>
              ))}
            </div>
          ) : results.length === 0 ? (
            <div className="nb-card mt-3 flex flex-col items-center p-6 text-center">
              <EmptyIllustration />
              <p className="mt-2 font-serif text-xl text-foreground">
                No jobs match these filters yet.
              </p>
              <p className="mt-1 text-base text-muted-foreground">Try one of these next steps:</p>
              <div className="mt-3 flex flex-wrap justify-center gap-[8px]">
                {activeChips.slice(0, 2).map((chip) => (
                  <Button
                    key={`empty-${chip.group}-${chip.value}`}
                    type="button"
                    variant="outline"
                    className="min-h-[48px] rounded-full"
                    onClick={() => removeChip(chip)}
                  >
                    Remove {chip.label}
                  </Button>
                ))}
                {hideSamples ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-[48px] rounded-full"
                    onClick={() => setHideSamples(false)}
                  >
                    Show sample listings
                  </Button>
                ) : null}
                <Button
                  type="button"
                  className="min-h-[48px] rounded-full"
                  onClick={clearAll}
                  disabled={!anyFilterActive}
                >
                  Show all jobs
                </Button>
              </div>
            </div>
          ) : (
            <>
              <ul className="mt-1.5 grid gap-3 sm:mt-3" aria-describedby="jobs-sort-rule">
                {shown.map((job, index) => (
                  <li key={job.id}>
                    <JobCard
                      job={job}
                      bestMatch={sort === "best_fit" && needs.length > 0 && index === 0}
                      style={{ animationDelay: `${Math.min(index, 6) * 25}ms` }}
                    />
                  </li>
                ))}
              </ul>
              {shown.length < results.length ? (
                <div className="mt-5 flex justify-center">
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-[48px] rounded-full px-6 text-base"
                    onClick={() => setLimit((n) => n + PAGE_SIZE)}
                  >
                    Load more ({results.length - shown.length} left)
                  </Button>
                </div>
              ) : null}
            </>
          )}
        </section>
      </div>

      <CoachMarks />

      <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
        <SheetContent
          side={isMobile ? "bottom" : "right"}
          className="flex max-h-[85vh] w-full flex-col overflow-y-auto rounded-t-[26px] sm:max-w-md"
        >
          <SheetHeader>
            <SheetTitle className="font-serif text-2xl font-normal">More filters</SheetTitle>
            <SheetDescription className="text-base">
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
                      if (group.key === "employment") {
                        const radioId = `more-employment-${opt.value || "any"}`;
                        return (
                          <li key={radioId} className="flex min-h-[48px] items-center gap-3">
                            <input
                              id={radioId}
                              type="radio"
                              name="more-employment"
                              className="size-5 accent-current"
                              checked={(draft.employment[0] ?? "") === opt.value}
                              onChange={() =>
                                setDraft((prev) => ({
                                  ...prev,
                                  employment: opt.value ? [opt.value] : [],
                                }))
                              }
                            />
                            <label
                              htmlFor={radioId}
                              className="flex flex-1 cursor-pointer items-center justify-between gap-[8px] text-base text-foreground"
                            >
                              <span>{opt.label}</span>
                              <span aria-hidden="true" className="text-base text-muted-foreground">
                                {count}
                              </span>
                            </label>
                          </li>
                        );
                      }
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
            <Button type="button" className="min-h-[48px] flex-1 rounded-full" onClick={applyMore}>
              Apply filters
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-[48px] flex-1 rounded-full"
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
