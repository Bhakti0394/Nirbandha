import type { CSSProperties } from "react";
import { Link } from "@tanstack/react-router";
import { AnimatedNumber } from "@/components/animated-number";
import { JOBS } from "@/lib/jobs-data";
import {
  Accessibility,
  ArrowRight,
  BadgeCheck,
  Check,
  Eye,
  Hand,
  Mic,
  Minus,
  X,
} from "lucide-react";

const MODES = [
  {
    icon: Hand,
    title: "Hand",
    body: "Point with one finger, hold to click.",
    tone: "bg-[#E4F3EC] text-[#2F6B58]",
  },
  {
    icon: Eye,
    title: "Eye",
    body: "Look at a button and hold to click.",
    tone: "bg-[#E1EEF6] text-[#3F6EA8]",
  },
  {
    icon: Mic,
    title: "Voice",
    body: "Say a command, such as open job.",
    tone: "bg-[#E4F3EC] text-[#2F6B58]",
  },
];

const PASSPORT_NEEDS = [
  {
    label: "Screen reader",
    tone: "yes" as const,
    note: "Employer statement · Nov 12",
  },
  {
    label: "Captions",
    tone: "yes" as const,
    note: "Confirmed by 2 candidates who applied",
  },
  {
    label: "Step-free access",
    tone: "ask" as const,
    note: "Not stated yet",
  },
  {
    label: "Flexible hours",
    tone: "no" as const,
    note: "Employer statement · Nov 12",
  },
];

const CAPABILITIES = [
  "Source and date on every claim",
  "Screen-reader ready",
  "Captioned meetings",
  "Step-free access",
  "Flexible hours",
  "Candidate confirmations",
  "Private by default",
  "No disability scores",
];

const HERO_FACTS = [
  { label: "Accessible roles", value: JOBS.length },
  { label: "Inclusive employers", value: new Set(JOBS.map((job) => job.company)).size },
  { label: "Remote-friendly", value: JOBS.filter((job) => job.workMode === "Remote").length },
  { label: "Disability scores used", value: 0 },
];

const ROW_TONE = {
  yes: "bg-[#E9F4EE] border-[#CFE7DB] dark:bg-[#17352B] dark:border-[#2F5548]",
  ask: "bg-[#FDF1DA] border-[#F0DDB4] dark:bg-[#3A2E17] dark:border-[#5C4A23]",
  no: "bg-[#FAE9E6] border-[#F0D0C9] dark:bg-[#3A211D] dark:border-[#5A342E]",
};

function PassportRing({ percent }: { percent: number }) {
  const radius = 31;
  const circumference = 2 * Math.PI * radius;

  return (
    <span className="relative flex size-20 shrink-0 items-center justify-center">
      <svg viewBox="0 0 80 80" className="size-20 -rotate-90" aria-hidden="true">
        <circle
          cx="40"
          cy="40"
          r={radius}
          fill="none"
          className="text-[#E8EEE9] dark:text-[#3B3733]"
          stroke="currentColor"
          strokeWidth="4"
        />
        <circle
          cx="40"
          cy="40"
          r={radius}
          fill="none"
          className="nb-ring-draw text-[#3D8B6E]"
          stroke="currentColor"
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference - (circumference * percent) / 100}
          style={
            {
              "--ring-start": circumference,
              "--ring-offset": circumference - (circumference * percent) / 100,
            } as CSSProperties
          }
        />
      </svg>
      <span className="absolute flex flex-col items-center leading-none">
        <span className="text-base font-bold tabular-nums text-foreground">{percent}</span>
        <span className="mt-1 text-[7px] font-medium text-stone-500">skills match</span>
      </span>
    </span>
  );
}

