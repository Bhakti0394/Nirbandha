import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { compareSemanticSkills } from "@/lib/ai.functions";
import type { Profile } from "@/lib/app-state";
import type { Job } from "@/lib/jobs-data";
import { scoreJob } from "@/lib/matching";
import { buildPassport } from "@/lib/passport";
import {
  buildSemanticRequest,
  rankSemanticMatches,
  SEMANTIC_JOB_LIMIT,
  type SemanticResult,
} from "@/lib/semantic-matching";

/**
 * Candidate-only opt-in recommendations. The ordinary Jobs list and its access
 * passport ordering remain untouched; no employer sees or acts on these scores.
 */
export function SemanticJobRecommendations({ jobs, profile }: { jobs: Job[]; profile: Profile }) {
  const shortlist = jobs.slice(0, SEMANTIC_JOB_LIMIT);
  const request = useMemo(() => buildSemanticRequest(profile.skills, jobs), [profile.skills, jobs]);
  const key = JSON.stringify([shortlist.map((job) => job.id), request]);
  const compare = useServerFn(compareSemanticSkills);
  const [pending, setPending] = useState(false);
  const [answer, setAnswer] = useState<{ key: string; result: SemanticResult } | null>(null);
  const result = answer?.key === key ? answer.result : null;

  const ranked = result ? rankSemanticMatches(request, result, shortlist.map((job) => {
    const match = scoreJob(profile, job);
    return {
      total: match.total,
      skills: match.skills,
      experience: match.experience,
      career: match.career,
      workPreference: match.workPreference,
      educationBonus: (profile.education || "").trim() || (profile.certifications || "").trim() ? 3 : 0,
      required: job.requiredSkills,
      preferred: job.preferredSkills,
      matchedRequired: match.matchedRequired,
      matchedPreferred: match.matchedPreferred,
    };
  })) : [];

  async function run() {
    if (pending || !request.skills.length || !request.jobs.length) return;
    setPending(true);
    setAnswer(null);
    try {
      const response = await compare({ data: request });
      setAnswer({ key, result: response });
    } catch {
      setAnswer({ key, result: { source: "rules", reason: "Could not reach AI. Showing rule-based results." } });
    } finally {
      setPending(false);
    }
  }

  return (
    <section aria-labelledby="semantic-match-heading" className="mb-4 rounded-[24px] border border-border bg-card p-5 sm:p-6">
      <h3 id="semantic-match-heading" className="font-serif text-xl font-semibold text-foreground">
        AI-powered job matching
      </h3>
      <p className="mt-2 text-sm text-muted-foreground">
        Compare your skills with the first {shortlist.length} jobs in these results. Gemini checks
        equivalent and transferable skills; your experience and work preferences refine the score.
        Your access needs are assessed separately, never used to penalize your skills.
      </p>
      <p className="mt-2 text-sm text-muted-foreground">
        When you choose to analyze, only up to 40 saved skill labels and the jobs’ skill requirements
        are sent to Gemini. Your raw resume, contact details and accessibility preferences stay private.
      </p>
      {!request.skills.length ? (
        <p className="mt-3 text-sm">
          <Link to="/profile" className="underline">Add skills in your profile</Link> to compare jobs.
        </p>
      ) : null}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button type="button" className="min-h-[48px] rounded-full"
          disabled={pending || !request.skills.length || !request.jobs.length} onClick={run}>
          {pending ? "Analyzing skills…" : result ? "Analyze again" : "Analyze my job matches"}
        </Button>
        {result ? (
          <Button type="button" variant="outline" className="min-h-[48px] rounded-full" onClick={() => setAnswer(null)}>
            Hide AI recommendations
          </Button>
        ) : null}
      </div>
      <div role="status" aria-live="polite" className="mt-3 text-sm text-muted-foreground">
        {pending ? "Comparing occupational skills. You can continue browsing." : null}
        {result?.source === "gemini" ? "Gemini analysis complete. These scores are guidance, not employer decisions." : null}
        {result?.source === "rules" ? "Rule-based fallback: " + result.reason : null}
      </div>
      {ranked.length ? (
        <ol aria-label="Personalized job recommendations" className="mt-4 grid gap-3">
          {ranked.map((rank) => {
            const job = shortlist[rank.job]!;
            const passport = buildPassport(profile.accessibilityPreferences, job);
            return (
              <li key={job.id} className="rounded-xl border border-border bg-background p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <Link to="/jobs/$jobId" params={{ jobId: job.id }}
                      className="inline-flex min-h-[48px] items-center font-semibold underline">
                      {job.title}
                    </Link>
                    <p className="text-sm text-muted-foreground">{job.company} · {job.workMode}</p>
                  </div>
                  <p className="font-semibold text-foreground">
                    {rank.score}% {result?.source === "gemini" ? "AI-assisted match" : "rule-based match"}
                  </p>
                </div>
                {rank.evidence.length ? (
                  <ul className="mt-3 space-y-1 text-sm">
                    {rank.evidence.map((evidence) => (
                      <li key={evidence.requirement + evidence.skill}>
                        {evidence.skill} → {evidence.requirement} ({evidence.relation === "equivalent" ? "AI-inferred equivalent" : "transferable, partial credit"})
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-sm text-muted-foreground">No additional skill relationships to display.</p>
                )}
                <p className="mt-2 text-sm">
                  {rank.missing.length ? "Skills to verify or develop: " + rank.missing.join(", ") : job.requiredSkills.length ? "All listed required skills matched." : "No required skills listed."}
                </p>
                <p className="mt-2 text-sm text-muted-foreground">
                  Workplace support: {passport.hasNeeds
                    ? passport.met + " met · " + passport.notMet + " not met · " + passport.unknown + " unknown"
                    : "Set your access needs to compare employer-stated support."}
                </p>
              </li>
            );
          })}
        </ol>
      ) : null}
    </section>
  );
}
