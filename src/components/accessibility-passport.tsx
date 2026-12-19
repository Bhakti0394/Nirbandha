import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  CheckCircle2,
  ChevronDown,
  Clock,
  Info,
  Loader2,
  LogIn,
  MessageCircleQuestion,
  RefreshCw,
  Volume2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAppState } from "@/lib/app-state";
import { useOptionalAuth } from "@/lib/auth-context";
import type { AccessFeature, Job } from "@/lib/jobs-data";
import {
  buildPassport,
  SOURCE_HELP,
  SOURCE_LABELS,
  STATUS_HELP,
  STATUS_LABELS,
  type PassportSource,
} from "@/lib/passport";
import { getJobAccessDetail, requestAccessNeed, voteAccessAnswer } from "@/lib/passport.functions";
import { runHandsFreeAction } from "@/lib/hands-free/actions";
import { NeedsPicker } from "@/components/needs-picker";
import { StatusChip } from "@/components/passport-status";
import { STATUS_VIEW } from "@/lib/passport-view";
import { markProgress } from "@/lib/first-run";
import { cn } from "@/lib/utils";

const STEPS = [
  { title: "Pick your needs", hint: "You state them once." },
  { title: "Read the verdict", hint: "Met, not met, or unknown." },
  { title: "Ask about a gap", hint: "The answer stays public." },
];

const OUTCOMES = ["met", "not_met", "unknown"] as const;
const SOURCES: PassportSource[] = [
  "employer_claim",
  "employer_statement",
  "candidate_confirmed",
  "not_stated",
  "page_check",
];

/**
 * The candidate's Accessibility Passport for one job. Every number and word
 * comes from buildPassport, the same function behind the list strip and the
 * dashboard, so the same job shows the same facts everywhere.
 */
