import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Lock,
  MessageCircleQuestion,
  Save,
  Send,
} from "lucide-react";
import { PortalGate } from "@/components/portal-gate";
import { useOptionalAuth } from "@/lib/auth-context";
import { ACCESS_FEATURES } from "@/lib/jobs-data";
import { NEED_ICONS } from "@/lib/need-icons";
import {
  answerPassportSentence,
  formatShortDate,
  relativeTime,
  type AnswerOutcome,
  type EmployerQuestion,
} from "@/lib/loop";
import { getEmployerQuestions, publishAnswer, saveAnswerDraft } from "@/lib/loop.functions";
import { usePolling } from "@/lib/use-polling";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/employer_/questions")({
  head: () => ({ meta: [{ title: "Candidate questions — Nirbandha Employer" }] }),
  component: () => (
    <PortalGate role="employer">
      <QuestionsInboxPage />
    </PortalGate>
  ),
});

type InboxFilter = "open" | "answered" | "all";

type InboxData = {
  questions: EmployerQuestion[];
  jobs: { id: string; title: string; status: "draft" | "published" | "closed" }[];
  openCount: number;
  answeredCount: number;
};

const EMPTY_DATA: InboxData = { questions: [], jobs: [], openCount: 0, answeredCount: 0 };

const OUTCOME_OPTIONS: { value: AnswerOutcome; label: string }[] = [
  { value: "met", label: "Met" },
  { value: "not_met", label: "Not met" },
  { value: "no_change", label: "Don't change" },
];

const CURRENT_STATE_LABEL: Record<string, string> = {
  met: "Met",
  not_met: "Not met",
  unknown: "not stated yet",
};

