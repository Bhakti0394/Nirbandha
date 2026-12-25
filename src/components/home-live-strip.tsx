import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Bell, CheckCircle2, ChevronRight, Mic } from "lucide-react";
import { useAppState } from "@/lib/app-state";
import { useAuth } from "@/lib/auth-context";
import { normalisePrefs } from "@/lib/prefs";
import type { LatestAnswerForMe } from "@/lib/loop.server";
import { relativeTime } from "@/lib/loop";
import { companyInitials, monogramTint } from "@/lib/job-card-view";
import { newFitJobs, readLastVisit, resumeProgress, writeLastVisit } from "@/lib/home-dashboard";

const SECTION = "mx-auto mt-12 max-w-[1344px] px-5 sm:px-12 md:mt-16";
const CARD = "rounded-[32px] p-6 sm:p-7";

/**
 * "Since you were last here": the latest employer answer to this candidate's
 * question, new jobs since the previous visit that fit their needs, and real
 * resume progress. Signed-out visitors see a "Create an account" card instead.
 */
export function HomeLiveStrip({ onSetNeeds }: { onSetNeeds: () => void }) {
  const { user, isLoading } = useAuth();

  if (isLoading) return null;

  if (!user) {
    return (
      <section aria-labelledby="home-signup-heading" data-home-live="signup" className={SECTION}>
        <div className="flex flex-wrap items-center justify-between gap-6 rounded-[32px] border border-border bg-card p-7 text-foreground sm:p-9">
          <div className="min-w-0 max-w-xl">
            <p className="text-[13px] font-bold uppercase tracking-[0.14em] text-brand-ink">
              Your dashboard
            </p>
            <h2
              id="home-signup-heading"
              className="mt-2 font-display text-3xl font-semibold tracking-[-0.01em]"
            >
              Create an account
            </h2>
            <p className="mt-2 text-base leading-relaxed text-muted-foreground sm:text-lg">
              Save your access needs, keep your resume in one place, and see employer answers here.
            </p>
          </div>
          <Link
            to="/login"
            search={{ role: "candidate", mode: "register" }}
            className="nb-btn-primary inline-flex min-h-12 items-center gap-2 rounded-full px-6 text-base font-semibold"
          >
            Create an account
            <ArrowRight aria-hidden="true" className="size-4" strokeWidth={2.4} />
          </Link>
        </div>
      </section>
    );
  }

  return <SignedInStrip onSetNeeds={onSetNeeds} />;
}