export function AccessibilityPassportCard({ job }: { job: Job }) {
  const { profile } = useAppState();
  const user = useOptionalAuth()?.user;
  const [answers, setAnswers] = useState(job.accessAnswers ?? []);
  const [asked, setAsked] = useState<AccessFeature[]>([]);
  const [canReview, setCanReview] = useState(false);
  const [myVotes, setMyVotes] = useState<Record<string, "confirm" | "dispute">>({});
  const [pendingQuestions, setPendingQuestions] = useState(0);
  const [busy, setBusy] = useState<AccessFeature | null>(null);
  const [voting, setVoting] = useState<AccessFeature | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const cardRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(false);
    async function load() {
      try {
        const result = await getJobAccessDetail({ data: { jobId: job.id } });
        if (cancelled) return;
        if (!result.ok) {
          setLoadError(true);
          return;
        }
        setAnswers(result.answers);
        setAsked(result.askedNeeds);
        setCanReview(result.canReview);
        setMyVotes(result.myVotes);
        setPendingQuestions(result.pendingQuestions);
      } catch {
        if (!cancelled) setLoadError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [job.id, user?.id]);

  const reload = async () => {
    try {
      const result = await getJobAccessDetail({ data: { jobId: job.id } });
      if (!result.ok) {
        setLoadError(true);
        return;
      }
      setAnswers(result.answers);
      setAsked(result.askedNeeds);
      setCanReview(result.canReview);
      setMyVotes(result.myVotes);
      setPendingQuestions(result.pendingQuestions);
      setLoadError(false);
    } catch {
      setLoadError(true);
    }
  };

  const passport = buildPassport(profile.accessibilityPreferences, {
    ...job,
    accessAnswers: answers,
  });

  const isCandidate = user?.role === "candidate" || user?.isAdmin === true;
  const isSample = job.source !== "employer";
  const stage = !passport.hasNeeds ? 0 : passport.unknown > 0 ? 2 : 1;

  const vote = async (need: AccessFeature, choice: "confirm" | "dispute") => {
    setVoting(need);
    try {
      const result = await voteAccessAnswer({ data: { jobId: job.id, need, vote: choice } });
      if (result.ok) {
        toast.success(
          choice === "confirm"
            ? "Thanks. Your confirmation is now counted with the employer answer."
            : "Thanks. Your dispute is now counted with the employer answer.",
        );
        await reload();
      } else {
        toast.error(result.error);
      }
    } catch {
      toast.error("Could not save that review.");
    } finally {
      setVoting(null);
    }
  };

  const ask = async (need: AccessFeature) => {
    if (!user) {
      toast.error("Sign in as a candidate to ask this employer.");
      return;
    }
    setBusy(need);
    try {
      const result = await requestAccessNeed({ data: { jobId: job.id, need } });
      if (result.ok) {
        markProgress({ askedEmployer: true });
        setAsked((current) => (current.includes(need) ? current : [...current, need]));
        setPendingQuestions((current) => current + 1);
        toast.success("Question sent. The answer appears here with its date.");
      } else {
        toast.error(result.error);
      }
    } catch {
      toast.error("Could not send that question. Please try again.");
    } finally {
      setBusy(null);
    }
  };

  const focusFirstUnknown = () => {
    const need = passport.entries.find((entry) => entry.outcome === "unknown")?.key;
    if (!need) return;
    setExpanded((current) => ({ ...current, [need]: true }));
    const target =
      document.getElementById(`passport-ask-${job.id}-${need}`) ??
      document.getElementById(`passport-row-${job.id}-${need}`);
    target?.focus();
    target?.scrollIntoView({ block: "center" });
  };

  const heading = (
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
          Your access, checked per job
        </p>
        <h2 id="passport-heading" className="mt-1 font-serif text-2xl font-normal">
          Accessibility Passport
        </h2>
      </div>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="min-h-11 gap-1.5 text-muted-foreground"
        data-hands-free-action="read_passport"
        onClick={() => runHandsFreeAction("read_passport", "eye")}
      >
        <Volume2 aria-hidden="true" className="size-4" />
        Read aloud
        <kbd className="ml-1 rounded border border-border bg-background px-1 font-mono text-[10px] text-foreground">
          Alt R
        </kbd>
      </Button>
    </div>
  );

  if (loading && answers.length === 0) {
    return (
      <section
        aria-labelledby="passport-heading"
        aria-busy="true"
        data-hands-free-read-target="passport"
        className="surface-card p-5"
      >
        {heading}
        <p role="status" className="sr-only">
          Loading Accessibility Passport…
        </p>
        <div aria-hidden="true" className="mt-4 animate-pulse space-y-2">
          <div className="h-8 w-24 rounded-full bg-muted" />
          <div className="h-7 w-80 max-w-full rounded-lg bg-muted" />
          <div className="grid gap-2 sm:grid-cols-3">
            <div className="h-16 rounded-xl bg-muted" />
            <div className="h-16 rounded-xl bg-muted" />
            <div className="h-16 rounded-xl bg-muted" />
          </div>
          <div className="h-16 rounded-xl bg-muted" />
          <div className="h-16 rounded-xl bg-muted" />
        </div>
      </section>
    );
  }

  return (
    <section
      ref={cardRef}
      aria-labelledby="passport-heading"
      data-hands-free-read-target="passport"
      className="nb-rise surface-card p-5"
    >
      {heading}
      <p className="mt-1 text-sm text-muted-foreground">
        Your needs, checked against this job.{" "}
        <strong className="font-semibold text-foreground">Unknown is not a “no”</strong>: it means
        the employer has not said yet.
      </p>

      <ol aria-label="How the Passport works" className="mt-4 grid gap-2 sm:grid-cols-3">
        {STEPS.map((step, index) => {
          const active = index === stage;
          const done = index < stage;
          return (
            <li
              key={step.title}
              aria-current={active ? "step" : undefined}
              style={{ animationDelay: `${index * 80}ms` }}
              className={cn(
                "nb-rise flex items-start gap-2.5 rounded-xl border px-3 py-2.5 transition-colors",
                active
                  ? "border-brand/60 bg-brand/10"
                  : done
                    ? "border-success/30 bg-success/5"
                    : "border-border bg-secondary/30",
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold",
                  active
                    ? "bg-brand text-[#141817]"
                    : done
                      ? "bg-success/20 text-success"
                      : "bg-muted text-muted-foreground",
                )}
              >
                {done ? <CheckCircle2 className="size-3.5" /> : index + 1}
              </span>
              <span className="min-w-0">
                <span className="block text-xs font-semibold">{step.title}</span>
                <span className="mt-0.5 block text-[11px] text-muted-foreground">{step.hint}</span>
              </span>
            </li>
          );
        })}
      </ol>

      {loadError ? (
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-warning/50 bg-warning/10 px-3 py-2.5 text-sm"
        >
          <Info aria-hidden="true" className="size-4 text-warning" />
          <span className="min-w-0 flex-1">
            Could not load the latest answers. The listing details below are still shown.
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="min-h-11 gap-1.5"
            onClick={() => void reload()}
          >
            <RefreshCw aria-hidden="true" className="size-3.5" />
            Try again
          </Button>
        </div>
      ) : null}

      {passport.hasNeeds ? (
        <>
          {/* The summary line is the biggest thing on the card: the five-second answer. */}
          <div className="mt-4 rounded-xl border border-border bg-secondary/30 px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <p
                className="font-serif text-2xl leading-tight text-foreground"
                data-passport-summary="true"
              >
                {passport.summary}
              </p>
              {passport.unknown > 0 ? (
                <Button
                  type="button"
                  className="min-h-11 gap-1.5"
                  onClick={focusFirstUnknown}
                  data-passport-primary="ask"
                >
                  <MessageCircleQuestion aria-hidden="true" className="size-4" />
                  Ask the employer
                </Button>
              ) : passport.notMet === 0 ? (
                <Button asChild className="min-h-11 gap-1.5" data-passport-primary="apply">
                  <Link to="/apply/$jobId" params={{ jobId: job.id }}>
                    Apply with your needs
                  </Link>
                </Button>
              ) : null}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              {OUTCOMES.map((outcome) => {
                const count =
                  outcome === "met"
                    ? passport.met
                    : outcome === "not_met"
                      ? passport.notMet
                      : passport.unknown;
                return (
                  <span key={outcome} className="inline-flex items-center gap-1.5 text-foreground">
                    <span
                      aria-hidden="true"
                      className={cn("size-2 rounded-full", STATUS_VIEW[outcome].dotClass)}
                    />
                    {STATUS_LABELS[outcome]}: {count}
                  </span>
                );
              })}
              <span aria-hidden="true">•</span>
              <span>Unknown is never counted as met or as not met.</span>
            </div>
          </div>

          {passport.noInfo ? (
            <p className="mt-3 flex items-start gap-2 rounded-xl border border-dashed border-warning/60 bg-warning/5 px-3 py-2.5 text-sm">
              <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" />
              <span>
                <strong className="font-semibold">No accessibility information yet.</strong> This
                employer has not listed or answered any support for this role. You can ask about the
                unknown needs below.
              </span>
            </p>
          ) : null}

          {pendingQuestions > 0 ? (
            <p
              aria-live="polite"
              className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground"
            >
              <Clock aria-hidden="true" className="size-3.5" />
              {pendingQuestions} question{pendingQuestions === 1 ? "" : "s"} waiting for this
              employer.
            </p>
          ) : null}

          {/* One-tap legend for the status words and source words. */}
          <details className="group mt-3 rounded-xl border border-border bg-card/40">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <Info aria-hidden="true" className="size-4 text-brand" />
              What the words mean
              <ChevronDown
                aria-hidden="true"
                className="ml-auto size-4 transition-transform group-open:rotate-180"
              />
            </summary>
            <div className="border-t border-border px-3 py-3 text-xs">
              <ul className="space-y-1.5">
                {OUTCOMES.map((outcome) => (
                  <li key={outcome} className="flex flex-wrap items-start gap-2">
                    <StatusChip outcome={outcome} />
                    <span className="min-w-0 flex-1 text-muted-foreground">
                      {STATUS_HELP[outcome]}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 font-semibold">Where the information comes from</p>
              <ul className="mt-1 space-y-1 text-muted-foreground">
                {SOURCES.map((source) => (
                  <li key={source}>
                    <span className="font-medium text-foreground">{SOURCE_LABELS[source]}:</span>{" "}
                    {SOURCE_HELP[source]}
                  </li>
                ))}
              </ul>
            </div>
          </details>

          <ul id="ask-employer" className="mt-4 space-y-2">
            {passport.entries.map((entry, index) => {
              const view = STATUS_VIEW[entry.outcome];
              const open = expanded[entry.key] === true;
              const panelId = `passport-panel-${job.id}-${entry.key}`;
              const alreadyAsked = asked.includes(entry.key);
              const confirms = entry.answer?.confirms ?? 0;
              const disputes = entry.answer?.disputes ?? 0;
              return (
                <li
                  key={entry.key}
                  style={{ animationDelay: `${80 + index * 55}ms` }}
                  className={cn(
                    "nb-rise rounded-xl border border-l-[3px] border-border bg-card/40",
                    view.edgeClass,
                  )}
                >
                  <button
                    type="button"
                    id={`passport-row-${job.id}-${entry.key}`}
                    aria-expanded={open}
                    aria-controls={panelId}
                    onClick={() => setExpanded((current) => ({ ...current, [entry.key]: !open }))}
                    className="flex min-h-11 w-full items-start gap-2 rounded-xl px-3.5 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="break-words font-semibold">
                          {entry.label}
                          <span className="sr-only">: </span>
                        </span>
                        <StatusChip outcome={entry.outcome} />
                        <span className="sr-only">. </span>
                      </span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                        <span>
                          {entry.sourceLabel}
                          {entry.sourceNote ? ` (${entry.sourceNote})` : ""}, {entry.dateLabel}
                        </span>
                        {entry.stale ? (
                          <span className="inline-flex items-center rounded-full border border-warning/50 bg-warning/10 px-2 py-0.5 font-semibold text-foreground">
                            Stale, older than a year
                          </span>
                        ) : null}
                        {entry.contested ? (
                          <span className="inline-flex items-center rounded-full border border-destructive/40 bg-destructive/10 px-2 py-0.5 font-semibold text-foreground">
                            Disputed by applied candidates
                          </span>
                        ) : null}
                      </span>
                    </span>
                    <ChevronDown
                      aria-hidden="true"
                      className={cn(
                        "mt-1 size-4 shrink-0 text-muted-foreground transition-transform",
                        open && "rotate-180",
                      )}
                    />
                    <span className="sr-only">{open ? "Hide details" : "Show details"}</span>
                  </button>

                  <div id={panelId} hidden={!open} className="px-3.5 pb-3.5">
                    <p className="text-sm">{entry.detail}</p>
                    <dl className="mt-2 grid gap-x-6 gap-y-1 text-xs sm:grid-cols-[auto_1fr]">
                      <dt className="font-semibold">Source</dt>
                      <dd className="min-w-0 break-words text-muted-foreground">
                        {entry.sourceLabel}: {SOURCE_HELP[entry.source]}
                      </dd>
                      <dt className="font-semibold">Date</dt>
                      <dd className="text-muted-foreground">{entry.dateLabel}</dd>
                      {entry.sourceNote ? (
                        <>
                          <dt className="font-semibold">Note</dt>
                          <dd className="min-w-0 break-words text-muted-foreground">
                            {entry.sourceNote}
                          </dd>
                        </>
                      ) : null}
                    </dl>
                    {entry.note ? (
                      <p className="mt-2 text-xs text-muted-foreground">{entry.note}</p>
                    ) : null}
                    {entry.answer ? (
                      <div className="mt-2 space-y-1 text-xs text-muted-foreground">
                        <p>
                          {confirms} applied candidate{confirms === 1 ? "" : "s"} confirmed •{" "}
                          {disputes} disputed. When disputes outnumber confirmations, the answer is
                          not counted as met or not met.
                        </p>
                      </div>
                    ) : null}

                    {entry.answer && canReview && !entry.stale ? (
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <span className="text-xs text-muted-foreground">
                          You applied here. Did this match your experience?
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          variant={myVotes[entry.key] === "confirm" ? "default" : "outline"}
                          aria-pressed={myVotes[entry.key] === "confirm"}
                          disabled={voting === entry.key}
                          className="min-h-11"
                          onClick={() => vote(entry.key, "confirm")}
                        >
                          Confirm
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant={myVotes[entry.key] === "dispute" ? "destructive" : "outline"}
                          aria-pressed={myVotes[entry.key] === "dispute"}
                          disabled={voting === entry.key}
                          className="min-h-11"
                          onClick={() => vote(entry.key, "dispute")}
                        >
                          Dispute
                        </Button>
                      </div>
                    ) : entry.answer && !canReview ? (
                      <p className="mt-2 text-xs text-muted-foreground">
                        Only candidates who applied to this job can confirm or dispute this answer.
                      </p>
                    ) : null}
                  </div>

                  {entry.outcome === "unknown" ? (
                    <div className="px-3.5 pb-3.5">
                      {isSample ? (
                        <p className="text-xs text-muted-foreground">
                          This demo listing has no employer account to answer.{" "}
                          <Link
                            to="/jobs"
                            search={{ q: "" }}
                            className="font-semibold text-foreground underline decoration-brand underline-offset-2"
                          >
                            Try a posted role to ask a real employer
                          </Link>
                          .
                        </p>
                      ) : alreadyAsked ? (
                        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          <p className="flex items-center gap-1.5">
                            <Clock aria-hidden="true" className="size-3.5" />
                            Question sent. The answer appears here with its date.
                          </p>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="min-h-11 gap-1.5"
                            onClick={() => void reload()}
                          >
                            <RefreshCw aria-hidden="true" className="size-3.5" />
                            Refresh
                          </Button>
                        </div>
                      ) : !user ? (
                        <Button asChild size="sm" variant="outline" className="min-h-11 gap-1.5">
                          <Link to="/login">
                            <LogIn aria-hidden="true" className="size-3.5" />
                            Sign in to ask
                          </Link>
                        </Button>
                      ) : !isCandidate ? (
                        <p className="text-xs text-muted-foreground">
                          Sign in with a candidate account to ask this employer.
                        </p>
                      ) : (
                        <Button
                          type="button"
                          id={`passport-ask-${job.id}-${entry.key}`}
                          size="sm"
                          className="min-h-11 gap-1.5"
                          disabled={busy === entry.key}
                          onClick={() => ask(entry.key)}
                        >
                          {busy === entry.key ? (
                            <Loader2 aria-hidden="true" className="size-3.5 animate-spin" />
                          ) : (
                            <MessageCircleQuestion aria-hidden="true" className="size-3.5" />
                          )}
                          {busy === entry.key ? "Sending…" : "Ask this employer"}
                        </Button>
                      )}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>

          <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <span>Every claim names its source and date. Nothing here is guessed.</span>
            <span aria-hidden="true">•</span>
            <span>Nirbandha does not verify employer claims.</span>
          </p>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <NeedsPicker compact />
            {passport.unknown === 0 ? (
              <Button asChild size="sm" variant="ghost" className="min-h-11 gap-1 text-foreground">
                <Link to="/apply/$jobId" params={{ jobId: job.id }}>
                  Apply with your needs
                  <span aria-hidden="true">→</span>
                </Link>
              </Button>
            ) : null}
          </div>
        </>
      ) : (
        <div className="mt-4 rounded-xl border border-dashed border-brand/40 bg-brand/5 p-4">
          <p className="text-sm font-semibold">Step 1: pick the support you need</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Choose needs once. Every job then shows met, not met or unknown for you.
          </p>
          <div className="mt-3">
            <NeedsPicker inline />
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            No account needed. You can also{" "}
            <Link
              to="/profile"
              className="font-semibold text-foreground underline decoration-brand underline-offset-2"
            >
              review these in your profile
            </Link>{" "}
            later.
          </p>
        </div>
      )}
    </section>
  );
}

/** Used by the structured job view so it shows the same cards as the job page list. */
export function PassportEntryList({ job, needs }: { job: Job; needs: string[] }) {
  const passport = buildPassport(needs, job);
  if (!passport.hasNeeds) return null;
  return (
    <div>
      <p className="text-sm font-semibold">{passport.summary}</p>
      <ul className="mt-2 space-y-1.5">
        {passport.entries.map((entry) => (
          <li key={entry.key} className="flex flex-wrap items-start gap-2 text-sm">
            <StatusChip outcome={entry.outcome} />
            <span className="min-w-0 flex-1">
              <span className="font-medium">{entry.label}</span>
              <span className="block text-xs text-muted-foreground">
                {entry.sourceLabel}, {entry.dateLabel}
                {entry.stale ? " • stale" : ""}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
