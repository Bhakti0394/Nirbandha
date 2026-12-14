import { useMemo, type CSSProperties } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Accessibility,
  ArrowRight,
  Bookmark,
  Briefcase,
  CalendarClock,
  CalendarOff,
  Captions,
  Check,
  Clock,
  Coffee,
  DoorOpen,
  FileText,
  Footprints,
  Hand,
  Keyboard,
  Laptop,
  ListChecks,
  MessageSquare,
  MonitorPlay,
  ShieldCheck,
  Sparkles,
  Timer,
  UserRound,
  VolumeX,
  Wifi,
  type LucideIcon,
} from "lucide-react";
import { useAppState } from "@/lib/app-state";
import { averageMatch, rankJobs } from "@/lib/matching";
import { accessibilityFit, normalisePrefs } from "@/lib/accessibility";
import { ACCESS_FEATURES, type AccessFeature, type Job } from "@/lib/jobs-data";
import { jobTrust, TRUST_LEVELS } from "@/lib/passport";
import { nextStep } from "@/components/next-step-card";
import { Hero } from "@/components/hero";
import { ACCESSIBILITY_OPEN_EVENT } from "@/lib/voice/events";

export const Route = createFileRoute("/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard — Nirbandha" },
      {
        name: "description",
        content: "Your accessible job dashboard. Where ability meets opportunity.",
      },
    ],
  }),
  component: () => <Dashboard />,
});

const NEED_ICONS: Partial<Record<AccessFeature, LucideIcon>> = {
  screen_reader: MonitorPlay,
  accessible_application: Laptop,
  keyboard_friendly: Keyboard,
  assistive_tech: Wifi,
  sign_interpreter: Hand,
  captions_first: Captions,
  captioned_meetings: Captions,
  text_communication: MessageSquare,
  chat_interviews: MessageSquare,
  step_free_access: Footprints,
  accessible_washrooms: Accessibility,
  accessible_transport: Footprints,
  accessible_workplace: DoorOpen,
  remote_hybrid_option: Laptop,
  plain_language: FileText,
  clear_interview_formats: ListChecks,
  quiet_workspace: VolumeX,
  written_instructions: FileText,
  extended_time_assessments: Timer,
  flexible_hours: Clock,
  remote_days: Laptop,
  rest_breaks: Coffee,
  leave_flexibility: CalendarOff,
  flexible_work: Clock,
  remote_work: Laptop,
  accessible_interview: CalendarClock,
};

const TRUST_STYLES: Record<number, string> = {
  0: "bg-stone-100 text-stone-600 dark:bg-[#2E2B28] dark:text-stone-300",
  1: "bg-[#FDF4E3] text-[#8A6414] dark:bg-[#3A2E17] dark:text-[#E8C57A]",
  2: "bg-[#EDF6F1] text-[#2F6B58] dark:bg-[#1B332B] dark:text-[#A9DCC9]",
  3: "bg-[#E3EEFA] text-[#3F6EA8] dark:bg-[#1C2A3A] dark:text-[#A9C8EE]",
  4: "bg-[#DFF0E6] text-[#2F6B58] dark:bg-[#17352B] dark:text-[#A9DCC9]",
};

const PROOF_CARDS = [
  {
    title: "Evidence, not claims",
    body: "Every status shows its source and date, and candidates who applied can confirm or dispute it.",
  },
  {
    title: "Fair by design",
    body: "The match score never uses disability. Good access needs only change what is shown, never your ranking.",
  },
  {
    title: "Private by default",
    body: "Camera is processed on your device, and you choose what all employers can see.",
  },
];

