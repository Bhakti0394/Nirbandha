import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  BellRing,
  CheckCircle2,
  ChevronDown,
  Clock,
  Flag,
  Lock,
  MessageCircleQuestion,
  Plus,
  Send,
} from "lucide-react";
import { toast } from "sonner";
import { useOptionalAuth } from "@/lib/auth-context";
import { ACCESS_FEATURES, CANONICAL_NEEDS, type AccessFeature, type Job } from "@/lib/jobs-data";
import { NEED_ICONS } from "@/lib/need-icons";
import { formatShortDate, relativeTime } from "@/lib/loop";
import { askQuestion, getJobQuestions, reportQuestion } from "@/lib/loop.functions";
import type { PublicQuestion } from "@/lib/loop";
import { usePolling } from "@/lib/use-polling";
import { markProgress } from "@/lib/first-run";
import { cn } from "@/lib/utils";

const MAX_LENGTH = 500;

function scrollBehavior(): ScrollBehavior {
  if (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    return "auto";
  }
  return "smooth";
}

/**
 * "Questions about this job": public thread plus composer. Replace the old
 * per-need Ask-the-employer dialog. Anyone can read the thread; only signed-in
 * candidates can ask. Questions are anonymous: every entry shows "A candidate".
 */
export function QuestionsSection({
  job,
  unknownNeeds,
  askNeed,
  askSignal = 0,
  onAnswerLive,
}: {
  job: Job;
  /** The candidate's unknown needs, offered as composer chips. */
  unknownNeeds: AccessFeature[];
  /** Need to preselect when the user clicks an "Ask the employer" button. */
  askNeed?: AccessFeature | null | undefined;
  /** Increments on every external "Ask the employer" click. */
  askSignal?: number;
  /** Called when a live poll sees a new employer answer (refresh the Passport). */
  onAnswerLive?: () => void;
}) {
  const auth = useOptionalAuth();
  const user = auth?.user ?? null;
  const canAsk = Boolean(user && (user.role === "candidate" || user.isAdmin));
  const isEmployerAccount = user?.role === "employer" && !user.isAdmin;
  // Sample listings have no employer account behind them, so no answer can
  // arrive. Say that here instead of letting a candidate type and then fail.
  const noEmployer = job.sample === true || job.source === "static";

  const [questions, setQuestions] = useState<PublicQuestion[]>([]);
  const [counts, setCounts] = useState({ answered: 0, waiting: 0 });
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [selected, setSelected] = useState<AccessFeature | "other" | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [reported, setReported] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const signatureRef = useRef<string | null>(null);
  const composerRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const loadThread = useCallback(async () => {
    try {
      const result = await getJobQuestions({ data: { jobId: job.id } });
      if (!result.ok) {
        setLoadError(true);
        return;
      }
      const next = result.questions as PublicQuestion[];
      const signature = next
        .map((question) => `${question.id}:${question.answer ? question.answer.id : "waiting"}`)
        .join("|");
      const previous = signatureRef.current;
      if (previous !== null && previous !== signature) {
        const previousIds = new Set(previous.split("|").map((part) => part.split(":")[0]));
        const newAnswer = next.find((question) =>
          question.answer && question.answer.id && previousIds.has(question.id)
            ? !previous.includes(`${question.id}:${question.answer.id}`)
            : false,
        );
        if (newAnswer?.answer) {
          setAnnouncement(`New answer from ${newAnswer.answer.company}`);
          onAnswerLive?.();
        } else {
          const newQuestion = next.find((question) => !previousIds.has(question.id));
          if (newQuestion) {
            setAnnouncement("New question in the public thread");
          }
        }
      }
      signatureRef.current = signature;
      setQuestions(next);
      setCounts({ answered: result.answeredCount, waiting: result.waitingCount });
      setLoadError(false);
    } catch {
      setLoadError(true);
    } finally {
      setLoaded(true);
    }
  }, [job.id, onAnswerLive]);

  usePolling(loadThread, { enabled: Boolean(job.id) });

  // Composer chips: the candidate's unknown needs, plus any unknown need on the
  // job when the candidate has no needs set, so anybody signed in can ask.
  const chipNeeds = useMemo(() => {
    const base = [...unknownNeeds];
    if (askNeed && !base.includes(askNeed)) base.unshift(askNeed);
    if (!base.length) {
      const fallback = CANONICAL_NEEDS.filter((key) => {
        const stated = job.accessStatements?.find((item) => item.needKey === key);
        if (stated) return false;
        if (key === "remote_work" && (job.workMode === "Hybrid" || job.workMode === "Remote")) {
          return false;
        }
        return !job.access.includes(key);
      }).slice(0, 6);
      base.push(...fallback);
    }
    return base.slice(0, 8);
  }, [unknownNeeds, askNeed, job]);

  useEffect(() => {
    if (!askSignal) return;
    setOpen(true);
    if (askNeed) setSelected(askNeed);
    else if (selected === null && chipNeeds.length) setSelected(chipNeeds[0]!);
    const node = composerRef.current;
    if (node && typeof node.scrollIntoView === "function") {
      node.scrollIntoView({ behavior: scrollBehavior(), block: "center" });
    }
    window.setTimeout(() => textareaRef.current?.focus(), 50);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [askSignal]);

  // Signed-in candidate landing on #ask-employer opens the composer ready to type.
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.location.hash !== "#ask-employer") return;
    if (!canAsk) return;
    setOpen(true);
    const timer = window.setTimeout(() => {
      composerRef.current?.scrollIntoView({ behavior: scrollBehavior(), block: "center" });
      textareaRef.current?.focus();
    }, 300);
    return () => window.clearTimeout(timer);
  }, [canAsk]);

  const send = async () => {
    if (!canAsk) return;
    setError(null);
    const value = text.trim();
    if (!value) {
      setError("Write a question before you send it.");
      return;
    }
    if (value.length > MAX_LENGTH) {
      setError(`Questions can be up to ${MAX_LENGTH} characters.`);
      return;
    }
    setSubmitting(true);
    try {
      const result = await askQuestion({
        data: {
          jobId: job.id,
          needKey: selected && selected !== "other" ? selected : null,
          text: value,
        },
      });
      if (!result.ok) {
        setError(result.error || "Could not send that question.");
        return;
      }
      setText("");
      setAnnouncement("Question sent. Waiting for the employer.");
      toast.success("Question sent. The answer will appear here.");
      try {
        markProgress({ askedEmployer: true });
      } catch {
        // progress is optional
      }
      await loadThread();
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : "Could not send that question. Please try again.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const report = async (questionId: string) => {
    try {
      const result = await reportQuestion({ data: { questionId } });
      if (result.ok) {
        setReported((current) => [...current, questionId]);
        setAnnouncement("Question reported. It is hidden until review.");
        toast.success("Reported. The question is hidden until review.");
        await loadThread();
      }
    } catch {
      toast.error("Could not report this question. Try again.");
    }
  };

  const visibleQuestions = questions.filter(
    (question) => question.answer || !reported.includes(question.id),
  );

  return (
    <section
      id="questions"
      aria-labelledby="questions-heading"
      data-section="questions"
      data-expanded={open ? "true" : "false"}
      className="border border-border bg-card px-5 py-5 shadow-[0_12px_30px_-18px_rgba(20,35,31,0.28)] sm:px-8 sm:py-6"
      style={{ borderRadius: 28 }}
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <span
            aria-hidden="true"
            className="flex size-11 shrink-0 items-center justify-center rounded-[14px] border border-brand/30 bg-brand-soft text-brand-ink"
          >
            <MessageCircleQuestion className="size-5" strokeWidth={1.8} />
          </span>
          <div className="min-w-0">
            <h2
              id="questions-heading"
              className="font-serif text-2xl font-semibold leading-tight text-foreground sm:text-[28px]"
            >
              Questions about this job
            </h2>
            <div
              className="mt-2 flex flex-wrap items-center gap-2 text-[13px] font-semibold text-foreground"
              data-question-counters="true"
            >
              <span className="rounded-full bg-secondary px-3 py-1">
                {counts.answered} answered
              </span>
              <span className="rounded-full bg-secondary px-3 py-1">{counts.waiting} waiting</span>
              <span className="rounded-full bg-secondary px-3 py-1">Public to every candidate</span>
            </div>
          </div>
        </div>
        <button
          type="button"
          aria-expanded={open}
          aria-controls="questions-panel"
          aria-label={open ? "Hide questions about this job" : "Show questions about this job"}
          onClick={() => setOpen((value) => !value)}
          className="flex size-12 shrink-0 items-center justify-center rounded-full border border-border bg-card text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronDown
            aria-hidden="true"
            className={cn("size-[22px] transition-transform", open && "rotate-180")}
          />
        </button>
      </div>
      <p aria-live="polite" className="sr-only" data-questions-live="true">
        {announcement}
      </p>

      <div id="questions-panel" hidden={!open} className="mt-5">
        <p className="max-w-[70ch] text-[15px] leading-relaxed text-muted-foreground">
          Ask the employer about anything that is not stated yet. Your question and the answer are
          visible to every candidate. Your name and your access needs are never shown.
        </p>

        {/* Composer */}
        <div
          id="ask-employer"
          ref={composerRef}
          className="mt-5 rounded-[22px] border border-border bg-background p-4 sm:p-5"
        >
          {noEmployer ? (
            <p className="flex items-start gap-2 text-sm leading-relaxed text-foreground">
              <Lock aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-brand" />
              This is a sample listing, so there is no employer to answer. Open a job marked
              <span className="font-semibold"> Posted by the employer</span> to ask a question.
            </p>
          ) : canAsk ? (
            <>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                Your question is about
              </p>
              <div
                role="group"
                aria-label="Choose what your question is about"
                className="mt-2 flex flex-wrap gap-2"
              >
                {chipNeeds.map((key) => {
                  const Icon = NEED_ICONS[key];
                  const active = selected === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSelected(active ? null : key)}
                      className={cn(
                        "inline-flex min-h-[48px] items-center gap-2 rounded-full border px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        active
                          ? "border-brand bg-brand text-brand-foreground"
                          : "border-border bg-card text-foreground hover:bg-secondary",
                      )}
                    >
                      <Icon aria-hidden="true" className="size-4" strokeWidth={1.8} />
                      {ACCESS_FEATURES[key]}
                    </button>
                  );
                })}
                <button
                  type="button"
                  aria-pressed={selected === "other"}
                  onClick={() => setSelected(selected === "other" ? null : "other")}
                  className={cn(
                    "inline-flex min-h-[48px] items-center gap-2 rounded-full border px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    selected === "other"
                      ? "border-brand bg-brand text-brand-foreground"
                      : "border-border bg-card text-foreground hover:bg-secondary",
                  )}
                >
                  <Plus aria-hidden="true" className="size-4" />
                  Something else
                </button>
              </div>

              <label htmlFor="ask-question-text" className="sr-only">
                Your question (up to 500 characters)
              </label>
              <textarea
                id="ask-question-text"
                ref={textareaRef}
                value={text}
                onChange={(event) => {
                  setError(null);
                  setText(event.target.value.slice(0, MAX_LENGTH));
                }}
                maxLength={MAX_LENGTH}
                rows={3}
                placeholder="Is there a quiet room I can use for calls?"
                aria-describedby="ask-question-privacy"
                className="mt-3 min-h-[112px] w-full rounded-2xl border border-border bg-card px-4 py-3 text-base leading-relaxed text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              />
              <div className="mt-1 flex items-center justify-between gap-3">
                <p
                  id="ask-question-privacy"
                  className="flex items-start gap-1.5 text-[13px] leading-snug text-muted-foreground"
                >
                  <Lock aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
                  Public to all candidates. No name shown.
                </p>
                <span
                  className="shrink-0 text-xs text-muted-foreground"
                  data-question-counter="true"
                  aria-live="off"
                >
                  {text.length} / {MAX_LENGTH}
                </span>
              </div>
              {error ? (
                <p
                  role="alert"
                  className="mt-2 rounded-xl border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive"
                >
                  {error}
                </p>
              ) : null}
              <div className="mt-3 flex justify-end">
                <button
                  type="button"
                  data-send-question="true"
                  onClick={() => void send()}
                  disabled={submitting || text.trim().length === 0}
                  className="inline-flex min-h-[48px] items-center gap-2 rounded-full border border-brand bg-brand px-5 text-sm font-semibold text-brand-foreground hover:bg-brand/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                >
                  <Send aria-hidden="true" className="size-4" />
                  {submitting ? "Sending…" : "Send question"}
                </button>
              </div>
            </>
          ) : isEmployerAccount ? (
            <p className="text-sm leading-relaxed text-foreground">
              You are signed in as an employer.{" "}
              <Link
                to="/employer/questions"
                className="inline-flex min-h-[48px] items-center font-semibold text-brand underline underline-offset-2"
              >
                Open the questions inbox
              </Link>{" "}
              to answer candidate questions.
            </p>
          ) : (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="flex items-start gap-2 text-sm leading-relaxed text-foreground">
                <Lock aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-brand" />
                You can read every answer without signing in. Sign in as a candidate to ask a
                question. Your name and access needs stay private.
              </p>
              <Link
                to="/login"
                search={{ role: "candidate", redirect: `/jobs/${job.id}#ask-employer` }}
                data-signin-to-ask="true"
                className="nb-btn-primary inline-flex min-h-[48px] shrink-0 items-center justify-center rounded-full px-5 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Sign in to ask
              </Link>
            </div>
          )}
        </div>

        {/* Public thread, newest first */}
        <div className="mt-5" data-question-thread="true">
          {!loaded ? (
            <p className="text-sm text-muted-foreground">Loading questions…</p>
          ) : loadError && !questions.length ? (
            <p className="text-sm text-muted-foreground">
              Questions could not load right now. They will refresh on their own.
            </p>
          ) : visibleQuestions.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-border p-5 text-sm text-muted-foreground">
              No questions yet. Ask about anything that is not stated yet.
            </p>
          ) : (
            <ul className="space-y-4" aria-label="Public questions and answers">
              {visibleQuestions.map((question) => (
                <li
                  key={question.id}
                  data-question-card={question.id}
                  data-question-status={question.answer ? "answered" : "waiting"}
                  className="rounded-[22px] border border-border bg-card p-4 sm:p-5"
                >
                  <div className="flex items-start gap-3">
                    <span
                      aria-hidden="true"
                      className="flex size-9 shrink-0 items-center justify-center rounded-full border border-border bg-secondary text-foreground"
                    >
                      <MessageCircleQuestion className="size-4" strokeWidth={1.8} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-base font-semibold leading-snug text-foreground sm:text-lg">
                        {question.text}
                      </p>
                      <p className="mt-1 text-sm text-muted-foreground">
                        A candidate · {relativeTime(question.createdAt)}
                        {question.needLabel ? ` · ${question.needLabel}` : ""}
                      </p>
                      {question.answer ? (
                        <div
                          data-question-answer="true"
                          className="mt-3 rounded-2xl border border-brand/30 bg-brand-soft/70 p-4"
                        >
                          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-foreground">
                            <BellRing aria-hidden="true" className="size-4 text-brand-ink" />
                            <span className="font-semibold">
                              Answered by {question.answer.company}
                            </span>
                            <span className="rounded-full bg-brand px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.1em] text-brand-foreground">
                              Employer
                            </span>
                            <span className="text-muted-foreground">
                              {formatShortDate(question.answer.createdAt)}
                            </span>
                          </p>
                          <p className="mt-2 text-[15px] leading-relaxed text-foreground">
                            {question.answer.text}
                          </p>
                          {question.answer.changedTo && question.answer.changedNeedLabel ? (
                            <p
                              data-passport-updated-chip="true"
                              className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-brand/40 bg-card px-3 py-1 text-xs font-semibold text-brand-ink"
                            >
                              <CheckCircle2 aria-hidden="true" className="size-3.5" />
                              Passport updated: {question.answer.changedNeedLabel} is now{" "}
                              {question.answer.changedTo}
                            </p>
                          ) : null}
                        </div>
                      ) : (
                        <p
                          data-waiting-for-employer="true"
                          className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-warning/60 bg-warning/15 px-3 py-1 text-xs font-semibold text-foreground"
                        >
                          <Clock aria-hidden="true" className="size-3.5" />
                          Waiting for the employer
                        </p>
                      )}
                      <div className="mt-2 flex justify-end">
                        <button
                          type="button"
                          onClick={() => void report(question.id)}
                          aria-label={`Report this question: ${question.text.slice(0, 60)}`}
                          className="inline-flex min-h-[48px] items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-muted-foreground underline underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <Flag aria-hidden="true" className="size-3.5" />
                          Report
                        </button>
                      </div>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
        <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
          Nirbandha does not verify employer claims. Answers are public to every candidate.
        </p>
      </div>
    </section>
  );
}
