import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import {
  Accessibility,
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  ChevronLeft,
  CircleHelp,
  FileText,
  LayoutList,
  MessageCircleQuestion,
  Volume2,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { getJob, jobSourceTag, type AccessFeature, type Job } from "@/lib/jobs-data";
import { getPublicJob } from "@/lib/jobs.functions";
import { useAppState } from "@/lib/app-state";
import { AccessibleJobView } from "@/components/accessible-job-view";
import { NeedsEditorDialog } from "@/components/needs-picker";
import { QuestionsSection } from "@/components/job-detail/questions-section";
import { AccessibilityDetails } from "@/components/job-detail/accessibility-details";
import { PrepareToApply, SkillsMatchCard } from "@/components/job-detail/prepare-apply";
import { JobPassportCard } from "@/components/job-detail/passport-card";
import { useJobAccess } from "@/components/job-detail/use-job-access";
import { buildPassport, formatPassportDate } from "@/lib/passport";
import { sortJobs } from "@/lib/search";
import { normalisePrefs } from "@/lib/prefs";
import { companyInitials, fitRingValue, monogramTint } from "@/lib/job-card-view";
import { verdictInfo, type VerdictTone } from "@/lib/job-detail-view";
import { useTextToSpeech } from "@/lib/speech";
import { jobSpeechScript } from "@/lib/job-speech";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/jobs/$jobId")({
  loader: async ({ params }) => {
    const staticJob = getJob(params.jobId);
    if (staticJob) return { job: staticJob };
    try {
      const result = await getPublicJob({ data: { jobId: params.jobId } });
      return result.ok && result.job ? { job: result.job } : null;
    } catch {
      return null;
    }
  },
  head: ({ loaderData }) => {
    if (!loaderData) {
      return {
        meta: [{ title: "Job unavailable — Nirbandha" }, { name: "robots", content: "noindex" }],
      };
    }
    const { job } = loaderData;
    const title = `${job.title} at ${job.company} — Nirbandha`;
    const description = `${job.workMode} • ${job.city} • ${job.experience}. Accessibility details ${job.accessSource.toLowerCase()}.`;
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
      ],
    };
  },
  component: JobDetails,
});

const VERDICT_TONE: Record<VerdictTone, { box: string; icon: string; Icon: typeof CircleHelp }> = {
  met: {
    box: "border-brand/40 bg-brand-soft",
    icon: "text-brand",
    Icon: CheckCircle2,
  },
  unknown: {
    box: "border-warning/60 bg-warning/15",
    icon: "text-foreground",
    Icon: CircleHelp,
  },
  not_met: {
    box: "border-destructive/50 bg-destructive/10",
    icon: "text-destructive",
    Icon: XCircle,
  },
  none: {
    box: "border-border bg-secondary",
    icon: "text-foreground",
    Icon: Accessibility,
  },
};

function FitRing({ job, needs }: { job: Job; needs: string[] }) {
  const ring = fitRingValue(needs, job);
  if (ring.total === 0) {
    return (
      <div
        role="img"
        aria-label="Set your access needs to see how this job fits you"
        className="flex size-[76px] shrink-0 items-center justify-center rounded-full border border-dashed border-border text-center text-xs leading-tight text-muted-foreground sm:size-[104px]"
      >
        Set needs
      </div>
    );
  }
  const circumference = 2 * Math.PI * 44;
  return (
    <div className="flex shrink-0 items-center" data-fit-ring="true" data-fit-value={ring.short}>
      <div
        role="img"
        aria-label={ring.label}
        className="relative inline-flex size-[76px] items-center justify-center sm:size-[104px]"
      >
        <svg viewBox="0 0 104 104" aria-hidden="true" className="size-full -rotate-90">
          <circle
            cx="52"
            cy="52"
            r="44"
            fill="none"
            strokeWidth="8"
            className="stroke-ring-track"
          />
          <circle
            cx="52"
            cy="52"
            r="44"
            fill="none"
            strokeWidth="8"
            strokeLinecap="round"
            className="stroke-brand"
            strokeDasharray={circumference}
            strokeDashoffset={circumference * (1 - ring.fraction)}
          />
        </svg>
        <span
          aria-hidden="true"
          className="absolute inset-0 flex flex-col items-center justify-center leading-none"
        >
          <strong className="text-xl font-bold text-foreground sm:text-[28px]">{ring.short}</strong>
          <span className="mt-0.5 text-[10px] text-muted-foreground sm:text-[11px]">confirmed</span>
        </span>
      </div>
    </div>
  );
}