function Dashboard() {
  const { savedJobs, applications, profile, profileCompletion, allJobs } = useAppState();

  const rankedJobs = useMemo(() => rankJobs(profile, allJobs, 25), [profile, allJobs]);
  const roleCards = rankedJobs.slice(0, 4);
  const avg = averageMatch(profile, allJobs);

  const accessPrefs = profile.accessibilityPreferences || [];
  const needKeys = normalisePrefs(accessPrefs);
  const hasAccessNeeds = needKeys.length > 0;
  const step = nextStep(profile, allJobs, applications, savedJobs);

  const checklist = [
    { label: "Access needs saved", done: hasAccessNeeds },
    { label: "Add your skills", done: profile.skills.length > 0 },
    { label: "Add your experience", done: Boolean(profile.experienceBand) },
  ];

  const savedRoles = savedJobs
    .map((id) => allJobs.find((job) => job.id === id))
    .filter((job): job is Job => Boolean(job))
    .slice(0, 3);

  const recentApplications = applications
    .slice(0, 3)
    .map((application) => ({
      application,
      job: allJobs.find((job) => job.id === application.jobId),
    }))
    .filter((row): row is { application: (typeof applications)[number]; job: Job } =>
      Boolean(row.job),
    );

  return (
    <div className="pb-4">
      <Hero />

      {/* Proof band */}
      <div className="mx-auto max-w-7xl px-5 pt-8 sm:px-8 sm:pt-10">
        <section
          aria-labelledby="proof-heading"
          className="nb-rise relative overflow-hidden bg-[linear-gradient(135deg,#14352E_0%,#0E2A25_100%)] px-6 py-8 sm:px-9 sm:py-9"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-24 -top-32 size-80 rounded-full bg-[#7BD3C2]/10 blur-2xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-16 -top-28 size-72 rounded-full border border-white/10"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-6 -top-10 size-40 rounded-full border border-white/10"
          />
          <p className="relative text-[10px] font-semibold uppercase tracking-[0.2em] text-[#7BD3C2]">
            Why it holds up
          </p>
          <h2
            id="proof-heading"
            className="relative mt-2 max-w-2xl font-serif text-2xl font-normal leading-snug text-white sm:text-[1.75rem]"
          >
            Built so the job proves itself, not the candidate.
          </h2>
          <div className="mt-6 grid gap-2.5 sm:grid-cols-3">
            {PROOF_CARDS.map((card) => (
              <div
                key={card.title}
                className="rounded-lg bg-white/[0.07] p-4 transition-colors hover:bg-white/[0.12]"
              >
                <h3 className="text-xs font-bold text-white">{card.title}</h3>
                <p className="mt-1.5 text-[11px] leading-relaxed text-white/70">{card.body}</p>
              </div>
            ))}
          </div>
        </section>
      </div>

      <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8 sm:py-10">
        {/* Where you stand */}
        <section aria-labelledby="where-heading" className="nb-rise">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#2F7F6B] dark:text-[#8FE0D0]">
                Your overview
              </p>
              <h2
                id="where-heading"
                className="mt-1.5 font-serif text-3xl font-normal tracking-tight text-foreground sm:text-4xl"
              >
                Where you stand
              </h2>
            </div>
            <p className="text-xs text-stone-500">
              Private to you. Nothing is shared with employers unless you choose.
            </p>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              accent="#4E9A7E"
              icon={Accessibility}
              label="Accessibility Fit"
              pill="Self-reported"
              value={`${avg}%`}
              progress={avg}
              to="/profile"
              link={
                hasAccessNeeds ? `Update your ${needKeys.length} needs` : "Set your access needs"
              }
            />
            <StatCard
              accent="#E5B34C"
              icon={UserRound}
              label="Profile Readiness"
              value={`${profileCompletion}%`}
              progress={profileCompletion}
              to="/profile"
              link={profileCompletion < 100 ? "Complete your profile" : "Review your profile"}
            />
            <StatCard
              accent="#4A7FC1"
              icon={Briefcase}
              label="Active Applications"
              value={String(applications.length)}
              to="/applications"
              link="Track applications"
            />
            <StatCard
              accent="#C0504D"
              icon={Bookmark}
              label="Bookmarked Roles"
              value={String(savedJobs.length)}
              to="/saved"
              link="View saved jobs"
            />
          </div>
        </section>

        {/* Access needs + next step */}
        <div className="nb-rise mt-5 grid gap-5 lg:grid-cols-5">
          <section
            aria-labelledby="access-needs-heading"
            className="flex flex-col rounded-2xl border border-[#EDE4D3] bg-[#FBF7EE] p-5 lg:col-span-3 dark:border-[#3A342C] dark:bg-[#211E1A]"
          >
            <div className="flex items-center justify-between gap-3">
              <h2
                id="access-needs-heading"
                className="font-serif text-lg font-normal text-foreground"
              >
                Your access needs
              </h2>
              <Link
                to="/profile"
                className="text-xs font-semibold text-stone-600 underline hover:text-foreground"
              >
                Edit
              </Link>
            </div>

            {hasAccessNeeds ? (
              <ul className="mt-3 flex flex-wrap gap-2">
                {needKeys.slice(0, 6).map((key) => {
                  const Icon = NEED_ICONS[key] ?? Check;
                  return (
                    <li
                      key={key}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#CFE7DB] bg-[#E9F5EF] px-3 py-1.5 text-[11px] font-medium text-[#23543F] dark:border-[#2F5548] dark:bg-[#1B332B] dark:text-[#BFE5D8]"
                    >
                      <Icon
                        className="size-3.5 text-[#3D8B6E] dark:text-[#8FE0D0]"
                        aria-hidden="true"
                      />
                      {ACCESS_FEATURES[key]}
                    </li>
                  );
                })}
                {needKeys.length > 6 && (
                  <li className="inline-flex items-center rounded-full border border-[#D8CDB8] px-3 py-1.5 text-xs text-stone-600">
                    +{needKeys.length - 6} more
                  </li>
                )}
              </ul>
            ) : (
              <div className="mt-3">
                <p className="text-sm text-stone-600 dark:text-stone-300">
                  No access needs set yet. Add them to see how well each role fits you.
                </p>
                <Link
                  to="/profile"
                  className="mt-3 inline-flex min-h-9 items-center rounded-full border border-[#191716] bg-[#7BD3C2] px-4 py-1.5 text-xs font-semibold text-[#141817] shadow-[1px_1px_0px_#141817] transition-all hover:bg-[#6ec2b1]"
                >
                  Set access needs
                </Link>
              </div>
            )}

            <div className="mt-auto flex items-center gap-2 border-t border-[#E4DACA] pt-3 text-[11px] text-stone-500 dark:border-[#3B3733] dark:text-stone-400">
              <ShieldCheck
                className="size-3.5 shrink-0 text-[#3D8B6E] dark:text-[#8FE0D0]"
                aria-hidden="true"
              />
              <span>Private by default — never shared without your permission.</span>
            </div>
          </section>

          <section
            aria-labelledby="next-step-heading"
            className="flex flex-col rounded-2xl border border-[#BEE3D6] bg-[#DDF2EA] p-5 lg:col-span-2 dark:border-[#2A5546] dark:bg-[#17352B]"
          >
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#2F6B58] dark:text-[#8FE0D0]">
              Recommended Next Step
            </p>
            <h2
              id="next-step-heading"
              className="mt-2 font-serif text-2xl font-normal leading-snug text-foreground"
            >
              {step.title}
            </h2>
            <ul className="mt-4 space-y-2">
              {checklist.map((item) => (
                <li key={item.label} className="flex items-center gap-2 text-xs">
                  <span
                    className={
                      item.done
                        ? "flex size-4 items-center justify-center rounded-full bg-[#2F7A62] text-white"
                        : "size-4 rounded-full border border-[#8FBFAF] bg-white/60 dark:border-[#3E6A5C] dark:bg-white/10"
                    }
                    aria-hidden="true"
                  >
                    {item.done && <Check className="size-2.5" strokeWidth={3} />}
                  </span>
                  <span
                    className={item.done ? "text-foreground" : "text-stone-600 dark:text-stone-300"}
                  >
                    {item.label}
                  </span>
                </li>
              ))}
            </ul>
            <div className="mt-auto pt-5">
              {step.to === "/jobs" ? (
                <Link
                  to="/jobs"
                  search={{ q: "" }}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[#1E4B44] px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#173D37] dark:bg-[#7BD3C2] dark:text-[#141817] dark:hover:bg-[#6ec2b1]"
                >
                  {step.cta}
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
              ) : (
                <Link
                  to={step.to}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[#1E4B44] px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#173D37] dark:bg-[#7BD3C2] dark:text-[#141817] dark:hover:bg-[#6ec2b1]"
                >
                  {step.cta}
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
              )}
            </div>
          </section>
        </div>

        <hr className="mt-8 border-t-2 border-[#D6E4F0] dark:border-[#2E3A44]" />

        {/* Roles that fit you */}
        <section aria-labelledby="jobs-heading" className="nb-rise mt-8">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#2F7F6B] dark:text-[#8FE0D0]">
                Matched to your access needs
              </p>
              <h2
                id="jobs-heading"
                className="mt-1.5 font-serif text-2xl font-normal tracking-tight text-foreground sm:text-3xl"
              >
                Roles that fit you
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-[11px] text-stone-600 dark:text-stone-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-[#3F8E72]" aria-hidden="true" />
                Met
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-[#E5B34C]" aria-hidden="true" />
                Unknown
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-[#C0504D]" aria-hidden="true" />
                Not met
              </span>
              <Link
                to="/jobs"
                search={{ q: "" }}
                className="text-xs font-semibold text-stone-700 underline hover:text-foreground dark:text-stone-300"
              >
                View all jobs
              </Link>
            </div>
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {roleCards.map(({ job }, index) => (
              <RoleFitCard key={job.id} job={job} needs={accessPrefs} match={index === 0} />
            ))}
          </div>

          <p className="mt-4 text-[11px] text-stone-500 dark:text-stone-400">
            Each bar segment is one of your five access needs. Unknown is not a “no”.
          </p>
        </section>

        {/* Applications + saved */}
        <div className="nb-rise mt-5 grid gap-5 lg:grid-cols-5">
          <section
            aria-labelledby="recent-apps-heading"
            className="rounded-2xl border border-[#EAE3D8] bg-white p-5 lg:col-span-3 dark:border-[#383430] dark:bg-card"
          >
            <div className="flex items-center justify-between gap-3">
              <h2
                id="recent-apps-heading"
                className="font-serif text-lg font-normal text-foreground"
              >
                Recent applications
              </h2>
              <Link
                to="/applications"
                className="text-[11px] font-semibold text-stone-600 underline hover:text-foreground"
              >
                View all
              </Link>
            </div>

            {recentApplications.length === 0 ? (
              <div className="mt-3 rounded-xl border border-[#D8EBE3] bg-[#EFF8F4] p-4 dark:border-[#2F5548] dark:bg-[#1B332B]">
                <p className="max-w-md text-xs leading-relaxed text-stone-600 dark:text-stone-300">
                  No applications yet. Your first one will appear here with its accommodation
                  status.
                </p>
                <Link
                  to="/jobs"
                  search={{ q: "" }}
                  className="mt-3 inline-flex min-h-9 items-center gap-1.5 rounded-full bg-[#191716] px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#2c2927] dark:bg-[#F5F2EB] dark:text-[#141817] dark:hover:bg-white"
                >
                  Browse jobs
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
              </div>
            ) : (
              <ul className="mt-3 divide-y divide-[#F0EAE0] dark:divide-[#332F29]">
                {recentApplications.map(({ application, job }) => (
                  <li key={job.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <Link
                        to="/jobs/$jobId"
                        params={{ jobId: job.id }}
                        className="block truncate text-xs font-semibold text-foreground hover:underline"
                      >
                        {job.title}
                      </Link>
                      <p className="truncate text-[11px] text-stone-500">{job.company}</p>
                    </div>
                    <span className="shrink-0 rounded-full border border-[#CFE7DB] bg-[#EFF8F4] px-2 py-0.5 text-[10px] font-medium text-[#2F6B58] dark:border-[#2F5548] dark:bg-[#1B332B] dark:text-[#A9DCC9]">
                      {application.status}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section
            aria-labelledby="saved-heading"
            className="rounded-2xl border border-[#EAE3D8] bg-white p-5 lg:col-span-2 dark:border-[#383430] dark:bg-card"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 id="saved-heading" className="font-serif text-lg font-normal text-foreground">
                Saved jobs
              </h2>
              <Link
                to="/saved"
                className="text-[11px] font-semibold text-stone-600 underline hover:text-foreground"
              >
                View all ({savedJobs.length})
              </Link>
            </div>

            {savedRoles.length === 0 ? (
              <p className="mt-3 text-xs text-stone-600 dark:text-stone-300">No saved jobs yet.</p>
            ) : (
              <ul className="mt-3 divide-y divide-[#F0EAE0] dark:divide-[#332F29]">
                {savedRoles.map((job) => (
                  <li key={job.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <Link
                        to="/jobs/$jobId"
                        params={{ jobId: job.id }}
                        className="block truncate text-xs font-semibold text-foreground hover:underline"
                      >
                        {job.title}
                      </Link>
                      <p className="truncate text-[11px] text-stone-500">
                        {job.company} · {job.workMode}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full border border-[#CFE7DB] bg-[#EFF8F4] px-2 py-0.5 text-[10px] font-medium text-[#2F6B58] dark:border-[#2F5548] dark:bg-[#1B332B] dark:text-[#A9DCC9]">
                      Open
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <button
          type="button"
          onClick={() => window.dispatchEvent(new Event(ACCESSIBILITY_OPEN_EVENT))}
          className="mt-6 inline-flex items-center gap-1.5 text-[11px] font-medium text-stone-600 underline-offset-2 hover:text-foreground hover:underline dark:text-stone-400"
        >
          <Sparkles className="size-3.5 text-[#3D8B6E] dark:text-[#8FE0D0]" aria-hidden="true" />
          Accessibility settings
        </button>
      </div>
    </div>
  );
}

function StatCard({
  accent,
  icon: Icon,
  label,
  pill,
  value,
  progress,
  to,
  link,
}: {
  accent: string;
  icon: LucideIcon;
  label: string;
  pill?: string;
  value: string;
  progress?: number;
  to: "/profile" | "/applications" | "/saved";
  link: string;
}) {
  return (
    <div
      className="nb-lift flex flex-col rounded-2xl border border-[#EAE3D8] bg-white p-5 hover:shadow-[0_20px_40px_-30px_rgba(25,23,22,0.45)] dark:border-[#383430] dark:bg-card dark:hover:border-[#4A443E]"
      style={{ borderTop: `4px solid ${accent}` }}
    >
      <div className="flex items-start justify-between gap-2">
        <span
          className="flex size-7 items-center justify-center rounded-full border"
          style={{ borderColor: accent, color: accent, backgroundColor: `${accent}14` }}
        >
          <Icon className="size-3.5" aria-hidden="true" />
        </span>
        {pill && (
          <span className="rounded-full bg-[#DDF2EA] px-2 py-0.5 text-[10px] font-medium text-[#2F6B58]">
            {pill}
          </span>
        )}
      </div>
      <p className="mt-3 text-[10px] font-semibold uppercase tracking-wider text-stone-500">
        {label}
      </p>
      <p className="mt-1 font-serif text-4xl font-normal leading-none tabular-nums text-foreground">
        {value}
      </p>
      <div className="mt-4 h-1 w-full overflow-hidden rounded-full bg-[#EFE9DF] dark:bg-[#332F29]">
        <div
          className="nb-fill h-full rounded-full"
          style={{
            width: `${Math.max(0, Math.min(100, progress ?? 0))}%`,
            backgroundColor: accent,
          }}
        />
      </div>
      <Link
        to={to}
        className="mt-3 inline-flex items-center gap-1 text-[11px] text-stone-600 hover:text-foreground dark:text-stone-400"
      >
        {link}
      </Link>
    </div>
  );
}

function RoleFitCard({ job, needs, match }: { job: Job; needs: string[]; match?: boolean }) {
  const fit = accessibilityFit(needs, job);
  const trust = jobTrust(job);
  const met = fit.availableCount;
  const unknown = fit.unknownCount;
  const notMet = fit.notMetCount;

  const segments: ("met" | "unknown" | "notmet" | "empty")[] = [
    ...Array<"met">(met).fill("met"),
    ...Array<"unknown">(unknown).fill("unknown"),
    ...Array<"notmet">(notMet).fill("notmet"),
  ].slice(0, 5);
  while (segments.length < 5) segments.push("empty");

  const colour = {
    met: "#3F8E72",
    unknown: "#E5B34C",
    notmet: "#C0504D",
    empty: "#E7E1D6",
  } as const;

  return (
    <article
      className={`nb-lift flex flex-col rounded-2xl bg-white p-5 hover:shadow-[0_24px_44px_-32px_rgba(25,23,22,0.45)] dark:bg-card ${
        match
          ? "border border-[#8FD3C2] shadow-[0_1px_0_#8FD3C2,0_18px_40px_-30px_rgba(25,23,22,0.4)] dark:border-[#3E6A5C] dark:shadow-none dark:hover:border-[#4E8A78]"
          : "border border-[#EAE3D8] hover:border-[#B9DCCF] dark:border-[#383430] dark:hover:border-[#4A443E]"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {match && (
            <span className="mb-1.5 inline-flex rounded-full border border-[#BEE3D6] bg-[#EDF6F1] px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.12em] text-[#2F6B58] dark:border-[#2F5548] dark:bg-[#1B332B] dark:text-[#8FE0D0]">
              Match
            </span>
          )}
          <h3 className="font-serif text-lg font-normal leading-snug text-foreground">
            <Link
              to="/jobs/$jobId"
              params={{ jobId: job.id }}
              className="hover:underline focus-visible:ring-2 focus-visible:ring-ring"
            >
              {job.title}
            </Link>
          </h3>
        </div>
        <span
          className={`shrink-0 rounded-full px-2 py-0.5 text-[9px] font-medium ${TRUST_STYLES[trust.level]}`}
        >
          {TRUST_LEVELS[trust.level].short}
        </span>
      </div>

      <p className="mt-1 text-[11px] text-stone-500 dark:text-stone-400">
        {job.company} · {job.city}
      </p>

      <p className="mt-3 text-[11px]">
        <span className="font-semibold" style={{ color: colour.met }}>
          {met} met
        </span>
        <span className="mx-1 text-stone-400">·</span>
        <span className="font-semibold" style={{ color: "#B8892E" }}>
          {unknown} unknown
        </span>
        {notMet > 0 && (
          <>
            <span className="mx-1 text-stone-400">·</span>
            <span className="font-semibold" style={{ color: colour.notmet }}>
              {notMet} not met
            </span>
          </>
        )}
      </p>

      <div className="mt-2 flex gap-1" aria-hidden="true">
        {segments.map((segment, index) => (
          <span
            key={index}
            className="nb-fill h-1.5 flex-1 rounded-full"
            style={
              {
                backgroundColor: colour[segment],
                animationDelay: `${index * 70}ms`,
              } as CSSProperties
            }
          />
        ))}
      </div>

      <div className="mt-auto flex flex-wrap items-center gap-2 pt-5">
        <Link
          to="/jobs/$jobId"
          params={{ jobId: job.id }}
          aria-label={`View job: ${job.title} at ${job.company}`}
          className="inline-flex min-h-9 items-center rounded-full bg-[#191716] px-4 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-[#2c2927] dark:bg-[#F5F2EB] dark:text-[#141817] dark:hover:bg-white"
        >
          View job
        </Link>
        <Link
          to="/jobs/$jobId"
          params={{ jobId: job.id }}
          aria-label={`Ask the employer about access for ${job.title}`}
          className="inline-flex min-h-9 items-center rounded-full border border-[#BFB6A8] bg-white px-4 py-1.5 text-[11px] font-semibold text-foreground transition-colors hover:bg-secondary dark:border-[#6B645B] dark:bg-transparent"
        >
          Ask employer
        </Link>
      </div>
    </article>
  );
}
