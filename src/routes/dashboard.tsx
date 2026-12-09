import { useState, useMemo } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  Accessibility,
  ArrowRight,
  Bookmark,
  Briefcase,
  Building2,
  CheckCircle2,
  FileCheck2,
  MapPin,
  Mic,
  Search,
  ShieldCheck,
  UserCheck,
  Sparkles,
  MessageCircle,
  Eye,
  Hand,
  Ear,
  Brain,
  Sliders,
  X,
} from "lucide-react";
import { JobCard } from "@/components/job-card";
import { JobSearchBar } from "@/components/job-search-bar";
import { useAppState, type AccessibilityPreset } from "@/lib/app-state";
import { averageMatch, rankJobs } from "@/lib/matching";
import { NextStepCard } from "@/components/next-step-card";
import { prefLabels } from "@/lib/accessibility";
import { AccessibilitySheetTrigger } from "@/components/accessibility-toolbar";
import { PortalGate } from "@/components/portal-gate";

export const Route = createFileRoute("/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard — Ableo" },
      {
        name: "description",
        content: "A disability-first career roadmap for everyone. Where ability meets opportunity.",
      },
    ],
  }),
  component: () => (
    <PortalGate role="candidate">
      <Dashboard />
    </PortalGate>
  ),
});

type FilterCategory = "all" | "remote" | "vision" | "hearing" | "mobility" | "neuro" | "software";

const HERO_FILTERS: { id: FilterCategory; label: string }[] = [
  { id: "vision", label: "Screen-reader friendly" },
  { id: "remote", label: "Remote accessible" },
  { id: "mobility", label: "Wheelchair accessible" },
  { id: "software", label: "Software Developer" },
  { id: "hearing", label: "Captioned meetings" },
  { id: "neuro", label: "Flexible hours" },
];

const DEFAULT_HERO_BADGES = [
  "Screen-reader friendly",
  "Voice navigation",
  "Live captions",
  "100% Private",
];

