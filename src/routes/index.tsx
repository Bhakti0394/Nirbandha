import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import {
  ArrowRight,
  BadgeCheck,
  Brain,
  Compass,
  Ear,
  Eye,
  Hand,
  Heart,
  HeartHandshake,
  Keyboard,
  Mic,
  ShieldCheck,
  Building2,
  Accessibility,
  Volume2,
  Subtitles,
  CheckCircle2,
} from "lucide-react";
import { JobSearchBar } from "@/components/job-search-bar";
import { JobCard } from "@/components/job-card";
import { JOBS } from "@/lib/jobs-data";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Ableo — Where Ability Meets Opportunity" },
      {
        name: "description",
        content:
          "Ableo: The disability-first job platform. Built for People with Disabilities (PwD) — screen-reader accessible, voice-controlled, captioned, and designed for every ability. Find jobs that truly accommodate you.",
      },
      { property: "og:title", content: "Ableo — Where Ability Meets Opportunity" },
      {
        property: "og:description",
        content:
          "The job platform built from the ground up for People with Disabilities. Know your accommodations before you apply.",
      },
    ],
  }),
  component: Landing,
});

const QUICK = [
  "Screen reader friendly",
  "Remote accessible",
  "Wheelchair accessible",
  "Software Developer",
  "Captioned meetings",
  "Flexible hours",
];

const DISABILITY_PILLARS = [
  {
    icon: Eye,
    title: "Visual Disabilities",
    body: "Full screen-reader compatibility, keyboard navigation, high contrast modes, and magnification. Every element is semantically labelled.",
    features: ["Screen reader", "Keyboard only", "High contrast", "Large text"],
  },
  {
    icon: Ear,
    title: "Deaf & Hard of Hearing",
    body: "Live captions for spoken interview practice and voice input, sign language interview options, text-based communication, and captioned meeting filters on every job listing.",
    features: ["Live captions", "Visual alerts", "Captioned meetings", "Text-based communication"],
  },
  {
    icon: Hand,
    title: "Motor & Physical",
    body: "Voice-controlled navigation, full keyboard operation, extended click targets, and filters for wheelchair-accessible workplaces.",
    features: ["Voice control", "Large targets", "Keyboard navigation", "Wheelchair filter"],
  },
  {
    icon: Brain,
    title: "Cognitive & Neurodivergent",
    body: "Dyslexia-friendly fonts, reduced-motion mode, simplified layouts, focus mode, and structured content for cognitive accessibility.",
    features: ["Dyslexia font", "Focus mode", "Reduced motion", "Simple layout"],
  },
  {
    icon: Heart,
    title: "Chronic Health & Mental Health",
    body: "Filter for flexible schedules, remote work, mental health support, and employers with health accommodation policies.",
    features: ["Flexible hours", "Remote work", "Health leave", "Wellness support"],
  },
  {
    icon: ShieldCheck,
    title: "Privacy & Consent",
    body: "Your disability information is never shared without explicit consent. No 'disability scores'. You control what employers see.",
    features: ["Consent-first", "No scoring", "Private by default", "You choose"],
  },
];

const HOW_IT_WORKS = [
  {
    step: "1",
    title: "Tell us your access needs",
    desc: "Select your disability type and specific accommodation needs. Upload a resume to auto-extract your skills — our AI never infers disability from your CV.",
  },
  {
    step: "2",
    title: "See your Accessibility Fit",
    desc: "Every job listing shows a transparent Accessibility Fit score based on the employer's stated accommodations vs. your needs. No guesswork.",
  },
  {
    step: "3",
    title: "Apply with confidence",
    desc: "AI-drafted accommodation request letters, accessible application forms, and interview prep with captioned coaching — all built for you.",
  },
];

const MULTIMODAL = [
  {
    icon: Volume2,
    title: "Read Aloud",
    body: "Text-to-speech reads job descriptions, match results, and page contents aloud.",
  },
  {
    icon: Mic,
    title: "Voice Navigation",
    body: "Voice-controlled navigation, keyword search, and form inputs for motor accessibility.",
  },
  {
    icon: Subtitles,
    title: "Live Captions",
    body: "Real-time speech captions for interview practice and voice inputs — essential for Deaf users.",
  },
  {
    icon: Keyboard,
    title: "Keyboard & Switch",
    body: "Every page is operable with a standard keyboard. External switch devices that emulate a keyboard work through the same focus order.",
  },
];

const TRUST = [
  "Screen-reader accessible",
  "Voice navigation",
  "Live captions",
  "Private by default",
];