function PassportSample() {
  return (
    <div className="relative">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-4 rounded-[2.25rem] bg-[#7BD3C2]/20 blur-2xl"
      />

      <div className="relative">
        <span className="nb-rise relative z-10 ml-4 inline-flex items-center gap-2 rounded-full bg-[#141817] px-3.5 py-1.5 text-[11px] font-medium text-white">
          <span className="relative flex size-1.5" aria-hidden="true">
            <span className="nb-pulse absolute inline-flex size-full rounded-full bg-[#7BD3C2]" />
            <span className="relative inline-flex size-1.5 rounded-full bg-[#7BD3C2]" />
          </span>
          Employer answered: step-free entrance
        </span>

        <div
          className="nb-rise relative -mt-2 overflow-hidden rounded-2xl border border-[#E5DFD5] bg-white p-5 shadow-[0_30px_60px_-40px_rgba(25,23,22,0.5)] ring-1 ring-[#191716]/5 sm:p-6 dark:border-[#383430] dark:bg-card dark:ring-white/5"
          style={{ animationDelay: "200ms" }}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-br from-[#7BD3C2]/12 to-transparent"
          />
          <div className="relative flex items-center justify-between gap-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500 dark:text-stone-400">
              Accessibility Passport
            </p>
            <span className="rounded-full border border-[#BEE3D6] bg-[#F2FAF6] px-2.5 py-0.5 text-[11px] font-medium text-[#2F6B58] dark:border-[#2F5548] dark:bg-[#1B332B] dark:text-[#8FE0D0]">
              Sample
            </span>
          </div>

          <div className="relative mt-4 flex items-center gap-4">
            <PassportRing percent={67} />
            <div className="min-w-0">
              <h2 className="font-sans text-xl font-bold leading-tight text-foreground sm:text-[1.4rem]">
                Business Analyst
              </h2>
              <p className="mt-1 text-[13px] text-stone-500 dark:text-stone-400">
                BluePeak SaaS · Remote (India)
              </p>
              <p className="mt-0.5 text-[13px] text-stone-600 dark:text-stone-300">
                2 of 4 needs confirmed · 1 unknown
              </p>
            </div>
          </div>

          <ul className="mt-4 space-y-2">
            {PASSPORT_NEEDS.map((need) => (
              <li
                key={need.label}
                className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 ${ROW_TONE[need.tone]}`}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <span
                    className="flex size-5 shrink-0 items-center justify-center rounded-full bg-white/80 dark:bg-white/10"
                    aria-hidden="true"
                  >
                    {need.tone === "yes" ? (
                      <Check className="size-3 text-[#3D8B6E]" strokeWidth={3} />
                    ) : need.tone === "no" ? (
                      <X className="size-3 text-[#B4453A]" strokeWidth={3} />
                    ) : (
                      <Minus className="size-3 text-[#B8892E]" strokeWidth={3} />
                    )}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] font-semibold text-foreground">
                      {need.label}
                    </span>
                    <span className="mt-0.5 block truncate text-[11px] text-stone-500 dark:text-stone-400">
                      {need.note}
                    </span>
                  </span>
                </span>
                {need.tone === "yes" ? (
                  <span className="shrink-0 rounded-full bg-[#1E5F4B] px-2.5 py-0.5 text-[10px] font-semibold text-white">
                    Met
                  </span>
                ) : need.tone === "no" ? (
                  <span className="shrink-0 rounded-full bg-[#C0504D] px-2.5 py-0.5 text-[10px] font-semibold text-white">
                    Not met
                  </span>
                ) : (
                  <span className="shrink-0 rounded-full bg-[#141817] px-2.5 py-0.5 text-[10px] font-semibold text-white">
                    Ask employer
                  </span>
                )}
              </li>
            ))}
          </ul>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-[11px] text-stone-500 dark:text-stone-400">
              <BadgeCheck
                aria-hidden="true"
                className="size-3.5 text-[#3D8B6E] dark:text-[#8FE0D0]"
              />
              Basic checks passed on the application page
            </p>
            <Link
              to="/jobs/$jobId"
              params={{ jobId: "j25" }}
              className="inline-flex items-center gap-1 text-[12px] font-medium text-foreground underline-offset-4 hover:underline"
            >
              View full Passport
              <ArrowRight aria-hidden="true" className="size-3.5" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Landing hero: warm editorial layout with a sample Accessibility Passport and
 * the three hands-free input modes. It follows the light/dark theme.
 */
export function Hero() {
  return (
    <section className="relative isolate overflow-hidden border-b border-border bg-[#F7F3EC] dark:bg-background">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 select-none">
        <div className="nb-float absolute -right-40 -top-52 size-[44rem] rounded-full bg-[#7BD3C2]/25 blur-3xl" />
        <div className="nb-float-soft absolute -left-32 top-24 size-[26rem] rounded-full bg-[#E5B34C]/12 blur-3xl" />
        <div className="absolute -right-24 -top-24 size-[38rem] rounded-full bg-[radial-gradient(circle_at_center,rgba(123,211,194,0.5),transparent_65%)] blur-2xl" />
        <div className="absolute -bottom-40 -left-40 size-[32rem] rounded-full bg-[radial-gradient(circle_at_center,rgba(229,179,76,0.2),transparent_65%)] blur-2xl" />
        <div
          className="absolute inset-0 opacity-30 dark:opacity-0"
          style={{
            backgroundImage:
              "radial-gradient(circle at 1px 1px, rgba(25,23,22,0.16) 1px, transparent 0)",
            backgroundSize: "24px 24px",
            maskImage: "radial-gradient(ellipse 70% 60% at 60% 0%, black, transparent)",
            WebkitMaskImage: "radial-gradient(ellipse 70% 60% at 60% 0%, black, transparent)",
          }}
        />
        <div
          className="absolute inset-0 opacity-[0.035] dark:opacity-[0.05]"
          style={{
            backgroundImage:
              "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='140' height='140'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2'/%3E%3C/filter%3E%3Crect width='140' height='140' filter='url(%23n)'/%3E%3C/svg%3E\")",
          }}
        />
      </div>

      <div className="relative mx-auto max-w-7xl px-5 pb-10 pt-10 sm:px-8 lg:pb-14 lg:pt-12">
        <div className="grid items-start gap-10 lg:grid-cols-[1.1fr_0.9fr] lg:gap-12">
          <div>
            <span className="nb-rise inline-flex items-center gap-2 rounded-full border border-[#191716]/15 bg-white/80 px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-stone-700 shadow-sm backdrop-blur-sm dark:bg-stone-900/70 dark:text-stone-200">
              <Accessibility aria-hidden="true" className="size-3.5 text-[#3D8B6E]" />
              Disability-first hiring
            </span>

            <h1
              className="nb-rise mt-7 font-serif text-[clamp(2.5rem,5.2vw,4rem)] font-normal leading-[1.03] tracking-[-0.03em] text-foreground"
              style={{ animationDelay: "80ms" }}
            >
              Work,{" "}
              <span className="italic text-[#2F7F6B] dark:text-[#8FE0D0]">
                without
                <br />
                <span className="relative inline-block">
                  barriers.
                  <svg
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 -bottom-1 h-[0.11em] w-full text-[#7BD3C2]"
                    viewBox="0 0 220 12"
                    fill="none"
                    preserveAspectRatio="none"
                  >
                    <path
                      className="nb-draw"
                      d="M3 9 C 60 3, 160 3, 217 8"
                      stroke="currentColor"
                      strokeWidth={8}
                      strokeLinecap="round"
                      vectorEffect="non-scaling-stroke"
                    />
                  </svg>
                </span>
              </span>
            </h1>

            <p
              className="nb-rise mt-7 max-w-[30rem] text-[16px] leading-[1.7] text-[#3F3A33] sm:text-[17px] dark:text-stone-300"
              style={{ animationDelay: "160ms" }}
            >
              <strong className="font-semibold text-foreground">Know before you apply.</strong>{" "}
              Every job shows which of your access needs it meets, with the source and the date, so
              you never find out at the interview.
            </p>

            <div
              className="nb-rise mt-7 flex flex-wrap items-center gap-2.5"
              style={{ animationDelay: "220ms" }}
            >
              <Link
                to="/jobs"
                search={{ q: "" }}
                className="group inline-flex min-h-12 items-center gap-2 rounded-full border border-[#191716]/80 bg-[#7BD3C2] px-6 py-3 text-[15px] font-semibold text-[#141817] shadow-[0_12px_24px_-16px_rgba(25,23,22,0.55)] transition-all hover:-translate-y-0.5 hover:bg-[#6ec2b1] hover:shadow-[0_18px_36px_-14px_rgba(61,139,110,0.6)] active:translate-y-0"
              >
                Find accessible jobs
                <ArrowRight
                  aria-hidden="true"
                  className="size-4 transition-transform group-hover:translate-x-1"
                />
              </Link>
              <Link
                to="/profile"
                className="inline-flex min-h-12 items-center gap-2 rounded-full border border-[#191716]/70 bg-white px-6 py-3 text-[15px] font-semibold text-foreground transition-all hover:-translate-y-0.5 hover:bg-secondary active:translate-y-0 dark:border-[#6B645B] dark:bg-secondary"
              >
                Set my access needs
              </Link>
            </div>

            <div className="nb-rise mt-9" style={{ animationDelay: "300ms" }}>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-stone-500 dark:text-stone-400">
                No mouse? Control it your way
              </p>
              <ul className="mt-3 grid grid-cols-3 gap-2.5">
                {MODES.map((mode) => (
                  <li
                    key={mode.title}
                    className="nb-lift group rounded-xl border border-[#EAE3D8] bg-white/85 p-3.5 hover:border-[#B9DCCF] hover:shadow-[0_16px_30px_-24px_rgba(25,23,22,0.45)] dark:border-[#383430] dark:bg-card dark:hover:border-[#3E6A5C]"
                  >
                    <span
                      className={`flex size-8 items-center justify-center rounded-full transition-transform duration-300 group-hover:scale-110 ${mode.tone}`}
                    >
                      <mode.icon aria-hidden="true" className="size-4" />
                    </span>
                    <p className="mt-2.5 text-[13px] font-semibold text-foreground">{mode.title}</p>
                    <p className="mt-1 text-[11px] leading-snug text-stone-500 sm:text-xs dark:text-stone-400">
                      {mode.body}
                    </p>
                  </li>
                ))}
              </ul>
              <p className="mt-2.5 text-[11px] text-stone-500 dark:text-stone-400">
                One mode at a time. Camera is processed on your device.
              </p>
            </div>
          </div>

          <PassportSample />
        </div>

        <dl className="nb-rise mt-10 grid grid-cols-2 gap-y-4 rounded-2xl border border-[#191716]/10 bg-white/60 px-2 py-4 backdrop-blur-sm sm:grid-cols-4 sm:divide-x sm:divide-[#191716]/10 dark:border-[#383430] dark:bg-white/[0.04] dark:sm:divide-[#383430]">
          {HERO_FACTS.map((fact) => (
            <div key={fact.label} className="px-4 text-center sm:px-6">
              <dd className="font-serif text-[1.65rem] font-normal leading-none tabular-nums text-foreground sm:text-[1.9rem]">
                {fact.value === 0 ? "0" : <AnimatedNumber value={fact.value} />}
              </dd>
              <dt className="mt-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-stone-500 dark:text-stone-400">
                {fact.label}
              </dt>
            </div>
          ))}
        </dl>
      </div>

      <div
        aria-hidden="true"
        className="nb-marquee relative overflow-hidden border-t border-[#191716]/10 bg-[#F2ECE2]/70 py-3 [mask-image:linear-gradient(to_right,transparent,black_8%,black_92%,transparent)] dark:bg-white/[0.04]"
      >
        <div className="nb-marquee-track items-center gap-7">
          {[...CAPABILITIES, ...CAPABILITIES].map((item, index) => (
            <span
              key={`${item}-${index}`}
              className="flex items-center gap-7 whitespace-nowrap text-[11px] font-semibold uppercase tracking-[0.16em] text-stone-600 dark:text-stone-300"
            >
              {item}
              <span className="size-1 rounded-full bg-[#3D8B6E]/60" />
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}
