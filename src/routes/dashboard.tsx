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
    lineSpacing,
    setLineSpacing,
    reducedDistraction,
    setReducedDistraction,
    motion,
    setMotion,
    liveCaptions,
    setLiveCaptions,
    readingRuler,
    setReadingRuler,
    theme,
    toggleTheme,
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
      <section className="relative overflow-hidden border-b border-border bg-[#F7F3EC] dark:bg-background">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 select-none">
          <div className="absolute -right-40 -top-52 size-[44rem] rounded-full bg-[#7BD3C2]/25 blur-3xl" />
          <div className="absolute -left-32 top-24 size-[26rem] rounded-full bg-[#E5B34C]/10 blur-3xl" />
          <svg
            className="absolute inset-x-0 bottom-0 h-40 w-full text-[#191716]/25 dark:text-white/10"
            viewBox="0 0 1600 200"
            fill="none"
            preserveAspectRatio="none"
          >
            <path
              d="M0 150 C 320 120, 520 180, 820 155 C 1120 130, 1340 175, 1600 150"
              stroke="currentColor"
              strokeWidth="1.5"
            />
            <path
              d="M0 172 C 340 150, 600 196, 900 172 C 1180 150, 1400 190, 1600 168"
              stroke="currentColor"
              strokeWidth="1"
            />
            <path
              d="M0 190 C 380 176, 660 206, 980 186 C 1240 170, 1440 200, 1600 186"
              stroke="currentColor"
              strokeWidth="0.75"
              strokeDasharray="4 5"
            />
          </svg>
        </div>

        <div className="relative mx-auto max-w-7xl px-5 pb-14 pt-12 sm:px-8 lg:pb-20 lg:pt-16">
          <div className="grid items-center gap-10 lg:grid-cols-[1.02fr_0.98fr] lg:gap-16">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-[#191716]/20 bg-white/80 px-4 py-1.5 text-xs font-semibold tracking-wide text-stone-700 backdrop-blur-sm sm:text-sm dark:bg-stone-900/70 dark:text-stone-200">
                <Accessibility aria-hidden="true" className="size-4" />
                Built for People with Disabilities • Team Arka
              </span>

              <h1 className="mt-6 font-serif text-[2.6rem] font-normal leading-[1.02] tracking-tight text-foreground sm:text-[3.4rem] lg:text-[4.1rem] xl:text-[4.5rem]">
                A career roadmap
                <br />
                for{" "}
                <span className="relative inline-block italic">
                  everyone
                  <svg
                    aria-hidden="true"
                    className="absolute -bottom-1 left-0 w-full"
                    height="10"
                    viewBox="0 0 200 12"
                    preserveAspectRatio="none"
                  >
                    <path
                      d="M3 8 C 50 2, 150 2, 197 6"
                      fill="none"
                      stroke="#7BD3C2"
                      strokeWidth="6"
                      strokeLinecap="round"
                    />
                  </svg>
                </span>
                .
              </h1>

              <p className="mt-6 max-w-xl text-base leading-relaxed text-stone-700 sm:text-lg dark:text-stone-300">
                Your career is a journey. Take it with confidence. Ableo matches your skills to
                employers that state their disability accommodations — transparently and with zero
                guesswork.
              </p>

              <ul className="mt-6 flex flex-wrap gap-2">
                {DEFAULT_HERO_BADGES.map((badge) => (
                  <li
                    key={badge}
                    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[#191716]/15 bg-card px-3.5 py-1.5 text-xs font-medium text-foreground sm:text-sm"
                  >
                    <CheckCircle2 className="size-3.5 text-[#3D8B6E]" aria-hidden="true" />
                    {badge}
                  </li>
                ))}
              </ul>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link
                  to="/jobs"
                  search={{ q: "" }}
                  className="inline-flex min-h-12 items-center gap-2 rounded-full border border-[#191716] bg-[#7BD3C2] px-6 py-3 text-sm font-semibold text-[#141817] shadow-[3px_3px_0px_#191817] transition-all hover:-translate-y-0.5 hover:bg-[#6ec2b1] active:translate-y-0 sm:text-base"
                >
                  Find Accessible Jobs
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
                <Link
                  to="/profile"
                  className="inline-flex min-h-12 items-center gap-2 rounded-full border border-[#191716]/70 bg-card px-5 py-3 text-sm font-semibold text-foreground shadow-[2px_2px_0px_rgba(25,23,22,0.14)] transition-all hover:-translate-y-0.5 hover:bg-secondary active:translate-y-0 sm:text-base"
                >
                  <Accessibility
                    className="size-4 text-stone-700 dark:text-stone-300"
                    aria-hidden="true"
                  />
                  Configure My Access Needs
                </Link>
                <Link
                  to="/employer"
                  className="inline-flex min-h-12 items-center gap-2 rounded-full px-4 py-3 text-sm font-semibold text-stone-700 underline decoration-[#191716]/30 decoration-2 underline-offset-4 transition-colors hover:text-foreground sm:text-base dark:text-stone-300"
                >
                  <Building2
                    className="size-4 text-stone-700 dark:text-stone-300"
                    aria-hidden="true"
                  />
                  Post a job
                </Link>
              </div>
            </div>

            {/* Right: quick search card */}
            <div className="rounded-[1.75rem] border border-[#191716]/12 bg-card p-6 shadow-[0_24px_60px_-32px_rgba(25,23,22,0.45)] sm:p-8">
              <div className="flex items-start gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl border border-[#191716]/15 bg-[#7BD3C2]/30 text-foreground">
                  <Mic aria-hidden="true" className="size-5" />
                </span>
                <div>
                  <h2 className="font-serif text-xl font-normal leading-snug text-foreground sm:text-2xl">
                    Search by typing, voice, or screen reader
                  </h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-stone-600 dark:text-stone-400">
                    Job title, accommodation (screen reader, captions, wheelchair), or city.
                  </p>
                </div>
              </div>

              <div className="mt-6">
                <JobSearchBar
                  value={searchQuery}
                  onChange={setSearchQuery}
                  onSubmit={(value) => navigate({ to: "/jobs", search: { q: value } })}
                  id="dashboard-search"
                  compact
                />
              </div>

              <div className="mt-7 border-t border-border/70 pt-5">
                <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-stone-500">
                  Quick accessibility filters
                </h3>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {HERO_FILTERS.map((filter) => (
                    <li key={filter.id}>
                      <button
                        type="button"
                        onClick={() =>
                          setActiveFilter(activeFilter === filter.id ? "all" : filter.id)
                        }
                        aria-pressed={activeFilter === filter.id}
                        className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors sm:text-sm ${
                          activeFilter === filter.id
                            ? "border-[#191716] bg-[#7BD3C2] font-semibold text-[#141817]"
                            : "border-stone-300 bg-secondary/50 text-foreground hover:border-stone-800 hover:bg-secondary dark:border-stone-700"
                        }`}
                      >
                        {filter.label}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-5 py-10 sm:px-8 sm:py-12">
        {/* Clean Editorial Stats Strip */}
        <div className="mb-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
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
                <p className="font-serif text-4xl font-normal text-foreground">{avg}%</p>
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
              <p className="mt-2 font-serif text-4xl font-normal text-foreground">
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
              <p className="mt-2 font-serif text-4xl font-normal text-foreground">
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
              <p className="mt-2 font-serif text-4xl font-normal text-foreground">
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
          className="mb-10 rounded-[1.5rem] border border-border bg-card p-5 shadow-[0_1px_2px_rgba(25,23,22,0.04)] transition-colors sm:p-7"
        >
          <div className="flex flex-col gap-3 border-b border-border pb-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <div className="flex size-11 shrink-0 items-center justify-center rounded-2xl border border-[#191716]/10 bg-[#7BD3C2]/25 text-foreground">
                <Accessibility className="size-5" aria-hidden="true" />
              </div>
              <div>
                <h2
                  id="adaptive-workspace-heading"
                  className="font-serif text-xl font-normal leading-tight text-foreground sm:text-2xl"
                >
                  Adaptive Workspace &amp; Assistive Controls
                </h2>
                <p className="mt-1 text-xs text-stone-600 sm:text-sm dark:text-stone-400">
                  Pick an assistive profile in one click, then fine-tune text, colour and reading
                  aids. Your choices save automatically.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <AccessibilitySheetTrigger />
            </div>
          </div>

          {/* Assistive profiles */}
          <div className="mt-5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-stone-500">
              Assistive profile
            </p>
            <div
              role="group"
              aria-label="Assistive profiles"
              className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5"
            >
              {[
                {
                  id: "custom" as const,
                  label: "Default",
                  hint: "No extra changes",
                  icon: Sparkles,
                },
                {
                  id: "blind" as const,
                  label: "Screen Reader",
                  hint: "High contrast, big text",
                  icon: Eye,
                },
                {
                  id: "motor" as const,
                  label: "Motor Support",
                  hint: "Voice first, big targets",
                  icon: Hand,
                },
                {
                  id: "deaf" as const,
                  label: "Deaf / HoH",
                  hint: "Live captions on",
                  icon: Ear,
                },
                {
                  id: "cognitive" as const,
                  label: "Cognitive Focus",
                  hint: "Calm, easy reading",
                  icon: Brain,
                },
              ].map((p) => {
                const Icon = p.icon;
                const isActive = activePreset === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => applyPreset(p.id)}
                    aria-pressed={isActive}
                    className={`flex flex-col items-start gap-1.5 rounded-2xl border p-3 text-left transition-all ${
                      isActive
                        ? "border-[#191716] bg-[#7BD3C2]/25 shadow-[2px_2px_0_rgba(25,23,22,0.18)] dark:border-[#7BD3C2]"
                        : "border-border bg-background hover:border-[#191716]/40 hover:bg-secondary/60"
                    }`}
                  >
                    <span className="flex w-full items-center justify-between gap-2">
                      <Icon className="size-4 text-foreground" aria-hidden="true" />
                      {isActive && (
                        <CheckCircle2 className="size-4 text-[#3D8B6E]" aria-hidden="true" />
                      )}
                    </span>
                    <span className="text-xs font-semibold leading-tight text-foreground">
                      {p.label}
                    </span>
                    <span className="text-[11px] leading-snug text-stone-600 dark:text-stone-400">
                      {p.hint}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Fine-tune controls */}
          <div className="mt-6 grid gap-4 lg:grid-cols-[1fr_1fr_1.1fr]">
            {/* Text size */}
            <div className="rounded-2xl border border-border bg-background p-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-stone-500">
                Text size
              </p>
              <div
                role="group"
                aria-label="Text size"
                className="mt-2 flex gap-1 rounded-xl border border-border bg-secondary/40 p-1"
              >
                {[
                  { value: "medium" as const, label: "Normal" },
                  { value: "large" as const, label: "Large" },
                  { value: "x-large" as const, label: "Extra large" },
                ].map((option) => {
                  const on = fontSize === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setFontSize(option.value)}
                      aria-pressed={on}
                      className={`min-h-9 flex-1 rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors ${
                        on
                          ? "bg-[#7BD3C2] text-[#141817]"
                          : "text-stone-600 hover:bg-card hover:text-foreground dark:text-stone-400"
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-[11px] leading-snug text-stone-600 dark:text-stone-400">
                Changes every page, not only this one.
              </p>
            </div>

            {/* Line spacing */}
            <div className="rounded-2xl border border-border bg-background p-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-stone-500">
                Line spacing
              </p>
              <div
                role="group"
                aria-label="Line spacing"
                className="mt-2 flex gap-1 rounded-xl border border-border bg-secondary/40 p-1"
              >
                {[
                  { value: "normal" as const, label: "1x" },
                  { value: "relaxed" as const, label: "1.8x" },
                  { value: "loose" as const, label: "2.2x" },
                ].map((option) => {
                  const on = lineSpacing === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setLineSpacing(option.value)}
                      aria-pressed={on}
                      className={`min-h-9 flex-1 rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors ${
                        on
                          ? "bg-[#7BD3C2] text-[#141817]"
                          : "text-stone-600 hover:bg-card hover:text-foreground dark:text-stone-400"
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-[11px] leading-snug text-stone-600 dark:text-stone-400">
                More space between lines helps track text.
              </p>
            </div>

            {/* Live preview */}
            <div className="rounded-2xl border border-[#191716]/15 bg-[#7BD3C2]/10 p-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-stone-500">
                Preview
              </p>
              <p
                className="mt-2 font-serif text-foreground"
                style={{
                  fontSize:
                    fontSize === "x-large" ? "1.35rem" : fontSize === "large" ? "1.1rem" : "0.9rem",
                  lineHeight:
                    lineSpacing === "loose" ? 2.2 : lineSpacing === "relaxed" ? 1.85 : 1.6,
                }}
              >
                Ableo shows every accommodation before you apply.
              </p>
              <p className="mt-2 text-[11px] text-stone-600 dark:text-stone-400">
                This sample follows your choices at once.
              </p>
            </div>
          </div>

          {/* Display and reading toggles */}
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {[
              {
                label: "High contrast",
                hint: "Black text surfaces",
                on: highContrast,
                onClick: () => setHighContrast(!highContrast),
              },
              {
                label: "Dark mode",
                hint: "Soft dark palette",
                on: theme === "dark" || highContrast,
                onClick: () => toggleTheme(),
              },
              {
                label: "Dyslexia font",
                hint: "Rounder, wider letters",
                on: dyslexiaFont,
                onClick: () => setDyslexiaFont(!dyslexiaFont),
              },
              {
                label: "Reading ruler",
                hint: "Follows the pointer",
                on: readingRuler,
                onClick: () => setReadingRuler(!readingRuler),
              },
              {
                label: "Live captions",
                hint: "Text for spoken audio",
                on: liveCaptions,
                onClick: () => setLiveCaptions(!liveCaptions),
              },
              {
                label: "Reduced motion",
                hint: "No moving animation",
                on: motion === "reduced",
                onClick: () => setMotion(motion === "reduced" ? "normal" : "reduced"),
              },
              {
                label: "Distraction-free",
                hint: "Quieter background",
                on: reducedDistraction,
                onClick: () => setReducedDistraction(!reducedDistraction),
              },
            ].map((tool) => (
              <button
                key={tool.label}
                type="button"
                onClick={tool.onClick}
                aria-pressed={tool.on}
                className={`relative rounded-2xl border p-3 text-left transition-all ${
                  tool.on
                    ? "border-[#191716] bg-[#7BD3C2]/25 dark:border-[#7BD3C2]"
                    : "border-border bg-background hover:border-[#191716]/40 hover:bg-secondary/60"
                }`}
              >
                <span className="flex items-start justify-between gap-2">
                  <span className="text-xs font-semibold leading-tight text-foreground">
                    {tool.label}
                  </span>
                  <span
                    aria-hidden="true"
                    className={`mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border ${
                      tool.on
                        ? "border-[#191716] bg-[#191716] text-white"
                        : "border-stone-400 bg-transparent"
                    }`}
                  >
                    {tool.on ? "✓" : ""}
                  </span>
                </span>
                <span className="mt-1 block text-[11px] leading-snug text-stone-600 dark:text-stone-400">
                  {tool.hint}
                </span>
              </button>
            ))}
          </div>

          {/* Hands-free shortcuts stay separate from the display settings */}
          <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-border pt-4">
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-stone-500">
              Hands-free shortcuts
            </span>
            <button
              type="button"
              onClick={() => setEyeTrackingEnabled(!eyeTrackingConfig.enabled)}
              aria-pressed={eyeTrackingConfig.enabled}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                eyeTrackingConfig.enabled
                  ? "border-[#191716] bg-[#7BD3C2] text-[#141817]"
                  : "border-border bg-secondary/40 text-stone-600 hover:text-foreground dark:text-stone-400"
              }`}
            >
              Eye Tracking
            </button>
            <button
              type="button"
              onClick={() => setVoiceAssistantOpen(true)}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border bg-secondary/40 px-3 py-1.5 text-xs font-semibold text-stone-600 transition-colors hover:text-foreground dark:text-stone-400"
            >
              <Mic className="size-3 text-brand" aria-hidden="true" />
              Voice Navigation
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
                <h2 id="jobs-heading" className="font-serif text-3xl font-normal text-foreground">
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
