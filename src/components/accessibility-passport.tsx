import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  CheckCircle2,
  CircleHelp,
  Clock,
  MessageCircleQuestion,
  Volume2,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAppState } from "@/lib/app-state";
import { useOptionalAuth } from "@/lib/auth-context";
import type { Job } from "@/lib/jobs-data";
import { buildPassport, type NeedOutcome } from "@/lib/passport";
import { getJobAccessDetail, requestAccessNeed, voteAccessAnswer } from "@/lib/passport.functions";
import { runHandsFreeAction } from "@/lib/hands-free/actions";
import type { AccessFeature } from "@/lib/jobs-data";
import { NeedsPicker } from "@/components/needs-picker";

const OUTCOME_VIEW: Record<
  NeedOutcome,
  { label: string; className: string; icon: typeof CheckCircle2 }
> = {
  met: { label: "Met", className: "bg-success/15 text-success", icon: CheckCircle2 },
  not_met: { label: "Not met", className: "bg-destructive/10 text-destructive", icon: XCircle },
  unknown: { label: "Unknown", className: "bg-warning/15 text-warning", icon: CircleHelp },
};

/**
 * The candidate's Accessibility Passport for one job: each need they stated is
 * shown as met, not met or unknown. Unknown needs can be asked about once and
 * the employer's answer is saved with its source and date for everyone.
 */
export function AccessibilityPassportCard({ job }: { job: Job }) {
  const { profile } = useAppState();
  const user = useOptionalAuth()?.user;
  const [answers, setAnswers] = useState(job.accessAnswers ?? []);
  const [asked, setAsked] = useState<AccessFeature[]>([]);
  const [canReview, setCanReview] = useState(false);
  const [myVotes, setMyVotes] = useState<Record<string, "confirm" | "dispute">>({});
  const [busy, setBusy] = useState<AccessFeature | null>(null);
  const [voting, setVoting] = useState<AccessFeature | null>(null);

  const reload = async () => {
    try {
      const result = await getJobAccessDetail({ data: { jobId: job.id } });
      if (!result.ok) return;
      setAnswers(result.answers);
      setAsked(result.askedNeeds);
      setCanReview(result.canReview);
      setMyVotes(result.myVotes);
    } catch {
      // The listing still renders with employer-provided information.
    }
  };

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const result = await getJobAccessDetail({ data: { jobId: job.id } });
        if (cancelled || !result.ok) return;
        setAnswers(result.answers);
        setAsked(result.askedNeeds);
        setCanReview(result.canReview);
        setMyVotes(result.myVotes);
      } catch {
        // The listing still renders with employer-provided information.
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [job.id]);

  const passport = buildPassport(profile.accessibilityPreferences, {
    ...job,
    accessAnswers: answers,
  });

  const vote = async (need: AccessFeature, choice: "confirm" | "dispute") => {
    setVoting(need);
    try {
      const result = await voteAccessAnswer({ data: { jobId: job.id, need, vote: choice } });
      if (result.ok) {
        toast.success(
          choice === "confirm"
            ? "Thanks — your confirmation is now counted with the employer answer."
            : "Thanks — your dispute is now counted with the employer answer.",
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
        setAsked((current) => (current.includes(need) ? current : [...current, need]));
        toast.success("Question sent. The employer's answer will appear here with its date.");
      } else {
        toast.error(result.error);
      }
    } catch {
      toast.error("Could not send that question. Please try again.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <section
      aria-labelledby="passport-heading"
      data-hands-free-read-target="passport"
      className="surface-card p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h2 id="passport-heading" className="text-xl font-semibold">
          Your Accessibility Passport
        </h2>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="min-h-9 gap-1.5"
          data-hands-free-action="read_passport"
          onClick={() => runHandsFreeAction("read_passport", "eye")}
        >
          <Volume2 aria-hidden="true" className="size-4" />
          Read Passport aloud
          <kbd className="ml-1 rounded border border-border bg-muted px-1 font-mono text-[10px]">
            Alt R
          </kbd>
        </Button>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        Your stated needs checked against this job: met, not met, or unknown. Unknown is not a “no”
        — it means the employer has not said, and you can ask once.
      </p>

      {passport.hasNeeds ? (
        <>
          <p className="mt-3 text-sm">
            <strong>{passport.met}</strong> met • <strong>{passport.notMet}</strong> not met •{" "}
            <strong>{passport.unknown}</strong> unknown
          </p>
          <ul className="mt-4 space-y-2">
            {passport.entries.map((entry) => {
              const view = OUTCOME_VIEW[entry.outcome];
              const Icon = view.icon;
              const alreadyAsked = asked.includes(entry.key);
              return (
                <li key={entry.key} className="rounded-lg border border-border p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-medium">{entry.label}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">{entry.detail}</p>
                      {entry.source ? (
                        <p className="mt-1 text-xs">
                          <span className="font-semibold">Source:</span> {entry.source}
                          {entry.date ? ` • ${new Date(entry.date).toLocaleDateString()}` : ""}
                          {entry.ageLabel ? ` (${entry.ageLabel})` : ""}
                        </p>
                      ) : null}
                      {entry.answer ? (
                        <div className="mt-1 space-y-1 text-xs text-muted-foreground">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-semibold text-foreground">Employer statement</p>
                            {entry.needsRecheck ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-warning/40 bg-warning/15 px-2 py-0.5 text-[11px] font-semibold text-warning">
                                <Clock aria-hidden="true" className="size-3" />
                                Needs recheck
                              </span>
                            ) : null}
                          </div>
                          <p>
                            {entry.answer.confirms ?? 0} applied candidate
                            {(entry.answer.confirms ?? 0) === 1 ? "" : "s"} confirmed •{" "}
                            {entry.answer.disputes ?? 0} disputed
                          </p>
                        </div>
                      ) : null}
                    </div>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${view.className}`}
                    >
                      <Icon aria-hidden="true" className="size-3.5" />
                      {view.label}
                    </span>
                  </div>
                  {entry.answer && canReview ? (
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
                        onClick={() => vote(entry.key, "dispute")}
                      >
                        Dispute
                      </Button>
                    </div>
                  ) : entry.answer ? (
                    <p className="mt-2 text-xs text-muted-foreground">
                      Only candidates who applied to this job can confirm or dispute this answer.
                    </p>
                  ) : null}
                  {entry.outcome === "unknown" || entry.needsRecheck ? (
                    job.source === "employer" ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="mt-2 min-h-9 gap-1.5"
                        disabled={alreadyAsked || busy === entry.key}
                        onClick={() => ask(entry.key)}
                      >
                        <MessageCircleQuestion aria-hidden="true" className="size-3.5" />
                        {alreadyAsked
                          ? entry.needsRecheck
                            ? "Recheck requested"
                            : "Question sent"
                          : busy === entry.key
                            ? "Sending…"
                            : entry.needsRecheck
                              ? "Ask to recheck"
                              : "Ask this employer"}
                      </Button>
                    ) : entry.outcome === "unknown" ? (
                      <p className="mt-2 text-xs text-muted-foreground">
                        This is a sample listing with no employer account to answer.
                      </p>
                    ) : null
                  ) : null}
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <div className="mt-3">
          <NeedsPicker />
          <p className="mt-2 text-xs text-muted-foreground">
            No account needed. You can also{" "}
            <Link to="/profile" className="font-semibold text-brand hover:underline">
              review these in your profile
            </Link>{" "}
            later.
          </p>
        </div>
      )}
    </section>
  );
}
