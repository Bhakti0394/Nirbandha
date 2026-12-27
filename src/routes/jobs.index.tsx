import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  Accessibility,
  Check,
  ChevronDown,
  Info,
  SlidersHorizontal,
  WifiOff,
  X,
} from "lucide-react";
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
import { SemanticJobRecommendations } from "@/components/semantic-job-recommendations";
import { JobFeaturedCard } from "@/components/job-featured-card";
import { JobSearchBar } from "@/components/job-search-bar";
import { ArchPanel } from "@/components/arch-panel";
import { CoachMarks } from "@/components/coach-marks";
import { EmptyIllustration } from "@/components/empty-illustration";
import { NeedsEditorDialog } from "@/components/needs-picker";
import { isOpenEmployerJob } from "@/lib/job-availability";
import { INCLUSION_FEATURES } from "@/lib/jobs-data";
import {
  EMPTY_FILTERS,
  countOptionMatches,
  dedupeJobs,
  filterJobs,
  sortJobs,
  type Filters,
  type SortKey,
} from "@/lib/search";
import { heroCountLine } from "@/lib/jobs-hero";
import { normalisePrefs } from "@/lib/prefs";
import { useAppState } from "@/lib/app-state";
import { NEED_ICONS, shortNeedLabel } from "@/lib/need-icons";
import { markProgress } from "@/lib/first-run";
import type { QueryChip } from "@/lib/voice-query";
import { WEB_RESULT_TAG, type WebJobResult } from "@/lib/web-search";
import { cn } from "@/lib/utils";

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

const FAIRNESS_WORDING =
  "The skills match score never uses disability. Access needs are used only to show how well each job supports them, and are not shared with employers unless you consent when applying.";

const UNKNOWN_LINE = "Unknown needs never count against a job, and those jobs are never hidden.";