function SignedInStrip({ onSetNeeds }: { onSetNeeds: () => void }) {
  const { user } = useAuth();
  const { profile, allJobs } = useAppState();
  const [latest, setLatest] = useState<LatestAnswerForMe | null>(null);
  const [answerLoaded, setAnswerLoaded] = useState(false);
  const [since, setSince] = useState<string | null>(null);
  const [visitLoaded, setVisitLoaded] = useState(false);
  // Read the previous visit once per account: a repeated effect run (StrictMode
  // or Fast Refresh) must not read back the timestamp written moments earlier.
  const visitAccount = useRef<string | null>(null);

  // Previous visit time, then store this visit for next time.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const account = String(user?.id ?? "guest");
    if (visitAccount.current === account) return;
    visitAccount.current = account;
    const storage = window.localStorage;
    const previous = readLastVisit(storage, user?.id);
    writeLastVisit(storage, user?.id, new Date().toISOString());
    setSince(previous);
    setVisitLoaded(true);
  }, [user?.id]);

  // Latest employer answer to one of this candidate's questions.
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const { getLatestAnswerForMe } = await import("@/lib/loop.functions");
        const res = await getLatestAnswerForMe({ data: {} });
        if (active) setLatest(res?.ok ? (res.latest ?? null) : null);
      } catch {
        if (active) setLatest(null);
      } finally {
        if (active) setAnswerLoaded(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [user?.id]);

  const needs = useMemo(
    () => normalisePrefs(profile.accessibilityPreferences),
    [profile.accessibilityPreferences],
  );
  const newJobs = useMemo(
    () => (visitLoaded ? newFitJobs(allJobs, needs, since) : []),
    [allJobs, needs, since, visitLoaded],
  );
  const progress = resumeProgress(profile);
  const percent = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <section aria-labelledby="home-live-heading" data-home-live="signed-in" className={SECTION}>
      <div className="flex flex-wrap items-center gap-3">
        <h2
          id="home-live-heading"
          className="font-display text-3xl font-semibold tracking-[-0.01em] text-foreground sm:text-4xl lg:text-[44px]"
        >
          Since you were last here
        </h2>
        <span className="inline-flex items-center gap-2 rounded-full border border-[color:var(--home-ok-border)] bg-[var(--home-ok-bg)] px-3.5 py-1.5 text-[13px] font-bold tracking-[0.1em] text-[color:var(--home-ok-fg)]">
          <span aria-hidden="true" className="size-2 rounded-full bg-[color:var(--home-ok-fg)]" />
          LIVE
        </span>
      </div>

      <div className="mt-6 grid gap-5 md:grid-cols-2 lg:grid-cols-[1.3fr_1fr_1fr]">
        {/* 1. Latest employer answer */}
        <article
          data-live-card="answer"
          data-home-dark="true"
          data-home-gradient="true"
          className={`${CARD} bg-[var(--home-answer-to)] text-[color:var(--home-answer-fg)] md:col-span-2 lg:col-span-1`}
          style={{
            backgroundImage:
              "linear-gradient(135deg, var(--home-answer-from), var(--home-answer-to))",
            boxShadow: "0 22px 50px color-mix(in oklab, var(--home-answer-to) 30%, transparent)",
          }}
        >
          <p className="flex items-center gap-2.5 text-[13px] font-bold uppercase tracking-[0.14em] text-[color:var(--home-answer-soft)]">
            <Bell aria-hidden="true" className="size-5 shrink-0" />
            Employer answered
          </p>

          {!answerLoaded ? (
            <p className="mt-4 text-base text-[color:var(--home-answer-muted)]" role="status">
              Checking for new answers…
            </p>
          ) : latest ? (
            <>
              <h3 className="mt-3.5 font-display text-2xl font-semibold leading-[1.2] sm:text-[30px]">
                {latest.company} answered your question
              </h3>
              <p
                data-answer-chip="true"
                className="mt-3 inline-flex items-center gap-2 rounded-full bg-[var(--home-answer-chip)] px-4 py-2 text-[15px] font-semibold text-[color:var(--home-answer-fg)]"
              >
                <CheckCircle2 aria-hidden="true" className="size-5 shrink-0" />
                {latest.changedTo && latest.needLabel
                  ? `${latest.needLabel} is now ${latest.changedTo}`
                  : "Answer published in the public thread"}
              </p>
              <p className="mt-3.5 text-sm text-[color:var(--home-answer-muted)]">
                {relativeTime(latest.answeredAt)}. Public to every candidate.
              </p>
              <div className="mt-4">
                <Link
                  to="/jobs/$jobId"
                  params={{ jobId: latest.jobId }}
                  className="inline-flex min-h-12 items-center rounded-full bg-[var(--home-answer-btn-bg)] px-6 text-[15px] font-bold text-[color:var(--home-answer-btn-fg)]"
                >
                  See the job
                </Link>
              </div>
            </>
          ) : (
            <>
              <h3 className="mt-3.5 font-display text-2xl font-semibold leading-[1.2] sm:text-[30px]">
                No new answers yet
              </h3>
              <p className="mt-3 max-w-md text-base leading-relaxed text-[color:var(--home-answer-muted)]">
                Ask an employer a question on any job. When they answer, it shows here and updates
                the Passport.
              </p>
              <div className="mt-4">
                <Link
                  to="/jobs"
                  search={{ q: "" }}
                  className="inline-flex min-h-12 items-center rounded-full bg-[var(--home-answer-btn-bg)] px-6 text-[15px] font-bold text-[color:var(--home-answer-btn-fg)]"
                >
                  Browse jobs
                </Link>
              </div>
            </>
          )}
        </article>

        {/* 2. New for you */}
        <article
          data-live-card="new"
          className={`${CARD} border border-border bg-card text-foreground`}
        >
          <p className="text-[13px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
            New for you
          </p>
          <p
            data-new-count={newJobs.length}
            className="mt-2.5 font-display text-6xl font-semibold leading-none"
          >
            {newJobs.length}
          </p>
          <p className="mt-1.5 text-lg font-semibold">
            {newJobs.length === 1 ? "new job fits your needs" : "new jobs fit your needs"}
          </p>

          {newJobs.length > 0 && (
            <ul className="mt-4 flex" aria-label="New matching jobs">
              {newJobs.slice(0, 3).map((job) => (
                <li key={job.id} className="-ml-2 first:ml-0">
                  <span
                    aria-hidden="true"
                    className={`flex size-11 items-center justify-center rounded-[14px] border-[3px] border-card font-display text-base font-semibold ${monogramTint(job.company)}`}
                  >
                    {companyInitials(job.company)}
                  </span>
                  <span className="sr-only">{job.company}</span>
                </li>
              ))}
            </ul>
          )}

          {needs.length === 0 ? (
            <>
              <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
                Set your access needs to count new jobs that fit.
              </p>
              <button
                type="button"
                onClick={onSetNeeds}
                className="mt-3 inline-flex min-h-12 items-center rounded-full border border-foreground px-5 text-sm font-semibold text-foreground hover:bg-secondary"
              >
                Set my access needs
              </button>
            </>
          ) : newJobs.length === 0 ? (
            <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
              {since
                ? "No new jobs since your last visit."
                : "No new jobs yet. New roles that fit will show here after your next visit."}
            </p>
          ) : (
            <Link
              to="/jobs"
              search={{ q: "" }}
              className="mt-4 inline-flex min-h-12 items-center gap-2 text-sm font-semibold text-brand-ink underline"
            >
              See new jobs
              <ArrowRight aria-hidden="true" className="size-4" strokeWidth={2.4} />
            </Link>
          )}
        </article>

        {/* 3. Resume progress */}
        <article
          data-live-card="resume"
          data-resume-progress={`${progress.done}/${progress.total}`}
          className={`${CARD} border border-[color:var(--home-wait-border)] bg-[var(--home-wait-bg)] text-[color:var(--home-wait-deep)]`}
        >
          <p className="text-[13px] font-bold uppercase tracking-[0.14em] text-[color:var(--home-wait-fg)]">
            Your resume
          </p>
          <p className="mt-2.5 font-display text-6xl font-semibold leading-none">
            {progress.done}
            <span className="text-[30px] text-[color:var(--home-wait-fg)]">
              {" "}
              of {progress.total}
            </span>
          </p>
          <p className="mt-1.5 text-lg font-semibold">answers done</p>
          <div
            role="progressbar"
            aria-label="Resume progress"
            aria-valuemin={0}
            aria-valuemax={progress.total}
            aria-valuenow={progress.done}
            className="mt-3.5 h-2.5 overflow-hidden rounded-full bg-[var(--home-wait-track)]"
          >
            <div
              className="h-full rounded-full bg-[var(--home-wait-fill)]"
              style={{ width: `${percent}%` }}
            />
          </div>
          <div className="mt-4">
            {progress.done === 0 ? (
              <Link
                to="/resume-builder"
                data-resume-cta="start"
                className="nb-btn-primary inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-6 text-[15px] font-semibold"
              >
                Start your resume
                <ChevronRight aria-hidden="true" className="size-4" />
              </Link>
            ) : (
              <Link
                to="/resume-builder"
                search={{ start: "speak" }}
                data-resume-cta="voice"
                className="nb-btn-primary inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-6 text-[15px] font-semibold"
              >
                <Mic aria-hidden="true" className="size-4" />
                Continue by voice
              </Link>
            )}
          </div>
        </article>
      </div>
    </section>
  );
}
