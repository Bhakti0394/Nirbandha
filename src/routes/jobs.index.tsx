import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import { X, List, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { JobCard } from "@/components/job-card";
import { JobSearchBar } from "@/components/job-search-bar";
import { JobMapExplorer } from "@/components/job-map-explorer";
import { LiveJobResults } from "@/components/live-job-results";
import { NeedsPicker } from "@/components/needs-picker";
import { accessibilityFit } from "@/lib/accessibility";
import { ACCESS_FEATURES, CITIES, INCLUSION_FEATURES } from "@/lib/jobs-data";
import { EMPTY_FILTERS, filterJobs, type Filters } from "@/lib/search";
import { useAppState } from "@/lib/app-state";
import { WORK_SUPPORT_KEYS, WORK_SUPPORT_LABELS, type WorkSupportKey } from "@/lib/work-support";
import type { QueryChip } from "@/lib/voice-query";

export const Route = createFileRoute("/jobs/")({
  validateSearch: (search: Record<string, unknown>): { q?: string | undefined } => ({
    q: typeof search["q"] === "string" ? (search["q"] as string) : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Job Search — AccessPath" },
      {
        name: "description",
        content:
          "Search and filter Indian jobs by work mode, experience, accessibility support and inclusive workplace policies.",
      },
      { property: "og:title", content: "Job Search — AccessPath" },
      {
        property: "og:description",
        content: "Filter jobs by accessibility support and inclusive workplace information.",
      },
    ],
  }),
  component: JobsPage,
});

type Group = { key: keyof Filters; legend: string; options: { value: string; label: string }[] };