const SELECT_CLASS =
  "min-h-[56px] rounded-full border border-border bg-card px-5 text-[15px] font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function JobsPage() {
  const { q } = Route.useSearch();
  const searchQ = q ?? "";
  const navigate = useNavigate();
  const {
    allJobs,
    eyeTrackingConfig,
    profile,
    publicJobsLoaded,
    publicJobsError,
    reloadPublicJobs,
  } = useAppState();

  const [filters, setFilters] = useState<Filters>({ ...EMPTY_FILTERS, q: searchQ });
  const [sheetOpen, setSheetOpen] = useState(false);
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
    () => dedupeJobs(allJobs.filter(isOpenEmployerJob)),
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
  const activeFilterCount =
    filters.workModes.length +
    filters.cities.length +
    filters.employment.length +
    filters.experience.length +
    filters.inclusion.length +
    (hideSamples ? 1 : 0);
  const anyFilterActive = activeChips.length > 0 || hideSamples;

  const clearAll = () => {
    setFilters({ ...EMPTY_FILTERS });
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

  const shown = results.slice(1, limit);
  const featured = results[0] ?? null;
  const countLine = heroCountLine(filters, results);
  const heroLabel = needs.length
    ? `${results.length} ${results.length === 1 ? "job fits" : "jobs fit"} your needs${countLine ? `. ${countLine}` : ""}`
    : `${results.length} ${results.length === 1 ? "job" : "jobs"} found${countLine ? `. ${countLine}` : ""}`;

  return (
    <div className="jobs-page-bg min-h-screen pb-16">
      {/* Dark inset hero: the arch holds the real result count. */}
      <section
        data-jobs-hero="true"
        data-jobs-dark="true"
        aria-labelledby="jobs-hero-heading"
        className="relative mx-3 mt-2 overflow-hidden rounded-[28px] bg-[var(--jobs-featured-bg)] px-5 pb-8 pt-7 text-[color:var(--jobs-featured-fg)] sm:mx-6 sm:rounded-[48px] sm:px-10 sm:pb-7 sm:pt-7 lg:px-[48px] lg:pb-8 lg:pt-8"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 900 900"
          fill="none"
          className="pointer-events-none absolute -right-[260px] -top-[300px] size-[900px] max-w-none"
        >
          <circle
            cx="450"
            cy="450"
            r="440"
            stroke="var(--jobs-featured-accent)"
            strokeOpacity=".1"
            strokeWidth="1.5"
          />
          <circle
            cx="450"
            cy="450"
            r="350"
            stroke="var(--jobs-featured-accent)"
            strokeOpacity=".14"
            strokeWidth="1.5"
          />
          <circle
            cx="450"
            cy="450"
            r="260"
            stroke="var(--jobs-featured-accent)"
            strokeOpacity=".2"
            strokeWidth="1.5"
          />
        </svg>
        <div
          aria-hidden="true"
          data-jobs-gradient="true"
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              "radial-gradient(700px 480px at 82% 30%, var(--jobs-featured-glow), transparent 70%)",
          }}
        />

        <div className="relative flex flex-wrap items-center justify-between gap-8">
          <div className="min-w-0 flex-1 basis-[560px]">
            <p className="inline-flex items-center gap-2.5 rounded-full border border-[color:var(--jobs-featured-line)] bg-[var(--jobs-featured-soft-bg)] px-4 py-2 text-[12px] font-semibold uppercase tracking-[0.16em] text-[color:var(--jobs-featured-soft)] sm:text-[13px]">
              <span
                aria-hidden="true"
                className="size-2.5 shrink-0 rounded-full bg-[var(--jobs-arch-dot)]"
              />
              Job search
            </p>

            <h1
              id="jobs-hero-heading"
              className="mt-4 font-serif text-[40px] font-semibold leading-[0.98] tracking-[-0.03em] sm:mt-3 sm:text-[48px] lg:text-[60px]"
            >
              Find work that
              <br />
              <em className="font-medium text-[color:var(--jobs-featured-accent)]">
                works for you.
              </em>
            </h1>

            <p className="mt-3 max-w-[600px] text-[17px] leading-[1.5] text-[color:var(--jobs-featured-muted)] sm:mt-3.5 sm:text-[20px]">
              Every job shows how well it supports your needs before you apply.
            </p>

            {!online ? (
              <p
                role="status"
                className="mt-4 flex items-center gap-[8px] rounded-2xl border border-[color:var(--jobs-verdict-wait-border)] px-4 py-3 text-base"
              >
                <WifiOff aria-hidden="true" className="size-4" strokeWidth={1.8} />
                You are offline. Job availability needs an internet connection.
              </p>
            ) : null}

            <div className="mt-6 max-w-[760px] sm:mt-8">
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
            <div className="mt-5 sm:mt-7">
              <p className="text-[12px] font-bold uppercase tracking-[0.14em] text-[color:var(--jobs-featured-soft)] sm:text-[13px]">
                Matching your needs
              </p>
              {needs.length ? (
                <ul
                  aria-label="Matching your needs"
                  className="mt-2.5 flex flex-wrap items-center gap-2.5"
                >
                  {needs.map((key) => {
                    const Icon = NEED_ICONS[key];
                    return (
                      <li
                        key={key}
                        className="inline-flex min-h-[40px] items-center gap-2 rounded-full border border-[color:var(--jobs-featured-line)] bg-[var(--jobs-tile-icon-bg)] px-4 py-1.5 text-sm font-semibold"
                      >
                        <Icon
                          aria-hidden="true"
                          className="size-[18px] text-[color:var(--jobs-featured-accent)]"
                          strokeWidth={1.8}
                        />
                        {shortNeedLabel(key)}
                      </li>
                    );
                  })}
                  <li>
                    <button
                      type="button"
                      data-needs-edit="true"
                      onClick={() => setNeedsOpen(true)}
                      className="inline-flex min-h-[48px] items-center rounded-full px-3 text-sm font-bold text-[color:var(--jobs-featured-accent)] underline underline-offset-4 focus-visible:outline-none"
                    >
                      Edit
                    </button>
                  </li>
                </ul>
              ) : (
                <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-2">
                  <button
                    type="button"
                    data-needs-edit="true"
                    onClick={() => setNeedsOpen(true)}
                    className="inline-flex min-h-[48px] items-center gap-2 rounded-full border border-[color:var(--jobs-featured-accent)] px-4 text-base font-semibold focus-visible:outline-none"
                  >
                    <Accessibility aria-hidden="true" className="size-4" strokeWidth={1.8} />
                    Set your access needs
                  </button>
                  <p className="text-sm text-[color:var(--jobs-featured-muted)]">
                    Tell us what helps you work, 30 seconds.
                  </p>
                </div>
              )}
            </div>
            <NeedsEditorDialog open={needsOpen} onOpenChange={setNeedsOpen} />
          </div>

          <ArchPanel
            label={heroLabel}
            className="mx-auto h-[185px] w-[138px] sm:h-[230px] sm:w-[164px] lg:h-[265px] lg:w-[190px]"
          >
            <span
              data-hero-count="true"
              className="font-serif text-[76px] font-semibold leading-[0.9] tracking-[-0.04em] sm:text-[78px] lg:text-[84px]"
            >
              {results.length}
            </span>
            <span className="mt-2 text-[16px] font-bold sm:text-[19px]">
              {needs.length ? "jobs fit your needs" : "jobs found"}
            </span>
            {countLine ? (
              <span
                data-hero-subline="true"
                className="mt-1.5 text-[13px] font-semibold text-[color:var(--jobs-arch-muted)] sm:text-[15px]"
              >
                {countLine}
              </span>
            ) : null}
          </ArchPanel>
        </div>
      </section>

      <div className="mx-auto w-full max-w-[1344px] px-4 pt-6 sm:px-8 sm:pt-8 lg:px-12">
        <p aria-live="polite" role="status" className="sr-only">
          {announcement}
        </p>

        {/* Filter bar: the one place to filter, on every width. */}
        <section aria-label="Filters" data-filter-bar="true">
          <div className="flex flex-wrap items-center gap-3 rounded-[28px] border border-border bg-[var(--jobs-filter-bg)] p-3 sm:rounded-full sm:p-3.5">
            <div
              role="group"
              aria-label="Work mode"
              className="inline-flex flex-wrap gap-1 rounded-full border border-border bg-card p-1"
            >
              {WORK_MODES.map((mode) => {
                const checked = filters.workModes.includes(mode);
                return (
                  <button
                    key={mode}
                    type="button"
                    data-filter-mode={mode}
                    aria-pressed={checked}
                    onClick={() => toggle("workModes", mode)}
                    className={cn(
                      "inline-flex min-h-[56px] items-center gap-2 rounded-full px-4 text-[15px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 sm:px-5",
                      checked
                        ? "bg-brand text-brand-foreground"
                        : "text-foreground hover:bg-secondary",
                    )}
                  >
                    {checked ? (
                      <Check aria-hidden="true" className="size-[18px]" strokeWidth={2.6} />
                    ) : null}
                    {mode}
                  </button>
                );
              })}
            </div>

            <label htmlFor="jobs-city" className="sr-only">
              City
            </label>
            <select
              id="jobs-city"
              value={filters.cities[0] ?? ""}
              onChange={(event) => {
                const value = event.target.value;
                setFilters((prev) => ({ ...prev, cities: value ? [value] : [] }));
                setAnnouncement(value ? `Showing jobs in ${value}.` : "Showing all cities.");
              }}
              className={cn(SELECT_CLASS, "min-w-[140px]")}
            >
              <option value="">Any city</option>
              {cityOptions.map((city) => (
                <option key={city.value} value={city.value}>
                  {city.label}
                </option>
              ))}
            </select>

            <label htmlFor="jobs-type" className="sr-only">
              Job type
            </label>
            <select
              id="jobs-type"
              value={filters.employment[0] ?? ""}
              onChange={(event) => {
                const value = event.target.value;
                setFilters((prev) => ({ ...prev, employment: value ? [value] : [] }));
                setAnnouncement(value ? `Showing ${value} jobs.` : "Showing all job types.");
              }}
              className={cn(SELECT_CLASS, "min-w-[140px]")}
            >
              <option value="">Any job type</option>
              {EMPLOYMENT_TYPES.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>

            <button
              type="button"
              aria-haspopup="dialog"
              data-more-filters="true"
              onClick={() => setSheetOpen(true)}
              className="inline-flex min-h-[56px] items-center gap-2 rounded-full border border-foreground bg-card px-5 text-[15px] font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2"
            >
              <SlidersHorizontal aria-hidden="true" className="size-[18px]" strokeWidth={2} />
              More filters
              {activeFilterCount > 0 ? (
                <span className="sr-only"> ({activeFilterCount} active)</span>
              ) : null}
            </button>

            <div className="flex flex-wrap items-center gap-2.5 sm:ml-auto">
              <label htmlFor="jobs-sort" className="text-[15px] font-semibold text-foreground">
                Sort
              </label>
              <select
                id="jobs-sort"
                aria-label="Sort jobs"
                title={SORT_HELP}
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
                className={cn(SELECT_CLASS, "min-w-[132px]")}
              >
                <option value="best_fit">Best fit</option>
                <option value="newest">Newest</option>
              </select>
              <button
                type="button"
                data-sort-info="true"
                aria-label="How Best fit sorts jobs"
                aria-expanded={sortHelpOpen}
                aria-controls="jobs-sort-help"
                onClick={() => setSortHelpOpen((open) => !open)}
                className="inline-flex size-14 shrink-0 items-center justify-center rounded-full border border-border bg-card font-serif text-[22px] font-semibold text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2"
              >
                <Info aria-hidden="true" className="size-5" strokeWidth={1.8} />
              </button>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            {activeChips.map((chip) => (
              <button
                key={`${chip.group}-${chip.value}`}
                type="button"
                onClick={() => removeChip(chip)}
                className="inline-flex min-h-[48px] items-center gap-1.5 rounded-full bg-brand-soft px-4 py-1.5 text-sm font-semibold text-brand-ink transition-colors hover:bg-brand/20 focus-visible:outline-none focus-visible:ring-2"
                aria-label={`Remove filter ${chip.label}`}
              >
                {chip.label}
                <X aria-hidden="true" className="size-[18px]" strokeWidth={2} />
              </button>
            ))}
            {hideSamples ? (
              <button
                type="button"
                onClick={() => setHideSamples(false)}
                className="inline-flex min-h-[48px] items-center gap-1.5 rounded-full bg-brand-soft px-4 py-1.5 text-sm font-semibold text-brand-ink transition-colors hover:bg-brand/20 focus-visible:outline-none focus-visible:ring-2"
                aria-label="Show sample listings"
              >
                Sample listings hidden
                <X aria-hidden="true" className="size-[18px]" strokeWidth={2} />
              </button>
            ) : null}
            {anyFilterActive ? (
              <button
                type="button"
                onClick={clearAll}
                className="inline-flex min-h-[48px] items-center rounded-full px-3 text-sm font-bold text-brand-ink underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2"
              >
                Clear all
              </button>
            ) : null}
            <p className="text-sm text-muted-foreground sm:ml-auto">{UNKNOWN_LINE}</p>
          </div>

          <p id="jobs-sort-rule" className="sr-only">
            {SORT_HELP}
          </p>
          {sortHelpOpen ? (
            <p
              id="jobs-sort-help"
              role="note"
              className="mt-3 rounded-2xl border border-border bg-card px-4 py-3 text-base text-foreground"
            >
              {SORT_HELP}
            </p>
          ) : null}
        </section>

        <section aria-labelledby="results-heading" className="mt-7">
          <h2 id="results-heading" className="font-serif text-2xl font-semibold text-foreground" role="status" aria-live="polite">
            {results.length} {results.length === 1 ? "open job" : "open jobs"}
          </h2>

          {query.trim() || webOptIn ? (
            <label
              htmlFor="web-search-opt-in"
              className="flex min-h-[48px] cursor-pointer items-center gap-[8px] text-sm text-foreground"
            >
              <input
                id="web-search-opt-in"
                type="checkbox"
                className="size-5 accent-current"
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
              className="mt-3 rounded-[24px] border border-border bg-card p-4"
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

          {pending ? (
            <section
              aria-labelledby="voice-understood"
              className="mt-3 rounded-[24px] border border-border bg-card p-4"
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
                    setAnnouncement("Filters applied. You can adjust them above.");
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

          {eyeTrackingConfig.enabled ? (
            <p
              data-gaze-job-results="true"
              className="mt-3 rounded-2xl border border-brand/30 bg-brand-soft px-4 py-3 text-base text-foreground"
            >
              <strong>Gaze selection is ready.</strong> Look steadily at a job card or a button and
              keep your gaze still for a moment, then blink once to open it. Looking at empty space
              selects nothing.
            </p>
          ) : null}

          {publicJobsError ? (
            <div
              role="alert"
              className="mt-4 flex flex-col items-center rounded-[32px] border border-border bg-card p-6 text-center"
            >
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
            <div aria-busy="true" aria-live="polite" className="mt-4">
              <p className="sr-only">Loading jobs…</p>
              <div
                className="h-[280px] rounded-[32px] border border-border bg-card p-6 sm:h-[320px]"
                aria-hidden="true"
              >
                <div className="flex items-start gap-4">
                  <div className="skeleton-block size-16 shrink-0 rounded-2xl" />
                  <div className="min-w-0 flex-1">
                    <div className="skeleton-block h-7 w-2/3" />
                    <div className="skeleton-block mt-3 h-4 w-1/2" />
                  </div>
                  <div className="skeleton-block size-[80px] shrink-0 rounded-full" />
                </div>
                <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
                  {[0, 1, 2, 3, 4].map((n) => (
                    <div key={n} className="skeleton-block h-[104px] rounded-[22px]" />
                  ))}
                </div>
              </div>
              <div className="mt-4 grid gap-4 min-[900px]:grid-cols-2">
                {[0, 1].map((n) => (
                  <div
                    key={n}
                    className="h-[260px] rounded-[32px] border border-border bg-card p-6"
                    aria-hidden="true"
                  >
                    <div className="flex items-start gap-4">
                      <div className="skeleton-block size-[60px] shrink-0 rounded-[18px]" />
                      <div className="min-w-0 flex-1">
                        <div className="skeleton-block h-6 w-3/4" />
                        <div className="skeleton-block mt-3 h-4 w-1/2" />
                      </div>
                      <div className="skeleton-block size-[80px] shrink-0 rounded-full" />
                    </div>
                    <div className="skeleton-block mt-5 h-8 w-full rounded-full" />
                    <div className="skeleton-block mt-4 h-4 w-1/2" />
                  </div>
                ))}
              </div>
            </div>
          ) : results.length === 0 ? (
            <div className="mt-4 flex flex-col items-center rounded-[32px] border border-border bg-card px-6 py-10 text-center">
              <EmptyIllustration />
              <p className="mt-3 font-serif text-2xl text-foreground">
                No jobs match these filters
              </p>
              <p className="mt-1.5 max-w-[520px] text-base text-muted-foreground">
                Try removing one filter at a time. Unknown needs never hide a job, so this is the
                full list for these choices.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2.5">
                {activeChips.slice(0, 2).map((chip) => (
                  <Button
                    key={`empty-${chip.group}-${chip.value}`}
                    type="button"
                    variant="outline"
                    className="min-h-[48px] rounded-full border-foreground"
                    onClick={() => removeChip(chip)}
                  >
                    Remove {chip.label}
                  </Button>
                ))}
                <Button
                  type="button"
                  className="min-h-[48px] rounded-full"
                  onClick={clearAll}
                  disabled={!anyFilterActive}
                >
                  Clear all
                </Button>
              </div>
            </div>
          ) : (
            <>
              {featured ? (
                <JobFeaturedCard
                  job={featured}
                  bestMatch={sort === "best_fit" && needs.length > 0}
                />
              ) : null}

              <details className="mt-4 rounded-2xl border border-border bg-card p-4"><summary className="min-h-11 cursor-pointer text-base font-semibold text-foreground">AI-powered inclusive job matching</summary><div className="mt-3"><SemanticJobRecommendations jobs={results} profile={profile} /></div></details>
              {shown.length ? (
                <ul
                  className="mt-4 grid gap-4 min-[900px]:grid-cols-2"
                  aria-describedby="jobs-sort-rule"
                  data-results-list="true"
                >
                  {shown.map((job, index) => (
                    <li key={job.id} className="min-w-0">
                      <JobCard
                        job={job}
                        style={{ animationDelay: `${Math.min(index, 6) * 25}ms` }}
                      />
                    </li>
                  ))}
                </ul>
              ) : null}

              {shown.length + 1 < results.length ? (
                <div className="mt-8 flex justify-center">
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-[56px] rounded-full border border-foreground bg-card px-10 text-[15px] font-semibold"
                    onClick={() => setLimit((n) => n + PAGE_SIZE)}
                  >
                    Load more jobs
                    <span className="sr-only"> ({results.length - shown.length - 1} left)</span>
                  </Button>
                </div>
              ) : null}
            </>
          )}

          <p className="mt-8 text-sm text-muted-foreground">{FAIRNESS_WORDING}</p>
        </section>
      </div>

      <CoachMarks />

      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent
          side="bottom"
          className="flex max-h-[88vh] w-full flex-col overflow-y-auto rounded-t-[26px] border-border bg-background sm:max-w-full"
        >
          <SheetHeader className="text-left">
            <SheetTitle className="font-serif text-2xl font-normal">More filters</SheetTitle>
            <SheetDescription className="text-base text-muted-foreground">
              Each choice applies at once. Close this panel to see the results.
            </SheetDescription>
          </SheetHeader>

          <div className="mt-2 space-y-5">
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

            <fieldset>
              <legend className="mb-2 text-sm font-semibold text-foreground">Experience</legend>
              <ul className="space-y-[4px]">
                {EXPERIENCE_BANDS.map((band) => {
                  const id = `more-experience-${band}`;
                  const checked = filters.experience.includes(band);
                  return (
                    <li key={band} className="flex min-h-[48px] items-center gap-3">
                      <Checkbox
                        id={id}
                        className="size-5"
                        checked={checked}
                        onCheckedChange={() => toggle("experience", band)}
                      />
                      <label
                        htmlFor={id}
                        className="flex flex-1 cursor-pointer text-base text-foreground"
                      >
                        {band}
                      </label>
                    </li>
                  );
                })}
              </ul>
            </fieldset>

            <fieldset>
              <legend className="mb-2 text-sm font-semibold text-foreground">
                Inclusive workplace information
              </legend>
              <ul className="space-y-[4px]">
                {Object.entries(INCLUSION_FEATURES).map(([value, label]) => {
                  const id = `more-inclusion-${value}`;
                  const checked = filters.inclusion.includes(value);
                  const count = countOptionMatches(filters, visibleJobs, "inclusion", value);
                  return (
                    <li key={value} className="flex min-h-[48px] items-center gap-3">
                      <Checkbox
                        id={id}
                        className="size-5"
                        checked={checked}
                        onCheckedChange={() => toggle("inclusion", value)}
                      />
                      <label
                        htmlFor={id}
                        className="flex flex-1 cursor-pointer items-center justify-between gap-2 text-base text-foreground"
                      >
                        <span>{label}</span>
                        <span aria-hidden="true" className="text-sm text-muted-foreground">
                          {count}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </fieldset>

            <p className="text-sm text-muted-foreground">{UNKNOWN_LINE}</p>
          </div>

          <div className="mt-5 flex flex-wrap gap-[8px] border-t border-border pt-4">
            <Button
              type="button"
              className="min-h-[48px] flex-1 rounded-full"
              onClick={() => setSheetOpen(false)}
            >
              Show {results.length} {results.length === 1 ? "job" : "jobs"}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-[48px] flex-1 rounded-full"
              onClick={clearAll}
            >
              Clear all
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
