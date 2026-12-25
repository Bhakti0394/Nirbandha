import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import type { AccessFeature, Job } from "@/lib/jobs-data";
import type { AccessAnswer } from "@/lib/passport";
import { getJobAccessDetail, requestAccessNeed } from "@/lib/passport.functions";
import { markProgress } from "@/lib/first-run";
import { useOptionalAuth } from "@/lib/auth-context";

/**
 * Loads the shared Passport answers for one job and sends candidate questions
 * through the existing server function. All inputs (Passport card, verdict
 * bar, Ask-the-employer dialog) use this one state, so a question sent from
 * one place is shown everywhere on the page.
 */
export function useJobAccess(job: Job) {
  const user = useOptionalAuth()?.user;
  const [answers, setAnswers] = useState<AccessAnswer[]>(job.accessAnswers ?? []);
  const [asked, setAsked] = useState<AccessFeature[]>([]);
  const [canReview, setCanReview] = useState(false);
  const [myVotes, setMyVotes] = useState<Record<string, "confirm" | "dispute">>({});
  const [pendingQuestions, setPendingQuestions] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [asking, setAsking] = useState(false);

  const load = useCallback(async () => {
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
  }, [job.id]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void load().finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [load, user?.id]);

  const askNeeds = useCallback(
    async (
      needs: AccessFeature[],
      question?: string,
    ): Promise<{ ok: boolean; sent: number; error?: string }> => {
      if (!user) {
        const error = "Sign in as a candidate to ask this employer.";
        toast.error(error);
        return { ok: false, sent: 0, error };
      }
      if (!needs.length) return { ok: false, sent: 0 };
      setAsking(true);
      let sent = 0;
      let lastError: string | undefined;
      try {
        for (const need of needs) {
          const result = await requestAccessNeed({
            data: { jobId: job.id, need, question },
          });
          if (result.ok) {
            sent += 1;
            setAsked((current) => (current.includes(need) ? current : [...current, need]));
          } else {
            lastError = result.error;
          }
        }
        if (sent > 0) {
          markProgress({ askedEmployer: true });
          setPendingQuestions((current) => current + sent);
          toast.success(
            sent === 1
              ? "Question sent. The answer appears here with its date."
              : `${sent} questions sent. Answers appear here with their dates.`,
          );
          await load();
        } else if (lastError) {
          toast.error(lastError);
        }
        return { ok: sent > 0, sent, ...(lastError ? { error: lastError } : {}) };
      } catch {
        const error = "Could not send that question. Please try again.";
        toast.error(error);
        return { ok: false, sent, error };
      } finally {
        setAsking(false);
      }
    },
    [job.id, user, load],
  );

  return {
    answers,
    asked,
    pendingQuestions,
    canReview,
    myVotes,
    loading,
    loadError,
    reload: load,
    asking,
    askNeeds,
    user,
  };
}
