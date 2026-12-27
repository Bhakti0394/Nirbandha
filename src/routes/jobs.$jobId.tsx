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
import { useLiveJob } from "@/lib/use-live-job";
import { isOpenEmployerJob } from "@/lib/job-availability";
import { useAppState } from "@/lib/app-state";
import { AccessibleJobView } from "@/components/accessible-job-view";
import { ArchPanel } from "@/components/arch-panel";
import { NeedsEditorDialog } from "@/components/needs-picker";
import { QuestionsSection } from "@/components/job-detail/questions-section";
import { AccessibilityDetails } from "@/components/job-detail/accessibility-details";
import { PrepareToApply, SkillsMatchCard } from "@/components/job-detail/prepare-apply";
import { JobPassportCard } from "@/components/job-detail/passport-card";
import { useJobAccess } from "@/components/job-detail/use-job-access";
import { buildPassport, formatPassportDate } from "@/lib/passport";
import { sortJobs } from "@/lib/search";
import { normalisePrefs } from "@/lib/prefs";
import { companyInitials, monogramTint } from "@/lib/job-card-view";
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

/** Verdict bar tones on the dark hero. All colours are theme tokens. */
const VERDICT_TONE: Record<VerdictTone, { box: string; fg: string; Icon: typeof CircleHelp }> = {
  met: {
    box: "border-[color:var(--jobs-verdict-met-border)] bg-[var(--jobs-verdict-met-bg)]",
    fg: "text-[color:var(--jobs-verdict-met-fg)]",
    Icon: CheckCircle2,
  },
  unknown: {
    box: "border-[color:var(--jobs-verdict-wait-border)] bg-[var(--jobs-verdict-wait-bg)]",
    fg: "text-[color:var(--jobs-verdict-wait-fg)]",
    Icon: CircleHelp,
  },
  not_met: {
    box: "border-[color:var(--jobs-verdict-miss-border)] bg-[var(--jobs-verdict-miss-bg)]",
    fg: "text-[color:var(--jobs-verdict-miss-fg)]",
    Icon: XCircle,
  },
  none: {
    box: "border-[color:var(--jobs-featured-line)] bg-[var(--jobs-featured-soft-bg)]",
    fg: "text-[color:var(--jobs-featured-accent)]",
    Icon: Accessibility,
  },
};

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
  const loaded = data?.job ?? null;
  const live = useLiveJob(jobId, loaded);
  const sample = loaded?.source === "static" ? loaded : null;
  const job = sample ?? (live.state === "open" ? (findJob(jobId) ?? live.job) : null);

  if (!job && live.state === "loading") return <div className="mx-auto max-w-3xl px-4 py-12" role="status">Checking job availability…</div>;
  if (!job) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <h1 className="text-2xl font-bold">{live.state === "error" ? "We could not check this job" : "This job is not open"}</h1>
        <p className="mt-2 text-muted-foreground">
          {live.state === "error" ? "Check your connection before applying. Return to Jobs to try again." : "The employer closed or unpublished this listing. Browse open jobs to find another role."}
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
  // and show the "Updated by an employer answer" label briefly. No animation,
  // so reduced-motion needs nothing special.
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
  const archLabel = passport.hasNeeds
    ? `${passport.met} of ${passport.total} needs confirmed`
    : "Set your access needs to see how this job fits you";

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

  const canApply = isOpenEmployerJob(job);
  const applyButton = (className?: string) => {
    const base = cn(
      "inline-flex min-h-[60px] items-center justify-center rounded-full px-7 text-base font-bold focus-visible:outline-none focus-visible:ring-2",
      className,
    );
    if (!canApply && !applied) return <span className={cn(base, "border border-[color:var(--jobs-featured-line)]")}>Sample — applications unavailable</span>;
    return applied ? (
      <Link
        to="/applications"
        className={cn(
          base,
          "border-[1.5px] border-[color:var(--jobs-featured-outline)] text-[color:var(--jobs-featured-fg)]",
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
          base,
          "bg-[var(--jobs-featured-accent)] text-[color:var(--jobs-featured-accent-fg)] hover:opacity-90",
        )}
      >
        Apply now
      </Link>
    );
  };

  const outlineButton =
    "inline-flex min-h-[60px] items-center justify-center gap-2 rounded-full border-[1.5px] border-[color:var(--jobs-featured-outline)] px-6 text-base font-semibold text-[color:var(--jobs-featured-fg)] transition-colors hover:bg-[var(--jobs-tile-icon-bg)] focus-visible:outline-none focus-visible:ring-2";

  return (
    <>
      <div
        data-job-detail="true"
        className="mx-auto w-full max-w-[1344px] px-4 pb-32 sm:px-8 lg:px-12 lg:pb-16"
      >
        {/* A. Dark inset hero: back link, title, arch count, verdict and actions. */}
        <section
          data-header-card="true"
          data-jobs-dark="true"
          aria-labelledby="job-title"
          className="relative mt-2 overflow-hidden rounded-[28px] bg-[var(--jobs-featured-bg)] px-5 pb-8 pt-6 text-[color:var(--jobs-featured-fg)] sm:rounded-[48px] sm:px-10 sm:pb-11 sm:pt-8 lg:px-16 lg:pb-12"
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

          <div className="relative">
            <Link
              to="/jobs"
              search={{ q: "" }}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-full text-[15px] font-semibold text-[color:var(--jobs-featured-accent)] focus-visible:outline-none focus-visible:ring-2"
            >
              <ChevronLeft aria-hidden="true" className="size-5" strokeWidth={2.2} />
              Back to job search
            </Link>

            <div className="mt-2 flex flex-wrap items-center justify-between gap-7">
              <div className="flex min-w-0 flex-1 basis-[560px] items-start gap-4 sm:items-center sm:gap-6">
                <span
                  aria-hidden="true"
                  className={cn(
                    "flex size-[76px] shrink-0 items-center justify-center rounded-[22px] font-serif text-[28px] font-semibold sm:size-[104px] sm:rounded-[28px] sm:text-[36px]",
                    monogramTint(job.company),
                  )}
                >
                  {companyInitials(job.company)}
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    {bestMatch ? (
                      <span
                        data-card-chip="best-match"
                        className="inline-flex items-center rounded-full bg-[var(--jobs-featured-accent)] px-3.5 py-[5px] text-[12px] font-bold uppercase tracking-[0.12em] text-[color:var(--jobs-featured-accent-fg)]"
                      >
                        Best match
                      </span>
                    ) : null}
                    {jobSourceTag(job) ? (
                      <span
                        data-card-chip={isSample ? "sample" : "employer"}
                        className="inline-flex items-center rounded-full border border-dashed border-[color:var(--jobs-featured-line)] px-2.5 py-1 text-[12px] text-[color:var(--jobs-featured-soft)]"
                      >
                        {jobSourceTag(job)}
                      </span>
                    ) : null}
                  </div>
                  <h1
                    id="job-title"
                    className="mt-2 font-serif text-[34px] font-semibold leading-[1.03] tracking-[-0.02em] sm:text-[52px] lg:text-[68px]"
                  >
                    {job.title}
                  </h1>
                  <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-[15px] text-[color:var(--jobs-featured-muted)] sm:text-base">
                    {meta.map((item) => (
                      <span
                        key={item.text}
                        className={
                          item.bold
                            ? "font-semibold text-[color:var(--jobs-featured-fg)]"
                            : undefined
                        }
                      >
                        {item.text}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <ArchPanel
                label={archLabel}
                className="mx-auto h-[190px] w-[136px] sm:h-[220px] sm:w-[156px]"
              >
                <span className="font-serif text-[52px] font-semibold leading-none tracking-[-0.03em] sm:text-[64px]">
                  {passport.hasNeeds ? `${passport.met}/${passport.total}` : "—"}
                </span>
                <span className="mt-2 text-[15px] font-bold sm:text-[17px]">
                  {passport.hasNeeds ? "confirmed" : "set needs"}
                </span>
              </ArchPanel>
            </div>

            {/* Verdict bar */}
            <div
              data-verdict-bar="true"
              data-verdict-tone={verdict.tone}
              className={cn(
                "relative mt-7 flex flex-wrap items-center justify-between gap-4 rounded-[22px] border px-5 py-4 sm:px-6 sm:py-[18px]",
                tone.box,
              )}
            >
              <div className="flex min-w-0 flex-1 basis-[520px] items-center gap-3.5">
                <tone.Icon
                  aria-hidden="true"
                  className={cn("size-7 shrink-0", tone.fg)}
                  strokeWidth={2}
                />
                <div className="min-w-0">
                  <div className="text-[12px] font-bold uppercase tracking-[0.14em] text-[color:var(--jobs-featured-muted)]">
                    Your verdict
                  </div>
                  <p
                    data-verdict-copy="true"
                    className="mt-1 text-[17px] font-semibold leading-[1.4] text-[color:var(--jobs-featured-fg)] sm:text-[19px]"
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
                  className="inline-flex min-h-[56px] items-center justify-center gap-2 rounded-full bg-[var(--jobs-tile-wait-fg)] px-6 text-[15px] font-bold text-[color:var(--jobs-featured-accent-fg)] focus-visible:outline-none focus-visible:ring-2"
                >
                  <CircleHelp aria-hidden="true" className="size-[18px]" />
                  Ask the employer
                </button>
              ) : verdict.action === "add_needs" ? (
                <button
                  type="button"
                  onClick={() => setNeedsOpen(true)}
                  className="inline-flex min-h-[56px] items-center justify-center gap-2 rounded-full bg-[var(--jobs-featured-accent)] px-6 text-[15px] font-bold text-[color:var(--jobs-featured-accent-fg)] focus-visible:outline-none focus-visible:ring-2"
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
                className={outlineButton}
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
                className={outlineButton}
              >
                <Volume2 aria-hidden="true" className="size-[18px]" />
                {tts.state === "speaking" ? "Stop reading" : "Listen to this job"}
              </button>
              <button
                type="button"
                aria-pressed={accessibleView}
                data-accessible-view="true"
                onClick={() => setAccessibleView((value) => !value)}
                className={outlineButton}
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
          </div>
        </section>

        {/* B. Two columns: Passport first in the DOM for mobile and focus order. */}
        <div className="mt-7 flex flex-col gap-6 lg:flex-row lg:items-start lg:gap-8">
          <aside
            aria-label="Accessibility Passport"
            data-passport-aside="true"
            className="flex w-full flex-col gap-5 lg:sticky lg:top-6 lg:order-2 lg:w-[390px] lg:flex-none"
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

          <div className="flex min-w-0 flex-1 basis-[700px] flex-col gap-5 lg:order-1">
            <section
              aria-labelledby="about-heading"
              data-section="about"
              data-expanded="true"
              className="border border-border bg-card px-5 py-6 shadow-[0_14px_32px_rgb(20_35_31/6%)] sm:px-10 sm:py-9"
              style={{ borderRadius: 32 }}
            >
              <h2
                id="about-heading"
                className="font-serif text-[28px] font-semibold leading-tight text-foreground sm:text-[34px]"
              >
                {accessibleView ? "Accessible view" : "About the role"}
              </h2>
              {accessibleView ? (
                <AccessibleJobView job={job} />
              ) : (
                <div className="mt-3.5 space-y-5">
                  {job.about ? (
                    <p className="max-w-[70ch] text-[17px] leading-[1.6] text-foreground sm:text-[19px]">
                      {job.about}
                    </p>
                  ) : null}
                  <div className="flex flex-wrap gap-8">
                    {job.responsibilities.length ? (
                      <div className="min-w-0 flex-1 basis-[260px]">
                        <h3 className="text-[12px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
                          Responsibilities
                        </h3>
                        <ul className="mt-2.5 list-disc space-y-1 pl-5 text-[16px] leading-[1.7] text-foreground sm:text-[17px]">
                          {job.responsibilities.map((item) => (
                            <li key={item}>{item}</li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                    <div className="min-w-0 flex-1 basis-[260px]">
                      {job.requiredSkills.length ? (
                        <div>
                          <h3 className="text-[12px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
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
                        <div className={job.requiredSkills.length ? "mt-4" : undefined}>
                          <h3 className="text-[12px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
                            Preferred
                          </h3>
                          <ul className="mt-2.5 flex flex-wrap gap-2.5">
                            {job.preferredSkills.map((skill) => (
                              <li
                                key={skill}
                                className="inline-flex items-center rounded-full border border-border px-4 py-2 text-[15px] font-semibold text-foreground"
                              >
                                {skill}
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}
                    </div>
                  </div>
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
        className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur lg:hidden"
      >
        <div className="mx-auto flex max-w-[1344px] items-center gap-3">
          {canApply || applied ? <Link
            to={applied ? "/applications" : "/apply/$jobId"}
            params={{ jobId: job.id }}
            data-hands-free-apply="true"
            className="inline-flex min-h-[52px] flex-1 items-center justify-center rounded-full bg-brand px-4 text-base font-bold text-brand-foreground focus-visible:outline-none focus-visible:ring-2"
          >
            {applied ? "Track application" : "Apply now"}
          </Link> : <span className="flex-1 text-sm font-medium text-muted-foreground">Sample — no applications</span>}
          {passport.unknown > 0 ? (
            <button
              type="button"
              data-ask-employer-open="mobile-bar"
              onClick={() => scrollToComposer(passport.unanswered[0])}
              className="inline-flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-full border border-brand bg-brand-soft px-4 text-base font-bold text-brand-ink focus-visible:outline-none focus-visible:ring-2"
            >
              <MessageCircleQuestion aria-hidden="true" className="size-[18px]" />
              Ask employer
            </button>
          ) : verdict.action === "add_needs" ? (
            <button
              type="button"
              onClick={() => setNeedsOpen(true)}
              className="inline-flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-full border border-brand bg-brand-soft px-4 text-base font-bold text-brand-ink focus-visible:outline-none focus-visible:ring-2"
            >
              Add your needs
            </button>
          ) : null}
        </div>
      </div>

      <NeedsEditorDialog open={needsOpen} onOpenChange={setNeedsOpen} />
    </>
  );
}