const GROUPS: Group[] = [
  {
    key: "workModes",
    legend: "Location & work mode",
    options: [
      { value: "Remote", label: "Remote" },
      { value: "Hybrid", label: "Hybrid" },
      { value: "On-site", label: "On-site" },
    ],
  },
  {
    key: "employment",
    legend: "Employment type",
    options: ["Full-time", "Part-time", "Internship", "Contract"].map((v) => ({
      value: v,
      label: v,
    })),
  },
  {
    key: "experience",
    legend: "Experience",
    options: ["Fresher", "0-2 years", "2-5 years", "5+ years"].map((v) => ({ value: v, label: v })),
  },
  {
    key: "cities",
    legend: "City",
    options: CITIES.map((c) => ({ value: c, label: c })),
  },
  {
    key: "access",
    legend: "Accessibility support",
    options: Object.entries(ACCESS_FEATURES).map(([value, label]) => ({ value, label })),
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
  const { allJobs, eyeTrackingConfig, profile } = useAppState();
  const [filters, setFilters] = useState<Filters>({ ...EMPTY_FILTERS, q: searchQ });
  const [viewMode, setViewMode] = useState<"list" | "map">("list");
  const [showDemos, setShowDemos] = useState(false);
  const [workSupport, setWorkSupport] = useState<WorkSupportKey[]>([]);
  const [pending, setPending] = useState<{
    filters: Filters;
    chips: QueryChip[];
    heard: string;
  } | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const filterPanel = useRef<HTMLDivElement | null>(null);
  const query = filters.q || searchQ;

  const needs = profile.accessibilityPreferences;
  const results = useMemo(() => {
    const filtered = filterJobs(
      { ...filters, q: query },
      allJobs.filter((job) => job.source === (showDemos ? "static" : "employer")),
      workSupport,
    );
    if (!needs.length) return filtered;
    // The passport sorts the list: met needs first, unknown needs excluded from
    // the score but pushed below answered roles so the clearest come first.
    return [...filtered].sort((a, b) => {
      const fitA = accessibilityFit(needs, a);
      const fitB = accessibilityFit(needs, b);
      if (fitB.score !== fitA.score) return fitB.score - fitA.score;
      if (fitA.unknownCount !== fitB.unknownCount) return fitA.unknownCount - fitB.unknownCount;
      return fitB.availableCount - fitA.availableCount;
    });
  }, [filters, query, allJobs, showDemos, workSupport, needs]);
  const activeCount = GROUPS.reduce((n, g) => n + (filters[g.key] as string[]).length, 0);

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

  /** Chips reflect every active filter, so removing one re-runs the search. */
  const chips: QueryChip[] = [
    ...(query ? [{ group: "q" as keyof Filters, value: query, label: query }] : []),
    ...GROUPS.flatMap((g) =>
      (filters[g.key] as string[]).map((v) => ({
        group: g.key,
        value: v,
        label: g.options.find((o) => o.value === v)?.label ?? v,
      })),
    ),
  ];

  const removeChip = (chip: QueryChip) => {
    filterPanel.current?.focus();
    if (chip.group === "q") {
      setQuery("");
      setAnnouncement(`Removed search term ${chip.label}.`);
      return;
    }
    toggle(chip.group, chip.value);
    setAnnouncement(`Removed filter ${chip.label}.`);
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <h1 className="text-2xl font-bold tracking-tight sm:text-[1.65rem]">
        Find your next opportunity
      </h1>
      <p className="mt-2 max-w-2xl text-muted-foreground">
        Find work that fits your skills and the support you need to apply, interview, and work.
      </p>

      <NeedsPicker />
      {needs.length ? (
        <div className="mt-4">
          <NeedsPicker compact />
          <p className="mt-2 text-xs text-muted-foreground">
            Results are sorted by your access needs. Unknown needs are shown but never counted for
            or against a job.
          </p>
        </div>
      ) : null}

      <div className="mt-6">
        <JobSearchBar
          value={query}
          onChange={setQuery}
          onSubmit={setQuery}
          onVoiceParse={(result) => setPending(result)}
        />
      </div>

      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm">
        <a href="#job-access-filters" className="font-medium text-brand underline">
          Choose accessibility support
        </a>
        <a href="#live-results-heading" className="font-medium text-brand underline">
          Search online and find disability employment services
        </a>
      </div>

      <fieldset className="surface-card mt-5 p-4" aria-describedby="work-support-help">
        <legend className="text-base font-semibold">Support I’d like at work</legend>
        <p id="work-support-help" className="mb-3 text-sm text-muted-foreground">
          Optional. Choose what helps you work. Matches move up, and jobs that leave support
          unspecified stay in the results. Your choices stay on this page unless you share them with
          web search.
        </p>
        <div className="flex flex-wrap gap-2">
          {WORK_SUPPORT_KEYS.map((key) => (
            <Button
              key={key}
              type="button"
              variant={workSupport.includes(key) ? "secondary" : "outline"}
              aria-pressed={workSupport.includes(key)}
              className="h-auto min-h-9 whitespace-normal"
              onClick={() =>
                setWorkSupport((previous) =>
                  previous.includes(key)
                    ? previous.filter((item) => item !== key)
                    : [...previous, key],
                )
              }
            >
              {WORK_SUPPORT_LABELS[key]}
            </Button>
          ))}
        </div>
      </fieldset>

      <p aria-live="polite" className="sr-only">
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
          <p className="mt-1 text-sm text-muted-foreground">You said: “{pending.heard}”</p>
          <ul className="mt-3 flex flex-wrap gap-2">
            {pending.chips.length ? (
              pending.chips.map((c) => (
                <li
                  key={`${c.group}-${c.value}`}
                  className="rounded-full border border-border bg-secondary px-3 py-1 text-sm"
                >
                  {c.label}
                </li>
              ))
            ) : (
              <li className="text-sm text-muted-foreground">No filters — all jobs.</li>
            )}
          </ul>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              onClick={() => {
                applyParsed(pending.filters);
                setAnnouncement(
                  `Filters applied. ${pending.chips.length} interpreted from your voice search.`,
                );
                setPending(null);
              }}
            >
              Apply filters
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                applyParsed(pending.filters);
                setPending(null);
                setAnnouncement("Filters applied. You can adjust them in the filter panel.");
                filterPanel.current?.focus();
              }}
            >
              Edit filters
            </Button>
            <Button
              variant="ghost"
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

      {chips.length ? (
        <div className="mt-4">
          <h2 className="text-sm font-semibold">Active filters</h2>
          <ul className="mt-2 flex flex-wrap gap-2">
            {chips.map((chip) => (
              <li key={`${chip.group}-${chip.value}`}>
                <button
                  type="button"
                  onClick={() => removeChip(chip)}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border bg-secondary px-3 py-1 text-sm transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  aria-label={`Remove filter ${chip.label}`}
                >
                  {chip.label}
                  <X aria-hidden="true" className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="mt-8 grid gap-8 lg:grid-cols-[300px_1fr]">
        <aside aria-label="Job filters">
          <div
            className="surface-card p-4"
            role="group"
            aria-labelledby="job-filters-heading"
            tabIndex={-1}
            ref={filterPanel}
          >
            <div className="flex items-center justify-between">
              <h2 id="job-filters-heading" className="text-lg font-semibold">
                Filters
              </h2>
              {activeCount > 0 ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setFilters({ ...EMPTY_FILTERS, q: query });
                    filterPanel.current?.focus();
                    setAnnouncement("Job filters cleared.");
                  }}
                >
                  Clear job filters ({activeCount})
                </Button>
              ) : null}
            </div>
            <div className="mt-2 divide-y divide-border">
              {GROUPS.map((group) => (
                <fieldset
                  key={group.key}
                  className="py-4"
                  id={group.key === "access" ? "job-access-filters" : undefined}
                  tabIndex={group.key === "access" ? -1 : undefined}
                >
                  <legend className="mb-2 text-sm font-semibold">{group.legend}</legend>
                  {group.key === "access" ? (
                    <p id="job-access-filter-help" className="mb-2 text-xs text-muted-foreground">
                      Matches every selected feature in the listing. Availability may need
                      confirmation.
                    </p>
                  ) : null}
                  <ul className="space-y-2 max-h-64 overflow-y-auto px-1 py-0.5">
                    {group.options.map((opt) => {
                      const id = `${group.key}-${opt.value}`;
                      const checked = (filters[group.key] as string[]).includes(opt.value);
                      return (
                        <li key={id} className="flex items-center gap-2">
                          <Checkbox
                            id={id}
                            checked={checked}
                            aria-describedby={
                              group.key === "access" ? "job-access-filter-help" : undefined
                            }
                            onCheckedChange={() => toggle(group.key, opt.value)}
                          />
                          <label htmlFor={id} className="text-sm">
                            {opt.label}
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                </fieldset>
              ))}
            </div>
          </div>
        </aside>

        <section aria-labelledby="results-heading">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h2
              id="results-heading"
              className="text-lg font-semibold"
              aria-live="polite"
              tabIndex={-1}
            >
              {results.length} {showDemos ? "demo" : "employer-posted"}{" "}
              {results.length === 1 ? "listing" : "listings"}
              {query ? ` for “${query}”` : ""}
            </h2>
            <div
              className="inline-flex items-center rounded-lg border border-border bg-card p-1 text-sm shadow-sm"
              role="group"
              aria-label="View mode"
            >
              <button
                type="button"
                aria-pressed={viewMode === "list"}
                onClick={() => setViewMode("list")}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  viewMode === "list"
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <List className="size-3.5" />
                List View
              </button>
              <button
                type="button"
                aria-pressed={viewMode === "map"}
                onClick={() => setViewMode("map")}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  viewMode === "map"
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <MapPin className="size-3.5" />
                Map View
              </button>
            </div>
          </div>
          <label className="mt-3 flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-4 accent-brand"
              checked={showDemos}
              onChange={(event) => setShowDemos(event.target.checked)}
            />
            View demo listings instead of employer postings
          </label>
          {eyeTrackingConfig.enabled && viewMode === "list" ? (
            <p
              data-gaze-job-results="true"
              className="mt-3 rounded-lg border border-brand/30 bg-brand/5 px-3 py-2 text-sm text-foreground"
            >
              <strong>Gaze selection is ready.</strong> Look steadily at a job card or a button and
              keep your gaze still for a moment, then blink once to open it. Looking at empty space
              selects nothing.
            </p>
          ) : null}
          {results.length === 0 ? (
            <p className="surface-card mt-4 p-6 text-sm text-muted-foreground">
              {showDemos
                ? "No demo listings match your search and selected filters."
                : "No published employer listings match your search and selected filters."}{" "}
              <a href="#live-results-heading" className="font-medium text-brand underline">
                Find jobs through other sources
              </a>
            </p>
          ) : viewMode === "map" ? (
            <div className="mt-4">
              <JobMapExplorer jobs={results} workSupport={workSupport} />
            </div>
          ) : (
            <ul className="mt-4 grid gap-4">
              {results.map((job) => (
                <li key={job.id}>
                  <JobCard job={job} workSupport={workSupport} />
                </li>
              ))}
            </ul>
          )}
          <LiveJobResults
            query={query}
            cities={filters.cities}
            access={filters.access}
            workSupport={workSupport}
          />
        </section>
      </div>
    </div>
  );
}