function Landing() {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const featured = JOBS.slice(0, 3);

  const search = (value: string) => navigate({ to: "/jobs", search: { q: value } });

  return (
    <>
      {/* Hero */}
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

        <div className="relative mx-auto max-w-7xl px-5 pb-14 pt-12 sm:px-8 lg:pb-20 lg:pt-20 xl:pb-24 xl:pt-24">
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
                {TRUST.map((item) => (
                  <li
                    key={item}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#191716]/15 bg-card px-3.5 py-1.5 text-xs font-medium text-foreground sm:text-sm"
                  >
                    <BadgeCheck aria-hidden="true" className="size-3.5 text-[#3D8B6E]" />
                    {item}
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
                  <ArrowRight aria-hidden="true" className="size-4" />
                </Link>
                <Link
                  to="/profile"
                  className="inline-flex min-h-12 items-center gap-2 rounded-full border border-[#191716]/70 bg-card px-5 py-3 text-sm font-semibold text-foreground shadow-[2px_2px_0px_rgba(25,23,22,0.14)] transition-all hover:-translate-y-0.5 hover:bg-secondary active:translate-y-0 sm:text-base"
                >
                  <HeartHandshake aria-hidden="true" className="size-4" />
                  Configure My Access Needs
                </Link>
                <Link
                  to="/employer"
                  className="inline-flex min-h-12 items-center gap-2 rounded-full px-4 py-3 text-sm font-semibold text-stone-700 underline decoration-[#191716]/30 decoration-2 underline-offset-4 transition-colors hover:text-foreground sm:text-base dark:text-stone-300"
                >
                  <Building2 aria-hidden="true" className="size-4" />
                  Post a job
                </Link>
              </div>
            </div>

            {/* Search card */}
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
                  value={q}
                  onChange={setQ}
                  onSubmit={search}
                  id="hero-search"
                  compact
                />
              </div>

              <div className="mt-7 border-t border-border/70 pt-5">
                <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-stone-500">
                  Quick accessibility filters
                </h3>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {QUICK.map((item) => (
                    <li key={item}>
                      <button
                        type="button"
                        onClick={() => search(item)}
                        className="rounded-full border border-stone-300 bg-secondary/50 px-3.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-stone-800 hover:bg-secondary sm:text-sm dark:border-stone-700"
                      >
                        {item}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          {/* Proof strip */}
          <dl className="mt-14 grid grid-cols-2 divide-[#191716]/10 rounded-3xl border border-[#191716]/10 bg-white/70 px-2 py-2 backdrop-blur-sm sm:grid-cols-4 sm:divide-x dark:bg-stone-900/50">
            {[
              { label: "Accessible roles", value: JOBS.length },
              { label: "Employers", value: new Set(JOBS.map((j) => j.company)).size },
              {
                label: "Remote-friendly",
                value: JOBS.filter((j) => j.workMode === "Remote").length,
              },
              {
                label: "Vision ready",
                value: JOBS.filter((j) => j.access.includes("screen_reader")).length,
              },
            ].map((stat) => (
              <div key={stat.label} className="px-4 py-4 text-center sm:px-6 sm:py-5">
                <dd className="font-serif text-3xl font-normal leading-none text-foreground sm:text-4xl">
                  {stat.value}
                </dd>
                <dt className="mt-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-stone-500">
                  {stat.label}
                </dt>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* Disability pillars */}
      <section
        className="mx-auto max-w-7xl px-5 py-16 sm:px-8 sm:py-20 lg:py-24"
        aria-labelledby="disability-heading"
      >
        <div className="mx-auto max-w-3xl text-center">
          <span className="inline-block rounded-full border border-stone-300 bg-card px-4 py-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-stone-600 dark:border-stone-700">
            Disability-First Architecture
          </span>
          <h2
            id="disability-heading"
            className="mt-5 font-serif text-3xl font-normal leading-tight text-foreground sm:text-4xl lg:text-[2.85rem]"
          >
            Every Disability. Every Barrier. Addressed.
          </h2>
          <p className="mt-4 text-base leading-relaxed text-stone-600 sm:text-lg dark:text-stone-400">
            Ableo is built from scratch for blind users, Deaf users, wheelchair users,
            neurodivergent professionals, and anyone with chronic health needs — designing with
            disabled people, not for them.
          </p>
        </div>

        <ul className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {DISABILITY_PILLARS.map((p) => (
            <li
              key={p.title}
              className="flex flex-col rounded-2xl border border-border bg-card p-7 shadow-[0_1px_2px_rgba(25,23,22,0.04)] transition-all hover:-translate-y-0.5 hover:border-[#191716]/30 hover:shadow-[0_16px_40px_-24px_rgba(25,23,22,0.35)]"
            >
              <span className="flex size-12 items-center justify-center rounded-2xl border border-[#191716]/10 bg-[#7BD3C2]/20 text-foreground">
                <p.icon aria-hidden="true" className="size-5" />
              </span>
              <h3 className="mt-5 font-serif text-xl font-normal text-foreground">{p.title}</h3>
              <p className="mt-2.5 flex-1 text-sm leading-relaxed text-stone-600 dark:text-stone-400">
                {p.body}
              </p>
              <div className="mt-6 flex flex-wrap gap-1.5 border-t border-border/60 pt-4">
                {p.features.map((f) => (
                  <span
                    key={f}
                    className="inline-flex items-center gap-1 rounded-full border border-stone-200 bg-secondary/60 px-2.5 py-1 text-[11px] font-medium text-stone-700 dark:border-stone-800 dark:text-stone-300"
                  >
                    <CheckCircle2 aria-hidden="true" className="size-3 text-[#3D8B6E]" />
                    {f}
                  </span>
                ))}
              </div>
            </li>
          ))}
        </ul>
      </section>

      {/* How it works */}
      <section
        className="border-y border-border bg-secondary/30 py-16 sm:py-20"
        aria-labelledby="how-heading"
      >
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">
              How It Works
            </span>
            <h2
              id="how-heading"
              className="mt-4 font-serif text-3xl font-normal leading-tight text-foreground sm:text-4xl"
            >
              Designed for Every Ability
            </h2>
            <p className="mt-4 text-base leading-relaxed text-stone-600 dark:text-stone-400">
              Whether you're blind, Deaf, use mobility equipment, or are neurodivergent — Ableo
              adapts seamlessly at each stage of your search.
            </p>
          </div>

          <ol className="mt-12 grid gap-5 sm:grid-cols-3">
            {HOW_IT_WORKS.map((step) => (
              <li key={step.step} className="rounded-2xl border border-border bg-card p-7">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-serif text-5xl font-normal leading-none text-[#191716]/15 dark:text-white/20">
                    0{step.step}
                  </span>
                  <span className="flex size-9 items-center justify-center rounded-full border border-[#191716] bg-[#7BD3C2] font-serif text-sm font-bold text-[#141817]">
                    {step.step}
                  </span>
                </div>
                <h3 className="mt-5 font-serif text-xl font-normal text-foreground">
                  {step.title}
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-stone-600 dark:text-stone-400">
                  {step.desc}
                </p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Multi-modal access */}
      <section
        className="mx-auto max-w-7xl px-5 py-16 sm:px-8 sm:py-20 lg:py-24"
        aria-labelledby="multimodal-heading"
      >
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">
              Multi-Modal Access
            </span>
            <h2
              id="multimodal-heading"
              className="mt-4 font-serif text-3xl font-normal leading-tight text-foreground sm:text-4xl"
            >
              Use Ableo the way that suits you
            </h2>
            <p className="mt-4 text-base leading-relaxed text-stone-600 sm:text-lg dark:text-stone-400">
              Interact with Ableo using whichever sensory mode suits you best. Every feature is
              fully operable through multiple inputs and outputs.
            </p>
          </div>
          <Link
            to="/career-gps"
            className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border border-[#191716]/70 bg-card px-5 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-secondary"
          >
            <Compass aria-hidden="true" className="size-4" />
            Explore Career GPS
          </Link>
        </div>

        <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {MULTIMODAL.map((p) => (
            <div key={p.title} className="rounded-2xl border border-border bg-card p-6">
              <span className="flex size-11 items-center justify-center rounded-2xl border border-[#191716]/10 bg-[#7BD3C2]/20 text-foreground">
                <p.icon aria-hidden="true" className="size-5" />
              </span>
              <h3 className="mt-5 font-serif text-lg font-normal text-foreground">{p.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-stone-600 dark:text-stone-400">
                {p.body}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Featured jobs */}
      <section
        className="border-t border-border bg-secondary/20 py-16 sm:py-20"
        aria-labelledby="featured-heading"
      >
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">
                Open Roles
              </span>
              <h2
                id="featured-heading"
                className="mt-4 font-serif text-3xl font-normal leading-tight text-foreground sm:text-4xl"
              >
                Featured Accessible Roles
              </h2>
              <p className="mt-3 text-base text-stone-600 dark:text-stone-400">
                Every listing labels its accessibility details as employer-provided.
              </p>
            </div>
            <Link
              to="/jobs"
              search={{ q: "" }}
              className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[#191716]/70 bg-card px-5 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-secondary"
            >
              Browse all {JOBS.length} accessible jobs
              <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
          </div>

          <ul className="grid gap-4">
            {featured.map((job) => (
              <li key={job.id}>
                <JobCard job={job} />
              </li>
            ))}
          </ul>
        </div>
      </section>
    </>
  );
}
