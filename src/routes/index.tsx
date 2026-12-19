import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight,
  Brain,
  Ear,
  Eye,
  Hand,
  Heart,
  Keyboard,
  Mic,
  ShieldCheck,
  Volume2,
  Subtitles,
  CheckCircle2,
} from "lucide-react";
import { JobCard } from "@/components/job-card";
import { Hero } from "@/components/hero";
import { HandsFreeShowcase } from "@/components/hands-free-showcase";
import { Reveal } from "@/components/reveal";
import { ThreeStepStrip } from "@/components/three-step-strip";
import { NeedsFirstRun } from "@/components/needs-first-run";
import { JOBS } from "@/lib/jobs-data";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Nirbandha — Work, without barriers." },
      {
        name: "description",
        content:
          "Nirbandha: Work, without barriers. Know before you apply. Check each job's Accessibility Passport, ask the employer, and apply with the accommodations you need.",
      },
      { property: "og:title", content: "Nirbandha — Work, without barriers." },
      {
        property: "og:description",
        content:
          "The job platform built from the ground up for People with Disabilities. Know your accommodations before you apply.",
      },
    ],
  }),
  component: Landing,
});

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

function Landing() {
  const featured = JOBS.slice(0, 3);

  return (
    <>
      <Hero />

      <NeedsFirstRun />

      <div className="mx-auto w-full max-w-7xl px-5 pt-6 sm:px-8">
        <ThreeStepStrip />
      </div>

      {/* Hands-free showcase */}
      <HandsFreeShowcase />

      {/* Disability pillars */}
      <section
        className="mx-auto max-w-7xl px-5 py-16 sm:px-8 sm:py-20 lg:py-24"
        aria-labelledby="disability-heading"
      >
        <Reveal>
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
              Nirbandha is built from scratch for blind users, Deaf users, wheelchair users,
              neurodivergent professionals, and anyone with chronic health needs — designing with
              disabled people, not for them.
            </p>
          </div>
        </Reveal>

        <ul className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {DISABILITY_PILLARS.map((p) => (
            <li
              key={p.title}
              className="nb-lift group flex flex-col rounded-2xl border border-border bg-card p-7 shadow-[0_1px_2px_rgba(25,23,22,0.04)] hover:border-[#191716]/30 hover:shadow-[0_16px_40px_-24px_rgba(25,23,22,0.35)]"
            >
              <span className="flex size-12 items-center justify-center rounded-2xl border border-[#191716]/10 bg-[#7BD3C2]/20 text-foreground transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-110">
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
          <div className="grid gap-5 lg:grid-cols-[1fr_0.9fr] lg:items-end">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-stone-300 bg-card px-3.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-stone-600 dark:border-stone-700 dark:text-stone-300">
                How it works
              </span>
              <h2
                id="how-heading"
                className="mt-4 font-serif text-3xl font-normal leading-tight text-foreground sm:text-4xl"
              >
                Designed for every ability
              </h2>
            </div>
            <p className="max-w-xl text-sm leading-relaxed text-stone-600 sm:text-base lg:justify-self-end dark:text-stone-400">
              Whether you're blind, Deaf, use mobility equipment, or are neurodivergent — Nirbandha
              adapts at each stage of your search.
            </p>
          </div>

          <ol className="mt-10 grid gap-5 sm:grid-cols-3">
            {HOW_IT_WORKS.map((step) => (
              <li
                key={step.step}
                className="nb-lift group relative overflow-hidden rounded-2xl border border-border bg-card p-7 hover:border-[#191716]/30 hover:shadow-[0_18px_44px_-28px_rgba(25,23,22,0.4)]"
              >
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-1 -top-4 font-serif text-[5.5rem] leading-none text-[#191716]/[0.06] dark:text-white/[0.06]"
                >
                  0{step.step}
                </span>
                <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#2F7F6B] dark:text-[#8FE0D0]">
                  Step 0{step.step}
                </p>
                <h3 className="mt-3 font-serif text-xl font-normal text-foreground">
                  {step.title}
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-stone-600 dark:text-stone-400">
                  {step.desc}
                </p>
                <span
                  aria-hidden="true"
                  className="mt-6 block h-px w-full bg-gradient-to-r from-[#7BD3C2]/70 to-transparent"
                />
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
              Use Nirbandha the way that suits you
            </h2>
            <p className="mt-4 text-base leading-relaxed text-stone-600 sm:text-lg dark:text-stone-400">
              Interact with Nirbandha using whichever sensory mode suits you best. Every feature is
              fully operable through multiple inputs and outputs.
            </p>
          </div>
        </div>

        <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {MULTIMODAL.map((p) => (
            <div key={p.title} className="nb-lift rounded-2xl border border-border bg-card p-6">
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

          <Reveal delay={120}>
            <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {featured.map((job) => (
                <li key={job.id}>
                  <JobCard job={job} />
                </li>
              ))}
            </ul>
          </Reveal>
        </div>
      </section>
    </>
  );
}
