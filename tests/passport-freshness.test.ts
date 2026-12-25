import { beforeAll, describe, expect, it } from "vitest";
import { getDatabase, registerAccountHandler } from "@/lib/auth.server";
import { createJobHandler, publishJobHandler } from "@/lib/jobs.server";
import { JOBS } from "@/lib/jobs-data";
import { buildPassport, DEFAULT_ANSWER_STALE_DAYS, getAnswerFreshness } from "@/lib/passport";
import {
  answerAccessNeedHandler,
  getEmployerAccessInsightsHandler,
  getJobAccessDetailHandler,
  requestAccessNeedHandler,
} from "@/lib/passport.server";

describe("Answer freshness & recheck (Feature 2)", () => {
  it("computes boundary freshness at 180 vs 181 days without changing met/not_met outcome", () => {
    const now = new Date("2026-12-25T00:00:00.000Z");
    const day180 = new Date(now.getTime() - 180 * 86_400_000).toISOString();
    const day181 = new Date(now.getTime() - 181 * 86_400_000).toISOString();

    const fresh = getAnswerFreshness(day180, now, DEFAULT_ANSWER_STALE_DAYS);
    expect(fresh?.ageDays).toBe(180);
    expect(fresh?.isStale).toBe(false);

    const stale = getAnswerFreshness(day181, now, DEFAULT_ANSWER_STALE_DAYS);
    expect(stale?.ageDays).toBe(181);
    expect(stale?.isStale).toBe(true);

    const passport = buildPassport(
      ["written_instructions"],
      {
        ...JOBS[0]!,
        accessAnswers: [
          {
            key: "written_instructions",
            status: "met",
            source: "HR team",
            answeredAt: day181,
          },
        ],
      },
      { now },
    );
    expect(passport.entries[0]?.outcome).toBe("met");
    expect(passport.entries[0]?.needsRecheck).toBe(true);
    expect(passport.entries[0]?.ageDays).toBe(181);
  });

  describe("server stale re-ask and reconfirm flow", () => {
    let employerToken: string;
    let candidateToken: string;
    let jobId: string;

    beforeAll(async () => {
      const stamp = Date.now();
      const empEmail = `f2_emp_${stamp}@company.org`;
      const candEmail = `f2_cand_${stamp}@jobseeker.in`;

      const emp = await registerAccountHandler({
        fullName: "Freshness Employer",
        email: empEmail,
        password: "StrongPassword123!",
        role: "employer",
        companyName: "Freshness Co",
      });
      expect(emp.ok).toBe(true);
      employerToken = emp.token!;

      const db = await getDatabase();
      db.prepare("UPDATE users SET employer_status = 'approved' WHERE email = ?").run(empEmail);

      const created = await createJobHandler(
        {
          title: "Freshness Test Role",
          company: "Freshness Co",
          description: "Testing stale passport answer rechecks.",
          location: "Pune",
          workMode: "Remote",
          employmentType: "Full-time",
          experienceLevel: "Fresher",
          skills: ["TypeScript"],
          accessibilityFeatures: [],
          inclusionFeatures: [],
          status: "draft",
        },
        employerToken,
      );
      if (!created.ok) throw new Error(created.error);
      jobId = created.job.id;
      expect((await publishJobHandler({ jobId }, employerToken)).ok).toBe(true);

      const cand = await registerAccountHandler({
        fullName: "Freshness Candidate",
        email: candEmail,
        password: "StrongPassword123!",
        role: "candidate",
      });
      expect(cand.ok).toBe(true);
      candidateToken = cand.token!;
    });

    it("rejects re-asking a fresh answer, allows re-asking a stale answer, and updates date on reconfirm", async () => {
      // Answer is freshly saved today
      const ans = await answerAccessNeedHandler(
        { jobId, need: "captioned_meetings", status: "met", source: "Captions enabled" },
        employerToken,
      );
      expect(ans.ok).toBe(true);

      // Fresh answer cannot be re-asked
      const freshAsk = await requestAccessNeedHandler(
        { jobId, need: "captioned_meetings" },
        candidateToken,
      );
      expect(freshAsk.ok).toBe(false);

      // Backdate answer to 200 days ago -> becomes stale
      const db = await getDatabase();
      const oldDate = new Date(Date.now() - 200 * 86_400_000).toISOString();
      db.prepare("UPDATE job_access_answers SET answered_at = ? WHERE job_id = ? AND need = ?").run(
        oldDate,
        jobId,
        "captioned_meetings",
      );

      // Candidate can now re-ask
      const staleAsk = await requestAccessNeedHandler(
        { jobId, need: "captioned_meetings" },
        candidateToken,
      );
      expect(staleAsk.ok).toBe(true);

      const detail = await getJobAccessDetailHandler(jobId, candidateToken);
      expect(detail.ok).toBe(true);
      if (detail.ok) {
        expect(detail.askedNeeds).toContain("captioned_meetings");
        expect(detail.pendingQuestions).toBeGreaterThanOrEqual(1);
      }

      const insights = await getEmployerAccessInsightsHandler(employerToken);
      expect(insights.ok).toBe(true);
      if (insights.ok) {
        const q = insights.questions.find(
          (item) => item.jobId === jobId && item.need === "captioned_meetings",
        );
        expect(q).toBeDefined();
        expect(q?.recheck).toBe(true);
      }

      // Employer reconfirms -> updates answeredAt to today and clears recheck
      const reconfirmed = await answerAccessNeedHandler(
        { jobId, need: "captioned_meetings", status: "met", source: "Captions still enabled" },
        employerToken,
      );
      expect(reconfirmed.ok).toBe(true);
      if (reconfirmed.ok) {
        const freshness = getAnswerFreshness(reconfirmed.answer.answeredAt);
        expect(freshness?.isStale).toBe(false);
        expect(freshness?.ageDays).toBe(0);
      }
    });
  });
});
