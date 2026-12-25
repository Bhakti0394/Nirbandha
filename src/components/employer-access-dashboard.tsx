import { useCallback, useEffect, useState } from "react";
import { Accessibility, CheckCircle2, MessageCircleQuestion, TrendingUp } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import { answerAccessNeed, getEmployerAccessInsights } from "@/lib/passport.functions";
import type { EmployerAccessInsights } from "@/lib/passport.server";
import type { AccessFeature } from "@/lib/jobs-data";

/**
 * Employer-facing accessibility score. Every number is computed from this
 * employer's own listings, applications and candidate questions, and each fix
 * names the jobs it applies to.
 */
export function EmployerAccessDashboard() {
  const [data, setData] = useState<EmployerAccessInsights | null>(null);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState<Record<string, { status: "met" | "not_met"; source: string }>>(
    {},
  );
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const result = await getEmployerAccessInsights({ data: undefined });
      if (result.ok) setData(result);
    } catch {
      // Leave the section empty rather than showing invented numbers.
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const submit = async (jobId: string, need: AccessFeature) => {
    const key = `${jobId}:${need}`;
    const entry = draft[key];
    if (!entry) {
      toast.error("Choose whether this need is met first.");
      return;
    }
    setBusy(key);
    try {
      const result = await answerAccessNeed({
        data: { jobId, need, status: entry.status, source: entry.source },
      });
      if (result.ok) {
        toast.success("Answer saved with its source and date");
        setDraft((current) => {
          const next = { ...current };
          delete next[key];
          return next;
        });
        void load();
      } else {
        toast.error(result.error);
      }
    } catch {
      toast.error("Could not save that answer.");
    } finally {
      setBusy(null);
    }
  };

  if (loading) {
    return (
      <section className="mt-8 surface-card p-5 text-sm text-muted-foreground" role="status">
        Calculating your accessibility score…
      </section>
    );
  }
  if (!data) return null;

  const { score } = data;

  return (
    <section aria-labelledby="access-score-heading" className="mt-8 surface-card p-5">
      <h2 id="access-score-heading" className="flex items-center gap-2 text-2xl font-bold">
        <Accessibility aria-hidden="true" className="size-5 text-brand" />
        Accessibility score
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Coverage of six needs candidates must confirm before applying, across your live jobs.
        Answers you give count the same as a listed feature. This score uses your own listings,
        applications and questions only.
      </p>

      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <div>
          <p className="text-3xl font-bold">
            {score.score}%{" "}
            <span className="text-sm font-medium text-muted-foreground">covered</span>
          </p>
          <Progress
            value={score.score}
            className="mt-2"
            aria-label={`Accessibility score ${score.score} percent`}
          />
          <p className="mt-1 text-xs text-muted-foreground">
            {score.answeredSlots} of {score.totalSlots} need slots across {score.publishedJobs} live
            job{score.publishedJobs === 1 ? "" : "s"}
          </p>
        </div>
        <div className="rounded-lg border border-border p-3">
          <p className="flex items-center gap-1.5 text-sm font-semibold">
            <MessageCircleQuestion aria-hidden="true" className="size-4 text-brand" />
            {score.pendingQuestions} unanswered
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Candidate accessibility questions waiting for your answer.
          </p>
        </div>
        <div className="rounded-lg border border-border p-3">
          <p className="flex items-center gap-1.5 text-sm font-semibold">
            <TrendingUp aria-hidden="true" className="size-4 text-brand" />
            {score.unmentionedRequests} requests not mentioned
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Applicant requests your live listings do not mention. This is not proof anyone was
            rejected — it is what candidates see as unknown.
          </p>
        </div>
      </div>

      {score.fixes.length ? (
        <div className="mt-5">
          <h3 className="text-sm font-semibold">Specific fixes, highest evidence first</h3>
          <ul className="mt-2 space-y-2">
            {score.fixes.map((fix) => (
              <li key={fix.need} className="rounded-lg border border-border p-3">
                <p className="text-sm font-semibold">{fix.label}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{fix.detail}</p>
                <p className="mt-1 text-xs text-brand">{fix.impact}</p>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="mt-5 rounded-lg border border-success/40 bg-success/10 p-3">
          <p className="flex items-center gap-2 text-sm font-semibold text-success">
            <CheckCircle2 aria-hidden="true" className="size-4" />
            Every core need is stated or answered on your live jobs.
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Your listings now carry the public “Accessibility commitments: all core needs stated”
            badge, so candidates can see the work you have done.
          </p>
        </div>
      )}

      <div className="mt-6">
        <h3 className="text-sm font-semibold">Candidate questions</h3>
        {data.questions.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">
            No open questions. When a candidate cannot find a need on your listing, it appears here.
          </p>
        ) : (
          <ul className="mt-2 space-y-3">
            {data.questions.map((question) => {
              const key = `${question.jobId}:${question.need}`;
              const entry = draft[key];
              return (
                <li key={key} className="rounded-lg border border-border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold">{question.label}</p>
                      <p className="text-xs text-muted-foreground">
                        {question.jobTitle} • asked by {question.candidateCount} candidate
                        {question.candidateCount === 1 ? "" : "s"} •{" "}
                        {new Date(question.lastAskedAt).toLocaleDateString()}
                      </p>
                    </div>
                    <Badge variant="outline">
                      {question.recheck ? "Recheck requested" : "Needs answer"}
                    </Badge>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {(["met", "not_met"] as const).map((status) => (
                      <Button
                        key={status}
                        type="button"
                        size="sm"
                        variant={entry?.status === status ? "default" : "outline"}
                        aria-pressed={entry?.status === status}
                        onClick={() =>
                          setDraft((current) => ({
                            ...current,
                            [key]: { status, source: current[key]?.source ?? "" },
                          }))
                        }
                      >
                        {status === "met" ? "We provide this" : "We do not provide this"}
                      </Button>
                    ))}
                  </div>
                  <label htmlFor={`source-${key}`} className="mt-2 block text-xs font-medium">
                    Source for this answer (where you checked it)
                  </label>
                  <Textarea
                    id={`source-${key}`}
                    rows={2}
                    className="mt-1"
                    placeholder="e.g. Confirmed with the facilities team, 4 Dec 2026"
                    value={entry?.source ?? ""}
                    onChange={(event) =>
                      setDraft((current) => ({
                        ...current,
                        [key]: {
                          status: current[key]?.status ?? "met",
                          source: event.target.value,
                        },
                      }))
                    }
                  />
                  <Button
                    type="button"
                    size="sm"
                    className="mt-2"
                    disabled={busy === key}
                    onClick={() => submit(question.jobId, question.need)}
                  >
                    {busy === key ? "Saving…" : "Save answer"}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {data.answered.length ? (
        <div className="mt-6">
          <h3 className="text-sm font-semibold">Answers on record</h3>
          <ul className="mt-2 space-y-2 text-xs text-muted-foreground">
            {data.answered.map((answer) => {
              const key = `${answer.jobId}:${answer.key}`;
              return (
                <li
                  key={key}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/70 p-2.5"
                >
                  <div>
                    <span className="font-medium text-foreground">{answer.jobTitle}</span> •{" "}
                    {answer.key.replace(/_/g, " ")} —{" "}
                    {answer.status === "met" ? "provided" : "not provided"} •{" "}
                    {new Date(answer.answeredAt).toLocaleDateString()}
                    {answer.ageLabel ? ` (${answer.ageLabel})` : ""}
                    {answer.needsRecheck ? (
                      <span className="ml-2 inline-flex items-center rounded-full border border-warning/40 bg-warning/15 px-2 py-0.5 text-[11px] font-semibold text-warning">
                        Needs recheck
                      </span>
                    ) : null}
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="min-h-8 text-xs"
                    disabled={busy === key}
                    onClick={async () => {
                      setBusy(key);
                      try {
                        const result = await answerAccessNeed({
                          data: {
                            jobId: answer.jobId,
                            need: answer.key,
                            status: answer.status,
                            source: answer.source,
                          },
                        });
                        if (result.ok) {
                          toast.success("Answer reconfirmed with today's date.");
                          await load();
                        } else {
                          toast.error(result.error);
                        }
                      } catch {
                        toast.error("Could not reconfirm answer.");
                      } finally {
                        setBusy(null);
                      }
                    }}
                  >
                    {busy === key ? "Saving…" : "Reconfirm"}
                  </Button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
