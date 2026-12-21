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
import { JobSearchBar } from "@/components/job-search-bar";
import { CoachMarks } from "@/components/coach-marks";
import { EmptyIllustration } from "@/components/empty-illustration";
import { NeedsEditorDialog } from "@/components/needs-picker";
import { ACCESS_FEATURES, INCLUSION_FEATURES, type Job } from "@/lib/jobs-data";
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

const FAIRNESS_WORDING =
  "The skills match score never uses disability. Access needs are used only to show how well each job supports them, and are not shared with employers unless you consent when applying.";

const MORE_GROUPS: {
  key: "experience" | "inclusion";
  legend: string;
  options: { value: string; label: string }[];
}[] = [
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

type FilterPanelProps = {
  values: Filters;
  hideSamples: boolean;
  cityOptions: { value: string; label: string }[];
  jobs: Job[];
  idPrefix: string;
  onToggle: (key: "workModes" | "experience" | "inclusion", value: string) => void;
  onCityChange: (value: string) => void;
  onEmploymentChange: (value: string) => void;
  onHideSamples: (hide: boolean) => void;
};

/**
 * The filter controls, used in the desktop rail and in the mobile/tablet
 * bottom sheet. It holds no state of its own, so the rail can apply at once
 * and the sheet can work on a draft until the "Show N jobs" button is pressed.
 */
function FilterPanel({
  values,
  hideSamples,
  cityOptions,
  jobs,
  idPrefix,
  onToggle,
  onCityChange,
  onEmploymentChange,
  onHideSamples,
}: FilterPanelProps) {
  return (
    <div className="space-y-5">
      <fieldset>
        <legend className="mb-2 text-sm font-semibold uppercase tracking-[0.14em] text-muted-foreground">
          Work mode
        </legend>
        <div className="flex flex-wrap gap-[8px]">
          {WORK_MODES.map((mode) => {
            const id = `${idPrefix}-mode-${mode}`;
            const checked = values.workModes.includes(mode);
            return (
              <label
                key={mode}
                htmlFor={id}
                className={`nb-chip inline-flex min-h-[48px] cursor-pointer items-center gap-[8px] rounded-full border px-4 text-sm focus-within:ring-2 focus-within:ring-ring ${
                  checked
                    ? "border-brand bg-brand font-semibold text-brand-foreground"
                    : "border-border bg-card text-foreground hover:bg-secondary"
                }`}
              >
                <input
                  id={id}
                  type="checkbox"
                  className="sr-only"
                  checked={checked}
                  onChange={() => onToggle("workModes", mode)}
                />
                {checked ? <Check aria-hidden="true" className="size-4" strokeWidth={2.2} /> : null}
                {mode}
              </label>
            );
          })}
        </div>
      </fieldset>

      <div>
        <label
          htmlFor={`${idPrefix}-city`}
          className="mb-2 block text-sm font-semibold uppercase tracking-[0.14em] text-muted-foreground"
        >
          City
        </label>
        <select
          id={`${idPrefix}-city`}
          value={values.cities[0] ?? ""}
          onChange={(event) => onCityChange(event.target.value)}
          className="h-[48px] w-full rounded-full border border-input bg-card px-4 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <option value="">Any city</option>
          {cityOptions.map((city) => (
            <option key={city.value} value={city.value}>
              {city.label}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label
          htmlFor={`${idPrefix}-type`}
          className="mb-2 block text-sm font-semibold uppercase tracking-[0.14em] text-muted-foreground"
        >
          Job type
        </label>
        <select
          id={`${idPrefix}-type`}
          value={values.employment[0] ?? ""}
          onChange={(event) => onEmploymentChange(event.target.value)}
          className="h-[48px] w-full rounded-full border border-input bg-card px-4 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <option value="">Any job type</option>
          {EMPLOYMENT_TYPES.map((type) => (
            <option key={type} value={type}>
              {type}
            </option>
          ))}
        </select>
      </div>

      <details
        data-more-filters="true"
        className="group rounded-2xl border border-border bg-background/60 px-3"
      >
        <summary className="flex min-h-[48px] cursor-pointer list-none items-center gap-2 text-sm font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
          <SlidersHorizontal aria-hidden="true" className="size-4" strokeWidth={1.8} />
          More filters
          <ChevronDown
            aria-hidden="true"
            className="ml-auto size-4 transition-transform group-open:rotate-180"
          />
        </summary>
        <div className="space-y-4 pb-3">
          <div className="flex min-h-[48px] items-center gap-3">
            <label className="flex min-h-[48px] min-w-[48px] items-center justify-center">
              <Checkbox
                id={`${idPrefix}-hide-samples`}
                className="size-5"
                checked={hideSamples}
                onCheckedChange={(checked) => onHideSamples(checked === true)}
              />
            </label>
            <label
              htmlFor={`${idPrefix}-hide-samples`}
              className="cursor-pointer text-sm text-foreground"
            >
              Hide sample listings
            </label>
          </div>
          {MORE_GROUPS.map((group) => (
            <fieldset key={group.key}>
              <legend className="mb-2 text-sm font-semibold text-foreground">{group.legend}</legend>
              <ul className="space-y-[4px]">
                {group.options.map((opt) => {
                  const id = `${idPrefix}-${group.key}-${opt.value}`;
                  const checked = (values[group.key] as string[]).includes(opt.value);
                  const count = countOptionMatches(values, jobs, group.key, opt.value);
                  return (
                    <li key={id} className="flex min-h-[48px] items-center gap-3">
                      <Checkbox
                        id={id}
                        className="size-5"
                        checked={checked}
                        onCheckedChange={() => onToggle(group.key, opt.value)}
                      />
                      <label
                        htmlFor={id}
                        className="flex flex-1 cursor-pointer items-center justify-between gap-[8px] text-sm text-foreground"
                      >
                        <span>{opt.label}</span>
                        <span aria-hidden="true" className="text-sm text-muted-foreground">
                          {count}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </fieldset>
          ))}
        </div>
      </details>
    </div>
  );
}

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
  const [draft, setDraft] = useState<Filters>({ ...EMPTY_FILTERS, q: searchQ });
  const [hideSamplesDraft, setHideSamplesDraft] = useState(false);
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
  const activeFilterCount =
    filters.workModes.length +
    filters.cities.length +
    filters.employment.length +
    filters.experience.length +
    filters.inclusion.length +
    (hideSamples ? 1 : 0);
  const anyFilterActive = activeChips.length > 0 || hideSamples;

  // Count shown on the mobile sheet apply button, from the draft filters.
  const sheetCount = useMemo(() => {
    if (!sheetOpen) return 0;
    const pool = hideSamplesDraft ? baseJobs.filter((job) => !job.sample) : baseJobs;
    return filterJobs({ ...draft, q: query }, pool).length;
  }, [sheetOpen, draft, query, baseJobs, hideSamplesDraft]);

  const clearAll = () => {
    setFilters({ ...EMPTY_FILTERS });
    setDraft({ ...EMPTY_FILTERS });
    setHideSamples(false);
    setHideSamplesDraft(false);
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

  const openSheet = () => {
    setDraft({ ...filters });
    setHideSamplesDraft(hideSamples);
    setSheetOpen(true);
  };

  const applySheet = () => {
    setFilters((prev) => ({
      ...prev,
      workModes: draft.workModes,
      cities: draft.cities,
      employment: draft.employment,
      experience: draft.experience,
      inclusion: draft.inclusion,
    }));
    setHideSamples(hideSamplesDraft);
    setSheetOpen(false);
    setAnnouncement("Filters applied.");
  };

  const clearDraft = () => {
    setDraft((prev) => ({
      ...prev,
      workModes: [],
      cities: [],
      employment: [],
      experience: [],
      inclusion: [],
    }));
    setHideSamplesDraft(false);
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
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          <span className="absolute -right-28 top-1/2 size-[430px] -translate-y-1/2 rounded-full border border-band-muted/20" />
          <span className="absolute -right-12 top-1/2 size-[310px] -translate-y-1/2 rounded-full border border-band-muted/25" />
          <span className="absolute right-4 top-1/2 size-[200px] -translate-y-1/2 rounded-full border border-band-muted/30" />
        </div>
        <div className="relative mx-auto w-full max-w-[1240px] px-4 pb-3 pt-3 sm:px-6 sm:pb-8 sm:pt-9">
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-band-accent">
            Job search
          </p>
          <h1 className="mt-1 font-serif text-[34px] font-normal leading-[1.08] tracking-tight text-band-foreground sm:mt-2 sm:text-[52px]">
            Find a job that <span className="italic text-band-accent">works for you.</span>
          </h1>
          <p className="mt-2 hidden max-w-2xl text-base text-band-muted sm:block">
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

          <div className="mt-2 max-w-3xl sm:mt-4">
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
          <div className="mt-1.5 sm:mt-3">
            <div className="flex items-center justify-between gap-2">
              <p
                id="needs-line-heading"
                className="text-sm font-semibold uppercase tracking-[0.16em] text-band-accent"
              >
                Matching your needs
              </p>
              {needs.length ? (
                <button
                  type="button"
                  data-needs-edit="true"
                  onClick={() => setNeedsOpen(true)}
                  className="inline-flex min-h-[48px] items-center rounded-full px-2 text-base font-semibold text-band-accent underline underline-offset-4 hover:no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-band-foreground"
                >
                  Edit
                </button>
              ) : null}
            </div>
            {needs.length ? (
              <ul
                aria-labelledby="needs-line-heading"
                className="flex flex-wrap items-center gap-[8px]"
              >
                {needs.map((key) => {
                  const Icon = NEED_ICONS[key];
                  return (
                    <li
                      key={key}
                      className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full border border-band-muted/30 bg-band-foreground/10 px-2.5 py-0.5 text-sm text-band-foreground sm:min-h-[36px] sm:px-3 sm:py-1"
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
            ) : (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <button
                  type="button"
                  data-needs-edit="true"
                  onClick={() => setNeedsOpen(true)}
                  className="inline-flex min-h-[48px] items-center gap-2 rounded-full border border-band-accent bg-band-foreground/10 px-4 text-base font-semibold text-band-foreground hover:bg-band-foreground/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-band-foreground"
                >
                  <Accessibility aria-hidden="true" className="size-4" strokeWidth={1.8} />
                  Set your access needs
                </button>
                <p className="text-sm text-band-muted">Tell us what helps you work, 30 seconds.</p>
              </div>
            )}
          </div>
          {/* The one needs editor for this page. */}
          <NeedsEditorDialog open={needsOpen} onOpenChange={setNeedsOpen} />
        </div>
      </section>

      <div className="mx-auto max-w-[1240px] px-4 pb-8 pt-3 sm:px-6">
        <div className="lg:grid lg:grid-cols-[280px_minmax(0,1fr)] lg:items-start lg:gap-8">
          {/* Desktop filter rail. Below 1024px the same controls open in a bottom sheet. */}
          <aside
            aria-label="Filters"
            data-filter-rail="true"
            className="nb-card hidden rounded-[24px] p-5 lg:sticky lg:top-24 lg:block"
          >
            <h2 className="font-serif text-2xl font-normal text-foreground">Filters</h2>
            <div className="mt-4">
              <FilterPanel
                values={filters}
                hideSamples={hideSamples}
                cityOptions={cityOptions}
                jobs={visibleJobs}
                idPrefix="rail"
                onToggle={(key, value) => toggle(key, value)}
                onCityChange={(value) => {
                  setFilters((prev) => ({ ...prev, cities: value ? [value] : [] }));
                  setAnnouncement(value ? `Showing jobs in ${value}.` : "Showing all cities.");
                }}
                onEmploymentChange={(value) => {
                  setFilters((prev) => ({ ...prev, employment: value ? [value] : [] }));
                  setAnnouncement(value ? `Showing ${value} jobs.` : "Showing all job types.");
                }}
                onHideSamples={(hide) => {
                  setHideSamples(hide);
                  setAnnouncement(hide ? "Sample listings hidden." : "Sample listings shown.");
                }}
              />
            </div>
            <p className="mt-4 border-t border-border pt-3 text-sm text-muted-foreground">
              Needs we don't know about yet never count against a job.
            </p>
          </aside>

          <div className="min-w-0">
            <p aria-live="polite" role="status" className="sr-only">
              {announcement}
            </p>

            <section aria-labelledby="results-heading">
              <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-2 sm:gap-x-4 sm:gap-y-3">
                <div className="order-2 w-full min-w-0 sm:order-1 sm:w-auto sm:flex-1">
                  <div role="status" aria-live="polite">
                    <h2
                      id="results-heading"
                      className="font-serif text-xl font-normal leading-tight text-foreground sm:text-[28px]"
                    >
                      {jobCountLabel}
                    </h2>
                  </div>
                  {!needs.length ? (
                    <p className="mt-1 text-base text-muted-foreground">
                      Showing {plainCount}. Add your needs to see how each job fits you.
                    </p>
                  ) : null}
                </div>
                <div className="order-1 flex w-full items-center justify-between gap-2 sm:order-2 sm:w-auto sm:justify-end sm:gap-[8px]">
                  <Button
                    type="button"
                    variant="outline"
                    aria-haspopup="dialog"
                    onClick={openSheet}
                    className="h-[48px] gap-[8px] rounded-full border-border bg-card px-4 text-base lg:hidden"
                  >
                    <SlidersHorizontal aria-hidden="true" className="size-4" strokeWidth={1.8} />
                    Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
                  </Button>
                  <div className="flex shrink-0 items-center gap-[8px]">
                    <label
                      htmlFor="jobs-sort"
                      className="sr-only text-sm font-medium text-muted-foreground sm:not-sr-only"
                    >
                      Sort:
                    </label>
                    <select
                      id="jobs-sort"
                      aria-label="Sort jobs"
                      title={SORT_HELP}
                      className="h-[48px] rounded-full border border-input bg-card px-3 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-4"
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
                      data-sort-info="true"
                      aria-label="How Best fit sorts jobs"
                      aria-expanded={sortHelpOpen}
                      aria-controls="jobs-sort-help"
                      onClick={() => setSortHelpOpen((open) => !open)}
                      className="inline-flex h-[48px] w-[48px] shrink-0 items-center justify-center rounded-full border border-border bg-card text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Info aria-hidden="true" className="size-5" strokeWidth={1.8} />
                    </button>
                  </div>
                </div>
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

              {activeChips.length || hideSamples ? (
                <ul
                  className="mt-3 flex flex-wrap items-center gap-[8px]"
                  aria-label="Active filters"
                >
                  {activeChips.map((chip) => (
                    <li key={`${chip.group}-${chip.value}`}>
                      <button
                        type="button"
                        onClick={() => removeChip(chip)}
                        className="inline-flex min-h-[48px] items-center gap-[8px] rounded-full border border-brand/30 bg-brand-soft px-4 text-sm font-medium text-brand-ink transition-colors hover:bg-brand/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
                        className="inline-flex min-h-[48px] items-center gap-[8px] rounded-full border border-brand/30 bg-brand-soft px-4 text-sm font-medium text-brand-ink transition-colors hover:bg-brand/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
                      className="inline-flex min-h-[48px] items-center rounded-full px-3 text-sm font-semibold text-brand-ink underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      Clear all
                    </button>
                  </li>
                </ul>
              ) : null}

              {query.trim() || webOptIn ? (
                <label
                  htmlFor="web-search-opt-in"
                  className="mt-2 flex min-h-[48px] cursor-pointer items-center gap-[8px] text-sm text-foreground"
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

              {pending ? (
                <section aria-labelledby="voice-understood" className="nb-card mt-3 p-4">
                  <h2 id="voice-understood" className="font-semibold">
                    I understood:
                  </h2>
                  <p className="mt-1 text-base text-muted-foreground">
                    You said: “{pending.heard}”
                  </p>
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

              {eyeTrackingConfig.enabled ? (
                <p
                  data-gaze-job-results="true"
                  className="mt-3 rounded-2xl border border-brand/30 bg-brand-soft px-3 py-2 text-base text-foreground"
                >
                  <strong>Gaze selection is ready.</strong> Look steadily at a job card or a button
                  and keep your gaze still for a moment, then blink once to open it. Looking at
                  empty space selects nothing.
                </p>
              ) : null}

              {publicJobsError ? (
                <div
                  role="alert"
                  className="nb-card mt-3 flex flex-col items-center p-6 text-center"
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
                <div aria-busy="true" aria-live="polite" className="mt-4 space-y-4">
                  <p className="sr-only">Loading jobs…</p>
                  {[0, 1, 2].map((item) => (
                    <div key={item} className="nb-card min-h-[280px] p-6" aria-hidden="true">
                      <div className="flex items-start gap-4">
                        <div className="skeleton-block size-14 shrink-0 rounded-2xl" />
                        <div className="min-w-0 flex-1">
                          <div className="skeleton-block h-6 w-2/3" />
                          <div className="skeleton-block mt-3 h-4 w-1/2" />
                        </div>
                        <div className="skeleton-block size-[64px] shrink-0 rounded-full" />
                      </div>
                      <div className="skeleton-block mt-5 h-8 w-full rounded-full" />
                      <div className="skeleton-block mt-3 h-4 w-1/2" />
                      <div className="mt-5 flex gap-[8px]">
                        <div className="skeleton-block h-12 w-36 rounded-full" />
                        <div className="skeleton-block h-12 w-28 rounded-full" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : results.length === 0 ? (
                <div className="nb-card mt-4 flex flex-col items-center p-6 text-center">
                  <EmptyIllustration />
                  <p className="mt-2 font-serif text-xl text-foreground">
                    No jobs match these filters yet.
                  </p>
                  <p className="mt-1 text-base text-muted-foreground">
                    Try one of these next steps:
                  </p>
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
                  <ul
                    className="mt-1 grid gap-4 sm:mt-4 max-sm:gap-6"
                    aria-describedby="jobs-sort-rule"
                    data-results-list="true"
                  >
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
                    <div className="mt-6 flex justify-center">
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-[48px] rounded-full border-border bg-card px-6 text-base"
                        onClick={() => setLimit((n) => n + PAGE_SIZE)}
                      >
                        Load more jobs
                        <span className="sr-only"> ({results.length - shown.length} left)</span>
                      </Button>
                    </div>
                  ) : null}
                </>
              )}

              <p className="mt-6 text-sm text-muted-foreground">{FAIRNESS_WORDING}</p>
            </section>
          </div>
        </div>
      </div>

      <CoachMarks />

      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent
          side="bottom"
          className="flex max-h-[88vh] w-full flex-col overflow-y-auto rounded-t-[26px] border-border bg-background sm:max-w-full"
        >
          <SheetHeader className="text-left">
            <SheetTitle className="font-serif text-2xl font-normal">Filters</SheetTitle>
            <SheetDescription className="text-base text-muted-foreground">
              Choose filters, then press the button to show the jobs.
            </SheetDescription>
          </SheetHeader>

          <div className="mt-2">
            <FilterPanel
              values={draft}
              hideSamples={hideSamplesDraft}
              cityOptions={cityOptions}
              jobs={visibleJobs}
              idPrefix="sheet"
              onToggle={(key, value) => toggleDraft(key, value)}
              onCityChange={(value) =>
                setDraft((prev) => ({ ...prev, cities: value ? [value] : [] }))
              }
              onEmploymentChange={(value) =>
                setDraft((prev) => ({ ...prev, employment: value ? [value] : [] }))
              }
              onHideSamples={(hide) => setHideSamplesDraft(hide)}
            />
            <p className="mt-4 text-sm text-muted-foreground">
              Needs we don't know about yet never count against a job.
            </p>
          </div>

          <div className="mt-5 flex flex-wrap gap-[8px] border-t border-border pt-4">
            <Button type="button" className="min-h-[48px] flex-1 rounded-full" onClick={applySheet}>
              Show {sheetCount} {sheetCount === 1 ? "job" : "jobs"}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-[48px] flex-1 rounded-full"
              onClick={clearDraft}
            >
              Clear
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