function Dashboard() {
  const {
    savedJobs,
    applications,
    profile,
    profileCompletion,
    allJobs,
    findJob,
    activePreset,
    applyPreset,
    highContrast,
    setHighContrast,
    fontSize,
    setFontSize,
    dyslexiaFont,
    setDyslexiaFont,
    readingRuler,
    setReadingRuler,
    setVoiceAssistantOpen,
    eyeTrackingConfig,
    setEyeTrackingEnabled,
  } = useAppState();
  const navigate = useNavigate();

  const [activeFilter, setActiveFilter] = useState<FilterCategory>("all");
  const [searchQuery, setSearchQuery] = useState("");

  const rankedAll = useMemo(() => rankJobs(profile, allJobs, 25), [profile, allJobs]);
  const avg = averageMatch(profile, allJobs);

  // Access preferences summary
  const accessPrefs = profile.accessibilityPreferences || [];
  const hasAccessNeeds = accessPrefs.length > 0;
  const configuredNeeds = accessPrefs.filter(
    (p) => !p.startsWith("self_") && !p.startsWith("custom:"),
  );
  const configuredLabels = prefLabels(configuredNeeds);

  // Filtered jobs
  const filteredJobs = useMemo(() => {
    return rankedAll.filter(({ job }) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesText =
          job.title.toLowerCase().includes(q) ||
          job.company.toLowerCase().includes(q) ||
          job.city.toLowerCase().includes(q) ||
          job.requiredSkills.some((s) => s.toLowerCase().includes(q));
        if (!matchesText) return false;
      }

      if (activeFilter === "remote") {
        return job.workMode.toLowerCase().includes("remote");
      }
      if (activeFilter === "vision") {
        return (
          job.access.includes("screen_reader") ||
          job.access.includes("accessible_application") ||
          job.access.includes("keyboard_friendly")
        );
      }
      if (activeFilter === "hearing") {
        return job.access.includes("captioned_meetings") || job.access.includes("assistive_tech");
      }
      if (activeFilter === "mobility") {
        return (
          job.access.includes("accessible_workplace") ||
          job.access.includes("remote_work") ||
          job.access.includes("flexible_work")
        );
      }
      if (activeFilter === "neuro") {
        return (
          job.workMode.toLowerCase().includes("remote") ||
          job.access.includes("flexible_work") ||
          job.access.includes("assistive_tech")
        );
      }
      if (activeFilter === "software") {
        return (
          job.title.toLowerCase().includes("software developer") ||
          job.requiredSkills.some((skill) => skill.toLowerCase().includes("software developer"))
        );
      }
      return true;
    });
  }, [rankedAll, activeFilter, searchQuery]);

  return (
    <>
      {/* Hero — same editorial rhythm as the landing page */}
      <section className="relative overflow-hidden border-b border-border bg-background py-6 transition-colors sm:py-8 xl:py-10">
        {/* Decorative ink landscape along the bottom edge of the hero */}
        <div className="pointer-events-none absolute inset-0 select-none overflow-hidden opacity-45 dark:opacity-20">
          <svg
            className="h-full w-full"
            viewBox="0 0 1200 400"
            preserveAspectRatio="none"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <path
              d="M0 320 C 300 320, 450 350, 750 330 C 950 310, 1100 335, 1200 330"
              stroke="#191716"
              strokeWidth="1.2"
              strokeDasharray="3 3"
            />
            <path
              d="M0 345 C 350 335, 550 375, 850 350 C 1050 335, 1150 360, 1200 350"
              stroke="#191716"
              strokeWidth="0.8"
            />
            <path
              d="M100 300 Q 220 250 340 300 T 580 300"
              stroke="#191716"
              strokeWidth="1"
              opacity="0.6"
            />
            <path
              d="M750 290 Q 880 240 1010 290 T 1200 290"
              stroke="#191716"
              strokeWidth="1"
              opacity="0.6"
            />
            {/* Pine silhouettes */}
            <path
              d="M30 320 L45 230 L60 320 Z M25 320 L45 250 L65 320 Z"
              fill="#191716"
              opacity="0.85"
            />
            <path d="M70 330 L82 250 L94 330 Z" fill="#191716" opacity="0.75" />
            <path d="M1100 330 L1115 240 L1130 330 Z" fill="#191716" opacity="0.8" />
            <path d="M1140 335 L1152 260 L1164 335 Z" fill="#191716" opacity="0.7" />
            {/* Hot air balloon in terracotta */}
            <g transform="translate(920, 80)">
              <ellipse
                cx="28"
                cy="35"
                rx="22"
                ry="30"
                fill="#CF4E3D"
                stroke="#191716"
                strokeWidth="1.5"
              />
              <path
                d="M18 52 L38 52 L34 64 L22 64 Z"
                fill="#E5B34C"
                stroke="#191716"
                strokeWidth="1.2"
              />
              <rect x="25" y="67" width="6" height="5" fill="#191716" />
              <path d="M25 64 L25 67 M31 64 L31 67" stroke="#191716" strokeWidth="1" />
            </g>
          </svg>
        </div>

        <div className="relative z-10 mx-auto grid max-w-6xl gap-8 px-4 xl:grid-cols-[1.1fr_1fr] xl:items-start">
          {/* Left: greeting, summary, actions */}
          <div>
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-[#191716]/60 bg-white/70 px-3 py-1 text-[11px] font-serif italic text-stone-700 backdrop-blur-sm dark:border-stone-700 dark:bg-stone-900/70 dark:text-stone-300">
              <Accessibility aria-hidden="true" className="size-3.5" />
              <span>Built for People with Disabilities • Team Arka</span>
            </div>

            <h1 className="font-serif text-3xl font-normal leading-[1.08] tracking-tight text-foreground sm:text-4xl lg:text-[2.5rem] xl:text-[2.75rem]">
              A career roadmap <br className="hidden sm:inline" />
              for <span className="italic">everyone</span>.
            </h1>

            <p className="mt-3 max-w-lg font-sans text-sm leading-relaxed text-stone-600 dark:text-stone-400">
              Your career is a journey. Take it with confidence. Ableo matches your skills to
              employers with verified disability accommodations — transparently and with zero
              guesswork.
            </p>

            <div className="mt-3 flex flex-wrap gap-1.5 font-sans text-[10px] text-stone-600 dark:text-stone-400">
              {DEFAULT_HERO_BADGES.map((badge) => (
                <span
                  key={badge}
                  className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-stone-300 bg-card px-2.5 py-0.5 dark:border-stone-700"
                >
                  <CheckCircle2 className="size-3 text-[#3D8B6E]" aria-hidden="true" />
                  {badge}
                </span>
              ))}
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-2">
              <Link
                to="/jobs"
                search={{ q: "" }}
                className="inline-flex items-center gap-2 rounded-full border border-[#191716] bg-[#7BD3C2] px-3.5 py-2 text-xs font-semibold text-[#141817] shadow-[2px_2px_0px_#141817] transition-all hover:-translate-y-0.5 hover:bg-[#6ec2b1] active:translate-y-0 sm:text-sm"
              >
                Find Accessible Jobs
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
              <Link
                to="/profile"
                className="inline-flex items-center gap-2 rounded-full border border-stone-800 bg-card px-3 py-2 text-xs font-medium text-foreground shadow-[1px_1px_0px_rgba(0,0,0,0.15)] transition-all hover:-translate-y-0.5 hover:bg-secondary dark:border-stone-400 sm:text-sm"
              >
                <Accessibility
                  className="size-4 text-stone-700 dark:text-stone-300"
                  aria-hidden="true"
                />
                Configure My Access Needs
              </Link>
              <Link
                to="/employer"
                className="inline-flex items-center gap-2 rounded-full border border-stone-800 bg-card px-3 py-2 text-xs font-medium text-foreground shadow-[1px_1px_0px_rgba(0,0,0,0.15)] transition-all hover:-translate-y-0.5 hover:bg-secondary dark:border-stone-400 sm:text-sm"
              >
                <Building2
                  className="size-4 text-stone-700 dark:text-stone-300"
                  aria-hidden="true"
                />
                Post a job
              </Link>
            </div>

            <dl className="mt-6 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
              <div className="rounded-2xl border border-border bg-card p-3 shadow-[0_1px_4px_rgba(0,0,0,0.02)]">
                <dt className="font-serif text-xs uppercase tracking-wider text-stone-500">
                  Accessible roles
                </dt>
                <dd className="mt-0.5 font-serif text-xl font-normal text-foreground">
                  {allJobs.length}
                </dd>
              </div>
              <div className="rounded-2xl border border-border bg-card p-3 shadow-[0_1px_4px_rgba(0,0,0,0.02)]">
                <dt className="font-serif text-xs uppercase tracking-wider text-stone-500">
                  Employers
                </dt>
                <dd className="mt-0.5 font-serif text-xl font-normal text-foreground">
                  {new Set(allJobs.map((job) => job.company)).size}
                </dd>
              </div>
              <div className="rounded-2xl border border-border bg-card p-3 shadow-[0_1px_4px_rgba(0,0,0,0.02)]">
                <dt className="font-serif text-xs uppercase tracking-wider text-stone-500">
                  Remote-friendly
                </dt>
                <dd className="mt-0.5 font-serif text-xl font-normal text-foreground">
                  {allJobs.filter((job) => job.workMode === "Remote").length}
                </dd>
              </div>
              <div className="rounded-2xl border border-border bg-card p-3 shadow-[0_1px_4px_rgba(0,0,0,0.02)]">
                <dt className="font-serif text-xs uppercase tracking-wider text-stone-500">
                  Vision ready
                </dt>
                <dd className="mt-0.5 font-serif text-xl font-normal text-foreground">
                  {allJobs.filter((job) => job.access.includes("screen_reader")).length}
                </dd>
              </div>
            </dl>
          </div>

          {/* Right: quick search card */}
          <div className="self-start rounded-3xl border border-border bg-card p-5 shadow-[0_2px_12px_rgba(0,0,0,0.03)]">
            <h2 className="flex items-center gap-2 font-serif text-base font-normal text-foreground sm:text-lg">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-border bg-secondary text-stone-700 dark:text-stone-300">
                <Mic className="size-4" aria-hidden="true" />
              </span>
              Search by typing, voice, or screen reader
            </h2>
            <p className="mt-2 font-sans text-xs leading-relaxed text-stone-600 dark:text-stone-400">
              Search by job title, specific accommodation (e.g. “Screen reader”, “Captions”,
              “Wheelchair”), or city.
            </p>
            <div className="mt-4">
              <JobSearchBar
                value={searchQuery}
                onChange={setSearchQuery}
                onSubmit={(value) => navigate({ to: "/jobs", search: { q: value } })}
                id="dashboard-search"
              />
            </div>
            <p className="mt-4 font-serif text-[10px] uppercase tracking-wider text-stone-500">
              Quick accessibility filters
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {HERO_FILTERS.map((filter) => (
                <button
                  key={filter.id}
                  type="button"
                  onClick={() => setActiveFilter(activeFilter === filter.id ? "all" : filter.id)}
                  aria-pressed={activeFilter === filter.id}
                  className={`rounded-full border px-2.5 py-1 text-xs transition-colors ${
                    activeFilter === filter.id
                      ? "border-[#191716] bg-[#7BD3C2] font-semibold text-[#141817]"
                      : "border-stone-300 bg-secondary/50 text-foreground hover:border-stone-800 hover:bg-secondary dark:border-stone-700"
                  }`}
                >
                  {filter.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
        {/* Clean Editorial Stats Strip */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 mb-8">
          {/* Stat 1: Match Score */}
          <div className="min-w-0 rounded-2xl border border-border bg-card p-5 transition-all hover:border-[#191716]/40 shadow-[0_2px_8px_rgba(0,0,0,0.02)] flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-[11px] font-serif tracking-wider uppercase">
                  Accessibility Fit
                </span>
                <Briefcase className="size-4 text-brand" />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <p className="font-serif text-3xl font-normal text-foreground">{avg}%</p>
                <span className="rounded-full bg-[#7BD3C2]/20 px-2 py-0.5 text-[10px] font-semibold text-foreground border border-[#7BD3C2]/40">
                  Self-reported
                </span>
              </div>
            </div>
            <Link
              to="/jobs"
              search={{ q: "" }}
              className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-stone-600 dark:text-stone-400 hover:text-foreground"
            >
              Explore {allJobs.length} roles →
            </Link>
          </div>

          {/* Stat 2: Profile Readiness */}
          <div className="rounded-2xl border border-border bg-card p-5 transition-all hover:border-[#191716]/40 shadow-[0_2px_8px_rgba(0,0,0,0.02)] flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-[11px] font-serif tracking-wider uppercase">
                  Profile Readiness
                </span>
                <UserCheck className="size-4 text-emerald-600 dark:text-emerald-400" />
              </div>
              <p className="mt-2 font-serif text-3xl font-normal text-foreground">
                {profileCompletion}%
              </p>
              <div className="mt-2.5 h-1.5 w-full rounded-full bg-secondary overflow-hidden">
                <div
                  className="h-full bg-[#7BD3C2] transition-all"
                  style={{ width: `${profileCompletion}%` }}
                />
              </div>
            </div>
            <Link
              to="/profile"
              className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-stone-600 dark:text-stone-400 hover:text-foreground"
            >
              {profileCompletion < 100 ? "Complete profile →" : "Edit profile →"}
            </Link>
          </div>

          {/* Stat 3: Active Applications */}
          <div className="rounded-2xl border border-border bg-card p-5 transition-all hover:border-[#191716]/40 shadow-[0_2px_8px_rgba(0,0,0,0.02)] flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-[11px] font-serif tracking-wider uppercase">
                  Active Applications
                </span>
                <FileCheck2 className="size-4 text-sky-600 dark:text-sky-400" />
              </div>
              <p className="mt-2 font-serif text-3xl font-normal text-foreground">
                {applications.length}
              </p>
            </div>
            <Link
              to="/applications"
              className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-stone-600 dark:text-stone-400 hover:text-foreground"
            >
              Track status ({applications.length}) →
            </Link>
          </div>

          {/* Stat 4: Saved Roles */}
          <div className="rounded-2xl border border-border bg-card p-5 transition-all hover:border-[#191716]/40 shadow-[0_2px_8px_rgba(0,0,0,0.02)] flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-[11px] font-serif tracking-wider uppercase">
                  Bookmarked Roles
                </span>
                <Bookmark className="size-4 text-amber-500" />
              </div>
              <p className="mt-2 font-serif text-3xl font-normal text-foreground">
                {savedJobs.length}
              </p>
            </div>
            <Link
              to="/saved"
              className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-stone-600 dark:text-stone-400 hover:text-foreground"
            >
              View saved list →
            </Link>
          </div>
        </div>

        {/* Adaptive Workspace & Assistive Quick-Bar */}
        <section
          aria-labelledby="adaptive-workspace-heading"
          className="mb-10 rounded-2xl border border-border bg-card p-5 shadow-[0_2px_10px_rgba(0,0,0,0.02)] transition-colors"
        >
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-border">
            <div className="flex items-center gap-2.5">
              <div className="flex size-8 items-center justify-center rounded-full bg-[#7BD3C2] text-[#141817] font-bold shadow-2xs">
                <Accessibility className="size-4" />
              </div>
              <div>
                <h2
                  id="adaptive-workspace-heading"
                  className="font-serif text-base sm:text-lg font-normal text-foreground leading-tight"
                >
                  Adaptive Workspace &amp; Assistive Controls
                </h2>
                <p className="text-xs text-muted-foreground font-sans">
                  Quick assistive presets and display adjustments for your immediate comfort.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <AccessibilitySheetTrigger />
            </div>
          </div>

          {/* Quick Preset Selector */}
          <div className="mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider font-serif">
              <span>Assistive Mode:</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: "custom" as const, label: "Default", icon: Sparkles },
                { id: "blind" as const, label: "Screen Reader", icon: Eye },
                { id: "motor" as const, label: "Motor Support", icon: Hand },
                { id: "deaf" as const, label: "Deaf / HoH", icon: Ear },
                { id: "cognitive" as const, label: "Cognitive Focus", icon: Brain },
              ].map((p) => {
                const Icon = p.icon;
                const isActive = activePreset === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => applyPreset(p.id)}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-all ${
                      isActive
                        ? "bg-[#7BD3C2] text-[#141817] font-semibold border border-[#191716] shadow-[1px_1px_0px_#141817]"
                        : "border border-border bg-secondary/60 text-stone-700 dark:text-stone-300 hover:bg-secondary hover:text-foreground"
                    }`}
                  >
                    <Icon className="size-3.5" />
                    <span>{p.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quick Assistive Toggles */}
          <div className="mt-3 pt-3 border-t border-border/60 flex flex-wrap items-center gap-2 text-xs">
            <span className="text-muted-foreground text-[11px] font-sans mr-1">Quick Tools:</span>

            {/* High Contrast Toggle */}
            <button
              type="button"
              onClick={() => setHighContrast(!highContrast)}
              className={`rounded-full px-3 py-1 text-xs border transition-all ${
                highContrast
                  ? "bg-foreground text-background font-bold border-foreground"
                  : "border-border bg-secondary/40 text-muted-foreground hover:text-foreground"
              }`}
            >
              High Contrast {highContrast ? "✓" : ""}
            </button>

            {/* Dyslexia Font Toggle */}
            <button
              type="button"
              onClick={() => setDyslexiaFont(!dyslexiaFont)}
              className={`rounded-full px-3 py-1 text-xs border transition-all ${
                dyslexiaFont
                  ? "bg-foreground text-background font-bold border-foreground"
                  : "border-border bg-secondary/40 text-muted-foreground hover:text-foreground"
              }`}
            >
              Dyslexia Font {dyslexiaFont ? "✓" : ""}
            </button>

            {/* Reading Ruler Toggle */}
            <button
              type="button"
              onClick={() => setReadingRuler(!readingRuler)}
              className={`rounded-full px-3 py-1 text-xs border transition-all ${
                readingRuler
                  ? "bg-[#7BD3C2] text-[#141817] font-bold border-[#191716]"
                  : "border-border bg-secondary/40 text-muted-foreground hover:text-foreground"
              }`}
            >
              Reading Ruler {readingRuler ? "✓" : ""}
            </button>

            {/* Eye Tracking Toggle */}
            <button
              type="button"
              onClick={() => setEyeTrackingEnabled(!eyeTrackingConfig.enabled)}
              className={`rounded-full px-3 py-1 text-xs border transition-all ${
                eyeTrackingConfig.enabled
                  ? "bg-[#7BD3C2] text-[#141817] font-bold border-[#191716]"
                  : "border-border bg-secondary/40 text-muted-foreground hover:text-foreground"
              }`}
            >
              Eye Tracking {eyeTrackingConfig.enabled ? "✓" : ""}
            </button>

            {/* Text Size Cycle */}
            <button
              type="button"
              onClick={() => {
                const next =
                  fontSize === "medium" ? "large" : fontSize === "large" ? "x-large" : "medium";
                setFontSize(next);
              }}
              className="rounded-full px-3 py-1 text-xs border border-border bg-secondary/40 text-muted-foreground hover:text-foreground transition-all"
            >
              Text Size: <span className="font-semibold text-foreground uppercase">{fontSize}</span>
            </button>

            {/* Voice Assistant Shortcut */}
            <button
              type="button"
              onClick={() => setVoiceAssistantOpen(true)}
              className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-border bg-secondary/40 px-3 py-1 text-xs text-muted-foreground hover:text-foreground hover:bg-secondary transition-all"
            >
              <Mic className="size-3 text-brand" />
              <span>Voice Navigation</span>
            </button>
          </div>
        </section>

        {/* Main 2-Column Content Layout */}
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Left Column: Recommended Jobs (8 cols) */}
          <section aria-labelledby="jobs-heading" className="min-w-0 space-y-6 lg:col-span-8">
            <div>
              <NextStepCard
                profile={profile}
                jobs={allJobs}
                applications={applications}
                savedJobs={savedJobs}
              />
            </div>

            {/* Search & Category Filter */}
            <div className="space-y-3">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <h2 id="jobs-heading" className="font-serif text-2xl font-normal text-foreground">
                  Recommended Roles
                  <span className="ml-2 font-sans text-xs text-stone-500">
                    ({filteredJobs.length} verified listings)
                  </span>
                </h2>

                <div className="relative w-full sm:w-64">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-stone-400" />
                  <input
                    type="text"
                    placeholder="Search role, skills, company..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full rounded-full border border-stone-300 dark:border-stone-700 bg-card py-2 pl-9 pr-8 text-xs text-foreground placeholder:text-stone-400 focus:border-[#191716] focus:outline-none"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      aria-label="Clear search"
                    >
                      <X className="size-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Filter pills */}
              <div className="flex flex-wrap items-center gap-2 border-b border-border/80 pb-4">
                {[
                  { id: "all", label: "All Roles" },
                  { id: "remote", label: "Remote / WFH" },
                  { id: "vision", label: "Vision Support" },
                  { id: "hearing", label: "Hearing Support" },
                  { id: "mobility", label: "Mobility Support" },
                  { id: "neuro", label: "Flexible / Neuro" },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() =>
                      setActiveFilter(activeFilter === tab.id ? "all" : (tab.id as FilterCategory))
                    }
                    className={`rounded-full px-4 py-1.5 text-xs transition-all whitespace-nowrap ${
                      activeFilter === tab.id
                        ? "bg-[#7BD3C2] text-[#141817] font-semibold border border-[#191716] shadow-[1px_1px_0px_#141817]"
                        : "bg-transparent text-stone-600 dark:text-stone-400 hover:text-foreground border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}

                <Link
                  to="/jobs"
                  search={{ q: "" }}
                  className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-stone-300 dark:border-stone-700 bg-secondary/70 px-3.5 py-1.5 text-xs font-medium text-stone-700 dark:text-stone-300 hover:text-foreground hover:bg-secondary transition-all whitespace-nowrap"
                >
                  <MapPin className="size-3.5 text-[#CF4E3D]" />
                  Explore on Map
                </Link>
              </div>
            </div>

            {/* Job Card List */}
            <div className="space-y-4">
              {filteredJobs.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border p-12 text-center bg-card">
                  <p className="font-serif text-lg text-foreground">
                    No roles match your search or filter
                  </p>
                  <p className="mt-1 text-xs text-stone-500">
                    Try clearing your filters to see more recommendations.
                  </p>
                  <button
                    type="button"
                    className="mt-4 rounded-full border border-[#191716] bg-[#7BD3C2] px-4 py-1.5 text-xs font-semibold text-[#141817] shadow-[1px_1px_0px_#141817]"
                    onClick={() => {
                      setActiveFilter("all");
                      setSearchQuery("");
                    }}
                  >
                    Reset filters
                  </button>
                </div>
              ) : (
                filteredJobs.slice(0, 8).map(({ job }) => <JobCard key={job.id} job={job} />)
              )}
            </div>

            {filteredJobs.length > 8 && (
              <div className="pt-2 text-center">
                <Link
                  to="/jobs"
                  search={{ q: "" }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#191716] bg-card px-5 py-2 text-xs font-semibold text-foreground hover:bg-secondary transition-all shadow-[1px_1px_0px_#141817]"
                >
                  View all {allJobs.length} listings
                  <ArrowRight className="size-3.5" />
                </Link>
              </div>
            )}
          </section>

          {/* Right Sidebar: Profile & Companion Tools (4 cols) */}
          <aside className="min-w-0 space-y-6 lg:col-span-4">
            {/* Accommodation Needs Card */}
            <div className="rounded-2xl border border-border bg-card p-6 shadow-[0_2px_8px_rgba(0,0,0,0.02)]">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 font-serif text-base font-normal text-foreground">
                  <Accessibility className="size-4 text-stone-700 dark:text-stone-300" />
                  Your Accommodation Needs
                </h2>
                <Link
                  to="/profile"
                  className="text-xs font-semibold text-stone-600 dark:text-stone-400 hover:text-foreground underline"
                >
                  Edit
                </Link>
              </div>

              {hasAccessNeeds ? (
                <div className="mt-3.5 space-y-3">
                  <div className="flex flex-wrap gap-1.5">
                    {configuredLabels.slice(0, 6).map((label) => (
                      <span
                        key={label}
                        className="inline-flex items-center gap-1 rounded-full border border-[#191716]/20 bg-[#E8F7F4] dark:bg-stone-800 px-3 py-1 text-xs font-medium text-stone-900 dark:text-stone-100"
                      >
                        <CheckCircle2 className="size-3 text-[#3D8B6E]" />
                        {label}
                      </span>
                    ))}
                    {configuredLabels.length > 6 && (
                      <span className="inline-flex items-center rounded-full border border-border bg-secondary px-2.5 py-1 text-xs text-stone-600">
                        +{configuredLabels.length - 6} more
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-stone-500 leading-relaxed font-sans">
                    Used exclusively to calculate your Accessibility Fit score on job postings.
                  </p>
                </div>
              ) : (
                <div className="mt-3.5">
                  <p className="text-xs text-stone-500">
                    No accommodations configured yet. Add your requirements to see personalized fit
                    scores.
                  </p>
                  <Link
                    to="/profile"
                    className="mt-3 inline-block rounded-full border border-[#191716] bg-[#7BD3C2] px-4 py-1.5 text-xs font-semibold text-[#141817] shadow-[1px_1px_0px_#141817]"
                  >
                    Configure access needs
                  </Link>
                </div>
              )}

              <div className="mt-4 pt-3 border-t border-border flex items-center gap-2 text-[11px] text-stone-500">
                <ShieldCheck className="size-3.5 shrink-0 text-[#3D8B6E]" />
                <span>Private by default — never shared without your permission.</span>
              </div>
            </div>

            {/* Angie / Career Assistant Widget */}
            <div className="rounded-2xl border-2 border-[#191716] dark:border-stone-700 bg-[#FFFDF9] dark:bg-[#201E1C] p-5 shadow-[3px_3px_0px_#191716] relative overflow-hidden">
              <div className="flex items-center gap-3">
                {/* Illustrated portrait avatar */}
                <div className="relative flex size-12 shrink-0 items-center justify-center rounded-full border border-[#191716] bg-[#E8F7F4] text-lg font-serif">
                  <span className="font-bold text-[#141817]">An</span>
                  <span className="absolute -bottom-0.5 -right-0.5 size-3 rounded-full border border-[#191716] bg-[#7BD3C2]" />
                </div>
                <div>
                  <p className="text-[10px] uppercase font-serif tracking-widest text-stone-500">
                    Chat with
                  </p>
                  <h3 className="font-serif text-lg font-normal text-stone-900 dark:text-stone-100">
                    Angie &amp; AI Coach
                  </h3>
                </div>
              </div>

              <p className="mt-3 text-xs text-stone-600 dark:text-stone-400 font-sans leading-relaxed">
                Have questions about disclosing accommodations or need mock interview practice?
                Let's talk through your strategy.
              </p>

              <div className="mt-3 space-y-1.5">
                {[
                  "How do I ask for remote accommodations?",
                  "Practice interview questions",
                  "Highlight my skills on my resume",
                ].map((suggestion) => (
                  <Link
                    key={suggestion}
                    to="/career-gps"
                    className="block rounded-lg border border-border/80 bg-background/60 p-2 text-[11px] text-stone-700 dark:text-stone-300 hover:bg-background hover:text-foreground transition-colors"
                  >
                    💬 {suggestion}
                  </Link>
                ))}
              </div>

              <div className="mt-4">
                <Link
                  to="/career-gps"
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-full border border-[#191716] bg-[#7BD3C2] py-2 text-xs font-semibold text-[#141817] shadow-[1px_2px_0px_#141817] hover:bg-[#6ec2b1] transition-all"
                >
                  <MessageCircle className="size-3.5" />
                  Start Chat Session
                </Link>
              </div>
            </div>

            {/* Applications Status Summary */}
            <div className="rounded-2xl border border-border bg-card p-6 shadow-[0_2px_8px_rgba(0,0,0,0.02)]">
              <div className="flex items-center justify-between">
                <h2 className="font-serif text-base font-normal text-foreground">
                  Recent Applications
                </h2>
                <Link
                  to="/applications"
                  className="text-xs font-semibold text-stone-600 dark:text-stone-400 hover:text-foreground underline"
                >
                  View all ({applications.length})
                </Link>
              </div>

              {applications.length === 0 ? (
                <p className="mt-3 text-xs text-stone-500">
                  You haven't submitted any applications yet. When you apply, track progress and
                  requested accommodations here.
                </p>
              ) : (
                <div className="mt-3 divide-y divide-border">
                  {applications.slice(0, 4).map((a) => {
                    const job = findJob(a.jobId);
                    const title = job?.title ?? a.jobTitle;
                    const company = job?.company ?? a.company;
                    if (!title || !company) return null;
                    return (
                      <div key={a.jobId} className="py-2.5 first:pt-0 last:pb-0">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            {job ? (
                              <Link
                                to="/jobs/$jobId"
                                params={{ jobId: job.id }}
                                className="text-xs font-semibold text-foreground hover:underline font-serif"
                              >
                                {title}
                              </Link>
                            ) : (
                              <span className="text-xs font-semibold text-foreground font-serif">
                                {title}
                              </span>
                            )}
                            <p className="text-[11px] text-stone-500">{company}</p>
                          </div>
                          <span className="rounded-full border border-stone-300 dark:border-stone-700 bg-secondary px-2.5 py-0.5 text-[10px] font-medium text-foreground whitespace-nowrap">
                            {a.status}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </aside>
        </div>
      </div>
    </>
  );
}