function QuestionsInboxPage() {
  const auth = useOptionalAuth();
  const user = auth?.user ?? null;
  const [data, setData] = useState<InboxData>(EMPTY_DATA);
  const [loaded, setLoaded] = useState(false);
  const [filter, setFilter] = useState<InboxFilter>("open");
  const [jobFilter, setJobFilter] = useState("all");
  const [selectedId, setSelectedId] = useState("");
  const [mobileDetail, setMobileDetail] = useState(false);
  const [answerText, setAnswerText] = useState("");
  const [outcome, setOutcome] = useState<AnswerOutcome>("no_change");
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"draft" | "publish" | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const signatureRef = useRef<string | null>(null);
  const questionsRef = useRef<EmployerQuestion[]>([]);
  questionsRef.current = data.questions;

  const loadQuestions = useCallback(async (): Promise<InboxData | null> => {
    try {
      const result = await getEmployerQuestions({ data: {} });
      if (!result.ok) {
        if (result.status === 401 || result.status === 403) {
          setError(result.error || "Only employer accounts have a questions inbox.");
        }
        return null;
      }
      const next: InboxData = {
        questions: result.questions as EmployerQuestion[],
        jobs: result.jobs,
        openCount: result.openCount,
        answeredCount: result.answeredCount,
      };
      const signature = next.questions
        .map((question) => `${question.id}:${question.status}`)
        .join("|");
      const previous = signatureRef.current;
      if (previous !== null && previous !== signature) {
        const previousIds = new Set(previous.split("|").map((part) => part.split(":")[0]));
        const fresh = next.questions.find((question) => !previousIds.has(question.id));
        if (fresh) {
          setAnnouncement(`New question about ${fresh.jobTitle}`);
        }
      }
      signatureRef.current = signature;
      setData(next);
      setError(null);
      return next;
    } catch {
      return null;
    } finally {
      setLoaded(true);
    }
  }, []);

  usePolling(loadQuestions, { enabled: Boolean(user) });

  const filtered = useMemo(
    () =>
      data.questions.filter(
        (question) =>
          (filter === "all" || question.status === filter) &&
          (jobFilter === "all" || question.jobId === jobFilter),
      ),
    [data.questions, filter, jobFilter],
  );

  // Keep a valid selection while filters or polling change the list.
  useEffect(() => {
    if (!filtered.some((question) => question.id === selectedId)) {
      const first = filtered[0];
      setSelectedId(first?.id ?? "");
    }
  }, [filtered, selectedId]);

  const selected = data.questions.find((question) => question.id === selectedId) ?? null;
  const selectedDraftUpdatedAt = selected?.draft?.updatedAt ?? "";

  // Load the selected question's draft into the editor when the selection
  // changes or a saved draft comes back from the server. Polling alone does not
  // reset what the employer is typing.
  useEffect(() => {
    const question = questionsRef.current.find((item) => item.id === selectedId);
    setAnswerText(question?.draft?.text ?? "");
    setOutcome(question?.draft?.outcome ?? "no_change");
    setConfirmed(false);
    setError(null);
  }, [selectedId, selectedDraftUpdatedAt]);

  const selectQuestion = (questionId: string) => {
    setSelectedId(questionId);
    setMobileDetail(true);
  };

  const needUnknown = Boolean(selected?.needKey && selected.currentState === "unknown");
  const needMissing = Boolean(selected && !selected.needKey);
  const sentence = selected
    ? answerPassportSentence({
        needKey: selected.needKey,
        outcome: needMissing ? "no_change" : outcome,
        dateLabel: formatShortDate(new Date().toISOString()),
      })
    : "";

  const saveDraft = async () => {
    if (!selected || busy) return;
    setError(null);
    setBusy("draft");
    try {
      const result = await saveAnswerDraft({
        data: { questionId: selected.id, text: answerText, outcome },
      });
      if (!result.ok) {
        setError(result.error || "Could not save the draft.");
        return;
      }
      toast.success("Draft saved.");
      await loadQuestions();
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : "Could not save the draft. Please try again.",
      );
    } finally {
      setBusy(null);
    }
  };

  const publish = async () => {
    if (!selected || busy) return;
    setError(null);
    if (needUnknown && outcome === "no_change") {
      setError("This need is shown as Unknown. Choose Met or Not met so the Passport can update.");
      return;
    }
    if (!confirmed) {
      setError("Confirm that the answer is accurate before you publish it.");
      return;
    }
    setBusy("publish");
    try {
      const result = await publishAnswer({
        data: {
          questionId: selected.id,
          text: answerText,
          outcome: needMissing ? "no_change" : outcome,
          confirmedAccurate: confirmed,
        },
      });
      if (!result.ok) {
        setError(result.error || "Could not publish the answer.");
        return;
      }
      const changedLabel = result.changedNeed ? ACCESS_FEATURES[result.changedNeed] : null;
      if (result.passportChanged && changedLabel) {
        toast.success(
          `Answer published. ${changedLabel} now shows ${result.changedTo} to every candidate.`,
        );
      } else {
        toast.success("Answer published to the public thread.");
      }
      const updated = await loadQuestions();
      const remainingOpen = (updated?.questions ?? []).filter(
        (question) =>
          question.status === "open" && (jobFilter === "all" || question.jobId === jobFilter),
      );
      const next = remainingOpen.find((question) => question.id !== selected.id) ?? null;
      setFilter("open");
      setSelectedId(next?.id ?? "");
      setMobileDetail(Boolean(next));
      setAnnouncement("Answer published.");
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : "Could not publish the answer. Please try again.",
      );
    } finally {
      setBusy(null);
    }
  };

  const total = data.questions.length;
  const pills: { id: InboxFilter; label: string }[] = [
    { id: "open", label: `Needs an answer · ${data.openCount}` },
    { id: "answered", label: `Answered · ${data.answeredCount}` },
    { id: "all", label: `All · ${total}` },
  ];

  return (
    <div className="nb-page-bg min-h-screen">
      <div className="mx-auto max-w-[1344px] px-4 py-7 sm:px-6 lg:px-10">
        <p aria-live="polite" className="sr-only" data-inbox-live="true">
          {announcement}
        </p>

        <div className="flex flex-wrap items-end justify-between gap-5">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-ink">
              Employer inbox
            </p>
            <h1 className="mt-1 font-serif text-4xl font-semibold leading-tight text-foreground sm:text-5xl">
              Candidate questions
            </h1>
            <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted-foreground">
              Your answer is public to every candidate and updates the job&apos;s Accessibility
              Passport.
            </p>
          </div>
          <div className="flex items-stretch gap-3" aria-label="Question counters">
            <div
              data-inbox-counter="open"
              className="min-w-[128px] rounded-2xl border border-warning/50 bg-warning/15 px-5 py-3"
            >
              <strong className="font-serif text-3xl font-semibold leading-none text-foreground">
                {data.openCount}
              </strong>
              <p className="mt-1 text-xs font-medium text-foreground/80">need an answer</p>
            </div>
            <div
              data-inbox-counter="answered"
              className="min-w-[128px] rounded-2xl border border-brand/30 bg-brand-soft px-5 py-3"
            >
              <strong className="font-serif text-3xl font-semibold leading-none text-brand-ink">
                {data.answeredCount}
              </strong>
              <p className="mt-1 text-xs font-medium text-brand-ink">answered</p>
            </div>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <div
            role="group"
            aria-label="Filter questions"
            className="flex flex-wrap items-center gap-2"
          >
            {pills.map((pill) => {
              const active = filter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  aria-pressed={active}
                  data-inbox-filter={pill.id}
                  onClick={() => setFilter(pill.id)}
                  className={cn(
                    "inline-flex min-h-[48px] items-center rounded-full border px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    active
                      ? "border-foreground bg-foreground text-background"
                      : "border-border bg-card text-foreground hover:bg-secondary",
                  )}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>
          <div>
            <label htmlFor="inbox-job-filter" className="sr-only">
              Filter by job
            </label>
            <select
              id="inbox-job-filter"
              value={jobFilter}
              onChange={(event) => setJobFilter(event.target.value)}
              className="h-[48px] w-full min-w-[180px] rounded-full border border-border bg-card px-4 text-sm font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="all">All jobs</option>
              {data.jobs.map((job) => (
                <option key={job.id} value={job.id}>
                  {job.title}
                </option>
              ))}
            </select>
          </div>
        </div>

        {!loaded ? (
          <p className="mt-10 text-sm text-muted-foreground">Loading questions…</p>
        ) : (
          <div className="mt-5 grid gap-6 lg:grid-cols-[520px_minmax(0,1fr)] lg:items-start">
            {/* Left pane: question list. Hidden on mobile while the detail is open. */}
            <div
              data-inbox-list="true"
              className={cn("min-w-0", mobileDetail ? "hidden lg:block" : "block")}
            >
              {filtered.length === 0 ? (
                <div className="rounded-[22px] border border-dashed border-border bg-card/60 p-6 text-sm text-muted-foreground">
                  {filter === "open"
                    ? "No questions need an answer right now."
                    : "No questions match this filter."}
                </div>
              ) : (
                <ul className="space-y-3" aria-label="Candidate questions">
                  {filtered.map((question) => {
                    const active = question.id === selectedId;
                    const NeedIcon = question.needKey ? NEED_ICONS[question.needKey] : null;
                    return (
                      <li key={question.id}>
                        <button
                          type="button"
                          onClick={() => selectQuestion(question.id)}
                          aria-current={active ? "true" : undefined}
                          data-inbox-item={question.id}
                          data-inbox-status={question.status}
                          className={cn(
                            "w-full rounded-[22px] border bg-card p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-5",
                            active
                              ? "border-2 border-brand shadow-[0_14px_34px_-22px_rgba(15,118,110,0.45)]"
                              : "border-border hover:bg-secondary/50",
                          )}
                        >
                          <div className="flex items-center justify-between gap-3">
                            <span className="min-w-0 truncate text-sm font-medium text-foreground">
                              {question.jobTitle}
                            </span>
                            <span className="shrink-0 text-xs text-muted-foreground">
                              {relativeTime(question.createdAt)}
                            </span>
                          </div>
                          <p className="mt-1.5 text-[17px] font-semibold leading-snug text-foreground">
                            {question.text}
                          </p>
                          <div className="mt-3 flex flex-wrap items-center gap-2">
                            {question.needKey && question.needLabel ? (
                              <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground">
                                {NeedIcon ? (
                                  <NeedIcon aria-hidden="true" className="size-3.5" />
                                ) : null}
                                {question.needLabel}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground">
                                Something else
                              </span>
                            )}
                            {question.status === "open" ? (
                              <span className="inline-flex items-center rounded-full border border-warning/60 bg-warning/15 px-2.5 py-1 text-xs font-semibold text-foreground">
                                Needs an answer
                              </span>
                            ) : (
                              <span className="inline-flex items-center rounded-full border border-brand/40 bg-brand-soft px-2.5 py-1 text-xs font-semibold text-brand-ink">
                                Answered
                              </span>
                            )}
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-dashed border-border bg-card/60 p-4 text-sm leading-relaxed text-muted-foreground">
                <Lock aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                <p>
                  You see the question and the job. You never see who asked or what their access
                  needs are.
                </p>
              </div>
            </div>

            {/* Right pane: answer panel. */}
            <div
              className={cn(
                "min-w-0 lg:sticky lg:top-24",
                mobileDetail ? "block" : "hidden lg:block",
              )}
            >
              <section
                aria-labelledby="answer-heading"
                data-inbox-detail="true"
                className="rounded-[28px] border-2 border-brand bg-card p-5 shadow-[0_22px_50px_-26px_rgba(15,118,110,0.45)] sm:p-7"
              >
                <button
                  type="button"
                  onClick={() => setMobileDetail(false)}
                  className="mb-4 inline-flex min-h-[48px] items-center gap-2 rounded-full border border-border bg-card px-4 text-sm font-semibold text-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
                >
                  <ArrowLeft aria-hidden="true" className="size-4" />
                  Back to questions
                </button>

                {!selected ? (
                  <div className="py-8 text-center">
                    <MessageCircleQuestion
                      aria-hidden="true"
                      className="mx-auto size-8 text-brand"
                    />
                    <h2 id="answer-heading" className="mt-3 font-serif text-2xl text-foreground">
                      {data.openCount === 0 ? "No questions need an answer" : "Select a question"}
                    </h2>
                    <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
                      {data.openCount === 0
                        ? "When a candidate asks about one of your jobs, it appears here. New questions arrive on their own."
                        : "Pick a question on the left to read it and answer it."}
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-brand-ink">
                        Answer this question
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {selected.jobTitle} · asked {relativeTime(selected.createdAt)} · A candidate
                      </p>
                    </div>

                    <div className="mt-4 rounded-[20px] border border-border bg-background p-4 sm:p-5">
                      <h2
                        id="answer-heading"
                        className="font-serif text-2xl font-semibold leading-snug text-foreground sm:text-[28px]"
                      >
                        {selected.text}
                      </h2>
                      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
                        {selected.needKey && selected.needLabel ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-warning/60 bg-warning/15 px-3 py-1 text-sm font-semibold text-foreground">
                            {(() => {
                              const Icon = NEED_ICONS[selected.needKey];
                              return <Icon aria-hidden="true" className="size-4" />;
                            })()}
                            {selected.needLabel}
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-full border border-border bg-secondary px-3 py-1 text-sm font-semibold text-foreground">
                            Something else
                          </span>
                        )}
                        <span className="text-sm text-muted-foreground" data-current-state="true">
                          {selected.currentState
                            ? `Currently shown as "${CURRENT_STATE_LABEL[selected.currentState] ?? selected.currentState}"`
                            : "Not linked to a Passport need"}
                        </span>
                      </div>
                    </div>

                    <label
                      htmlFor="answer-text"
                      className="mt-5 block text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground"
                    >
                      Your answer (public)
                    </label>
                    <textarea
                      id="answer-text"
                      value={answerText}
                      onChange={(event) => {
                        setError(null);
                        setAnswerText(event.target.value.slice(0, 600));
                      }}
                      maxLength={600}
                      rows={5}
                      placeholder="Say what is true today. Plain text only."
                      aria-describedby="answer-counter"
                      className="mt-2 min-h-[132px] w-full rounded-2xl border border-border bg-card px-4 py-3 text-base leading-relaxed text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                    />
                    <p
                      id="answer-counter"
                      data-answer-counter="true"
                      className="mt-1 text-right text-xs text-muted-foreground"
                    >
                      {answerText.length} / 600
                    </p>

                    <p
                      id="answer-passport-heading"
                      className="mt-4 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground"
                    >
                      What does this mean for the Passport?
                    </p>
                    <div
                      role="group"
                      aria-labelledby="answer-passport-heading"
                      className="mt-2 flex flex-wrap gap-1 rounded-full border border-border bg-background/60 p-1 sm:inline-flex"
                    >
                      {OUTCOME_OPTIONS.map((option) => {
                        const active = outcome === option.value;
                        const disabled = needMissing && option.value !== "no_change";
                        return (
                          <button
                            key={option.value}
                            type="button"
                            aria-pressed={active}
                            disabled={disabled}
                            data-answer-outcome={option.value}
                            onClick={() => {
                              setError(null);
                              setOutcome(option.value);
                            }}
                            className={cn(
                              "inline-flex min-h-[48px] min-w-[104px] items-center justify-center gap-1.5 rounded-full border px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
                              active
                                ? "border-brand bg-brand text-brand-foreground"
                                : "border-transparent bg-transparent text-foreground hover:bg-secondary",
                            )}
                          >
                            {active ? <Check aria-hidden="true" className="size-4" /> : null}
                            {option.label}
                          </button>
                        );
                      })}
                    </div>

                    <div
                      data-answer-sentence="true"
                      className="mt-4 flex items-start gap-2.5 rounded-2xl border border-brand/30 bg-brand-soft p-4 text-sm leading-relaxed text-brand-ink"
                    >
                      <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                      <p>{sentence}</p>
                    </div>
                    {needUnknown && outcome === "no_change" ? (
                      <p className="mt-2 text-sm font-medium text-destructive">
                        This need is shown as Unknown. Choose Met or Not met before you publish.
                      </p>
                    ) : null}

                    <label className="mt-4 flex min-h-[48px] cursor-pointer items-center gap-3 text-sm text-foreground">
                      <input
                        type="checkbox"
                        checked={confirmed}
                        onChange={(event) => {
                          setError(null);
                          setConfirmed(event.target.checked);
                        }}
                        data-answer-confirm="true"
                        className="size-6 shrink-0 accent-[var(--color-brand)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      />
                      <span>I confirm this answer is accurate. Nirbandha does not verify it.</span>
                    </label>

                    {error ? (
                      <p
                        role="alert"
                        className="mt-3 rounded-xl border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive"
                      >
                        {error}
                      </p>
                    ) : null}

                    <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
                      <button
                        type="button"
                        onClick={() => void saveDraft()}
                        disabled={busy !== null}
                        data-answer-save-draft="true"
                        className="inline-flex min-h-[48px] items-center gap-2 rounded-full border border-border bg-card px-5 text-sm font-semibold text-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                      >
                        <Save aria-hidden="true" className="size-4" />
                        {busy === "draft" ? "Saving…" : "Save draft"}
                      </button>
                      <button
                        type="button"
                        onClick={() => void publish()}
                        disabled={busy !== null}
                        data-answer-publish="true"
                        className="inline-flex min-h-[48px] items-center gap-2 rounded-full border border-brand bg-brand px-5 text-sm font-semibold text-brand-foreground hover:bg-brand/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                      >
                        <Send aria-hidden="true" className="size-4" />
                        {busy === "publish" ? "Publishing…" : "Publish answer"}
                      </button>
                    </div>
                    <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                      Your answer appears in the public thread for every candidate. If you choose
                      Met or Not met, the Passport shows the need with source &ldquo;Employer
                      answered&rdquo; and today&apos;s date. The candidate who asked stays
                      anonymous.
                    </p>
                  </>
                )}
              </section>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