function experienceLabel(experience: string) {
  return experience.includes("-") ? experience.replace("-", " to ") : experience;
}

function JobDetails() {
  const data = Route.useLoaderData();
  const { jobId } = Route.useParams();
  const { findJob } = useAppState();
  // The loader asks the server on every navigation and returns null for a job
  // that is closed, unpublished or removed. Only a job the server still returns
  // may use the fresher client copy, which carries live Passport statements.
  // A client-only copy made a closed job look open, and asking then failed.
  const loaded = data?.job ?? null;
  const job = loaded ? (findJob(jobId) ?? loaded) : null;

  if (!job) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <h1 className="text-2xl font-bold">This job is not open</h1>
        <p className="mt-2 text-muted-foreground">
          The employer closed, unpublished or removed this listing, so nobody can answer questions
          about it now. Open Jobs to find a listing that is open.
        </p>
        <Button asChild className="mt-4">
          <Link to="/jobs" search={{ q: "" }}>
            Back to job search
          </Link>
        </Button>
      </div>
    );
  }

  return <JobDetailContent job={job} />;
}

function JobDetailContent({ job }: { job: Job }) {
  const { profile, isSaved, toggleSaved, hasApplied, allJobs, reloadPublicJobs } = useAppState();
  const access = useJobAccess(job);
  const [needsOpen, setNeedsOpen] = useState(false);
  const [askNeed, setAskNeed] = useState<AccessFeature | null>(null);
  const [askSignal, setAskSignal] = useState(0);
  const [answerFlash, setAnswerFlash] = useState(false);
  const flashTimer = useRef<number | null>(null);
  const [accessibleView, setAccessibleView] = useState(false);
  const tts = useTextToSpeech();

  const scrollToComposer = (need?: AccessFeature) => {
    setAskNeed(need ?? null);
    setAskSignal((value) => value + 1);
  };

  // A live poll in the Q&A section saw a new employer answer: refresh the job
  // (and its Passport statements) and show the "Updated by an employer answer"
  // label briefly. No animation, so reduced-motion needs nothing special.
  const handleAnswerLive = () => {
    reloadPublicJobs();
    setAnswerFlash(true);
    if (flashTimer.current) window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setAnswerFlash(false), 8000);
  };

  useEffect(
    () => () => {
      if (flashTimer.current) window.clearTimeout(flashTimer.current);
    },
    [],
  );

  const needs = normalisePrefs(profile.accessibilityPreferences);
  const passport = buildPassport(needs, { ...job, accessAnswers: access.answers });
  const verdict = verdictInfo(passport);
  const tone = VERDICT_TONE[verdict.tone];
  const saved = isSaved(job.id);
  const applied = hasApplied(job.id);
  const bestMatch = needs.length > 0 && sortJobs(allJobs, needs, "best_fit")[0]?.id === job.id;
  const isSample = job.sample === true || job.source === "static";
  const postedLabel = job.postedAt ? `Posted ${formatPassportDate(job.postedAt)}` : job.posted;
  const meta: { text: string; bold?: boolean }[] = [
    { text: job.company, bold: true },
    { text: job.city },
    { text: job.workMode },
    { text: job.employment },
    { text: experienceLabel(job.experience) },
    ...(job.salary ? [{ text: job.salary }] : []),
    ...(postedLabel ? [{ text: postedLabel }] : []),
  ].filter((item) => Boolean(item.text));

  const listen = () => {
    if (tts.state === "speaking") {
      tts.stop();
      return;
    }
    if (!tts.supported) {
      toast.error("Read-aloud is not available in this browser.");
      return;
    }
    tts.play(jobSpeechScript(job));
  };

  const applyButton = (className?: string) =>
    applied ? (
      <Link
        to="/applications"
        className={cn(
          "inline-flex min-h-[48px] items-center justify-center rounded-full border border-foreground bg-card px-6 text-[15px] font-semibold text-foreground",
          className,
        )}
      >
        Applied — track application
      </Link>
    ) : (
      <Link
        to="/apply/$jobId"
        params={{ jobId: job.id }}
        data-hands-free-apply="true"
        className={cn(
          "nb-btn-primary inline-flex min-h-[48px] items-center justify-center rounded-full px-7 text-[15px] font-semibold",
          className,
        )}
      >
        Apply now
      </Link>
    );

  return (
    <>
      <div
        data-job-detail="true"
        className="mx-auto w-full max-w-[1344px] px-4 pb-28 sm:px-8 lg:px-12 lg:pb-16"
      >
        <Link
          to="/jobs"
          search={{ q: "" }}
          className="mb-4 mt-6 inline-flex min-h-[48px] items-center gap-2 rounded-full text-[15px] font-semibold text-brand-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronLeft aria-hidden="true" className="size-5" strokeWidth={2.2} />
          Back to job search
        </Link>

        {/* A. Header card */}
        <header
          data-header-card="true"
          className="relative overflow-hidden border border-border bg-card px-5 py-6 shadow-[0_22px_50px_-26px_rgba(20,35,31,0.3)] sm:px-8 sm:pb-8 sm:pt-9 lg:px-10"
          style={{ borderRadius: 36 }}
        >
          <svg
            width="420"
            height="420"
            viewBox="0 0 520 520"
            fill="none"
            aria-hidden="true"
            className="pointer-events-none absolute -right-[140px] -top-[200px]"
          >
            <circle
              cx="260"
              cy="260"
              r="250"
              stroke="currentColor"
              strokeOpacity=".08"
              strokeWidth="1.5"
              className="text-brand"
            />
            <circle
              cx="260"
              cy="260"
              r="190"
              stroke="currentColor"
              strokeOpacity=".12"
              strokeWidth="1.5"
              className="text-brand"
            />
            <circle
              cx="260"
              cy="260"
              r="130"
              stroke="currentColor"
              strokeOpacity=".18"
              strokeWidth="1.5"
              className="text-brand"
            />
          </svg>

          <div className="relative flex flex-wrap items-center justify-between gap-5 sm:gap-7">
            <div className="flex min-w-0 flex-1 basis-[560px] items-center gap-4 sm:gap-[22px]">
              <span
                aria-hidden="true"
                className={cn(
                  "flex size-16 shrink-0 items-center justify-center rounded-[20px] font-serif text-[26px] font-semibold sm:size-[84px] sm:rounded-[24px] sm:text-[32px]",
                  monogramTint(job.company),
                )}
              >
                {companyInitials(job.company)}
              </span>
              <div className="min-w-0">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  {bestMatch ? (
                    <span
                      data-card-chip="best-match"
                      className="inline-flex items-center rounded-full bg-brand px-3.5 py-[5px] text-xs font-semibold uppercase tracking-[0.12em] text-brand-foreground"
                    >
                      Best match
                    </span>
                  ) : null}
                  {jobSourceTag(job) ? (
                    <span
                      data-card-chip={isSample ? "sample" : "employer"}
                      className={
                        isSample
                          ? "inline-flex items-center rounded-full border border-dashed border-input px-2.5 py-1 text-xs text-muted-foreground"
                          : "inline-flex items-center rounded-full border border-brand/40 bg-brand-soft px-2.5 py-1 text-xs font-medium text-brand-ink"
                      }
                    >
                      {jobSourceTag(job)}
                    </span>
                  ) : null}
                </div>
                <h1 className="font-serif text-[28px] font-semibold leading-[1.08] tracking-[-0.01em] text-foreground sm:text-[44px]">
                  {job.title}
                </h1>
                <div className="mt-2.5 flex flex-wrap gap-x-[18px] gap-y-1.5 text-[15px] text-muted-foreground sm:text-base">
                  {meta.map((item) => (
                    <span
                      key={item.text}
                      className={item.bold ? "font-semibold text-foreground" : undefined}
                    >
                      {item.text}
                    </span>
                  ))}
                </div>
              </div>
            </div>
            <FitRing job={{ ...job, accessAnswers: access.answers }} needs={needs} />
          </div>

          {/* Verdict bar */}
          <div
            data-verdict-bar="true"
            data-verdict-tone={verdict.tone}
            className={cn(
              "relative mt-6 flex flex-wrap items-center justify-between gap-4 border px-5 py-4 sm:px-[22px] sm:py-[18px]",
              tone.box,
            )}
            style={{ borderRadius: 22 }}
          >
            <div className="flex min-w-0 flex-1 basis-[520px] items-center gap-3.5">
              <tone.Icon
                aria-hidden="true"
                className={cn("size-7 shrink-0", tone.icon)}
                strokeWidth={2}
              />
              <div className="min-w-0">
                <div className="text-[13px] font-semibold uppercase tracking-[0.12em] text-foreground">
                  Your verdict
                </div>
                <p
                  data-verdict-copy="true"
                  className="mt-1 text-[17px] font-semibold leading-[1.4] text-foreground sm:text-[19px]"
                >
                  {verdict.copy}
                </p>
              </div>
            </div>
            {verdict.action === "ask" ? (
              <button
                type="button"
                data-ask-employer-open="verdict"
                onClick={() => scrollToComposer(passport.unanswered[0])}
                className="hidden min-h-[48px] items-center justify-center gap-2 rounded-full border border-brand bg-brand px-6 text-[15px] font-semibold text-brand-foreground hover:bg-brand/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:inline-flex"
              >
                <MessageCircleQuestion aria-hidden="true" className="size-[18px]" />
                Ask the employer
              </button>
            ) : verdict.action === "add_needs" ? (
              <button
                type="button"
                onClick={() => setNeedsOpen(true)}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full border border-brand bg-brand px-6 text-[15px] font-semibold text-brand-foreground hover:bg-brand/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Accessibility aria-hidden="true" className="size-[18px]" />
                Add your needs
              </button>
            ) : null}
          </div>

          {/* Action row */}
          <div className="relative mt-5 flex flex-wrap items-center gap-3">
            {applyButton()}
            <button
              type="button"
              aria-pressed={saved}
              data-hands-free-save="true"
              onClick={() => toggleSaved(job.id)}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full border border-foreground bg-card px-6 text-[15px] font-semibold text-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {saved ? (
                <BookmarkCheck aria-hidden="true" className="size-[18px]" />
              ) : (
                <Bookmark aria-hidden="true" className="size-[18px]" />
              )}
              {saved ? "Saved" : "Save job"}
            </button>
            <button
              type="button"
              data-listen-job="true"
              aria-pressed={tts.state === "speaking"}
              onClick={listen}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full border border-foreground bg-card px-6 text-[15px] font-semibold text-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Volume2 aria-hidden="true" className="size-[18px]" />
              {tts.state === "speaking" ? "Stop reading" : "Listen to this job"}
            </button>
            <button
              type="button"
              aria-pressed={accessibleView}
              data-accessible-view="true"
              onClick={() => setAccessibleView((value) => !value)}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full border border-foreground bg-card px-6 text-[15px] font-semibold text-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {accessibleView ? (
                <FileText aria-hidden="true" className="size-[18px]" />
              ) : (
                <LayoutList aria-hidden="true" className="size-[18px]" />
              )}
              {accessibleView ? "Original description" : "Accessible view"}
            </button>
            <p aria-live="polite" className="sr-only">
              {tts.state === "speaking" ? "Reading aloud" : ""}
            </p>
          </div>
        </header>

        {/* B. Two columns: Passport first in DOM (mobile order and focus order), right on desktop */}
        <div className="mt-8 flex flex-col gap-6 lg:flex-row lg:items-start lg:gap-8">
          <aside
            aria-label="Accessibility Passport"
            data-passport-aside="true"
            className="flex w-full flex-col gap-5 lg:sticky lg:top-6 lg:order-2 lg:w-[380px] lg:flex-none"
          >
            <JobPassportCard
              job={job}
              passport={passport}
              asked={access.asked}
              loading={access.loading}
              answeredUpdate={answerFlash}
              onAsk={() => scrollToComposer(passport.unanswered[0])}
              onEditNeeds={() => setNeedsOpen(true)}
            />
            <SkillsMatchCard profile={profile} job={job} />
          </aside>

          <div className="flex min-w-0 flex-1 basis-[700px] flex-col gap-6 lg:order-1">
            {/* About the role */}
            <section
              aria-labelledby="about-heading"
              data-section="about"
              data-expanded="true"
              className="border border-border bg-card px-5 py-6 shadow-[0_12px_30px_-18px_rgba(20,35,31,0.28)] sm:px-9 sm:py-8"
              style={{ borderRadius: 28 }}
            >
              <h2
                id="about-heading"
                className="font-serif text-2xl font-semibold leading-tight text-foreground sm:text-[30px]"
              >
                {accessibleView ? "Accessible view" : "About the role"}
              </h2>
              {accessibleView ? (
                <AccessibleJobView job={job} />
              ) : (
                <div className="mt-3.5 space-y-5">
                  {job.about ? (
                    <p className="max-w-[75ch] text-base leading-[1.6] text-foreground sm:text-lg">
                      {job.about}
                    </p>
                  ) : null}
                  {job.responsibilities.length ? (
                    <div>
                      <h3 className="text-[13px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                        Responsibilities
                      </h3>
                      <ul className="mt-2.5 list-disc space-y-1 pl-[22px] text-base leading-[1.7] text-foreground sm:text-[17px]">
                        {job.responsibilities.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  {job.requiredSkills.length ? (
                    <div>
                      <h3 className="text-[13px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                        Required skills
                      </h3>
                      <ul className="mt-2.5 flex flex-wrap gap-2.5">
                        {job.requiredSkills.map((skill) => (
                          <li
                            key={skill}
                            className="inline-flex items-center rounded-full bg-secondary px-4 py-2 text-[15px] font-semibold text-foreground"
                          >
                            {skill}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  {job.preferredSkills.length ? (
                    <div>
                      <h3 className="text-[13px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                        Preferred skills
                      </h3>
                      <ul className="mt-2.5 flex flex-wrap gap-2.5">
                        {job.preferredSkills.map((skill) => (
                          <li
                            key={skill}
                            className="inline-flex items-center rounded-full border border-border bg-card px-4 py-2 text-[15px] font-semibold text-foreground"
                          >
                            {skill}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
              )}
            </section>

            <QuestionsSection
              job={job}
              unknownNeeds={passport.unanswered}
              askNeed={askNeed}
              askSignal={askSignal}
              onAnswerLive={handleAnswerLive}
            />

            <AccessibilityDetails
              job={job}
              unknownCount={passport.unknown}
              onAsk={() => scrollToComposer(passport.unanswered[0])}
              onEditNeeds={() => setNeedsOpen(true)}
            />

            <PrepareToApply
              profile={profile}
              job={job}
              passport={passport}
              onAsk={() => scrollToComposer(passport.unanswered[0])}
            />
          </div>
        </div>
      </div>

      {/* Mobile sticky bottom bar */}
      <div
        data-mobile-bar="true"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur lg:hidden"
      >
        <div className="mx-auto flex max-w-[1344px] items-center gap-3">
          {applyButton("flex-1")}
          {passport.unknown > 0 ? (
            <button
              type="button"
              data-ask-employer-open="mobile-bar"
              onClick={() => scrollToComposer(passport.unanswered[0])}
              className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-full border border-brand bg-brand px-4 text-[15px] font-semibold text-brand-foreground hover:bg-brand/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <MessageCircleQuestion aria-hidden="true" className="size-[18px]" />
              Ask employer
            </button>
          ) : verdict.action === "add_needs" ? (
            <button
              type="button"
              onClick={() => setNeedsOpen(true)}
              className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-full border border-brand bg-brand px-4 text-[15px] font-semibold text-brand-foreground hover:bg-brand/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Add your needs
            </button>
          ) : null}
        </div>
      </div>

      {/* The one needs editor. Questions use the public Q&A composer above. */}
      <NeedsEditorDialog open={needsOpen} onOpenChange={setNeedsOpen} />
    </>
  );
}
