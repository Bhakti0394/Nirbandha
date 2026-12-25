import { describe, it, expect, beforeAll } from "vitest";
import { getDatabase, registerAccountHandler } from "@/lib/auth.server";
import { submitFeedbackHandler } from "@/lib/feedback.server";
import {
  applyToJobHandler,
  createJobHandler,
  publishJobHandler,
  listPublicJobsHandler,
  getSessionUser,
} from "@/lib/jobs.server";
import {
  answerAccessNeedHandler,
  getEmployerAccessInsightsHandler,
  getJobAccessDetailHandler,
  privateHost,
  requestAccessNeedHandler,
  scanHtml,
  validateScanUrl,
  voteAccessAnswerHandler,
} from "@/lib/passport.server";
import {
  buildPassport,
  employerAccessScore,
  hasAccessCommitment,
  jobTrust,
  TRUST_LEVELS,
} from "@/lib/passport";
import { employerJobToJob, JOBS } from "@/lib/jobs-data";

const SOURCE = "Confirmed with facilities on 4 Dec 2026";

describe("Accessibility Passport logic", () => {
  it("marks each stated need met, not met or unknown", () => {
    const job = { ...JOBS[0]!, access: ["remote_work" as const] };
    const passport = buildPassport(["remote_work", "step_free_access", "captioned_meetings"], {
      ...job,
      accessAnswers: [
        {
          key: "captioned_meetings",
          status: "not_met",
          source: SOURCE,
          answeredAt: "2026-12-04T00:00:00.000Z",
        },
      ],
    });
    expect(passport.met).toBe(1);
    expect(passport.notMet).toBe(1);
    expect(passport.unknown).toBe(1);
    expect(passport.entries.find((e) => e.key === "captioned_meetings")?.source).toBe(SOURCE);
    expect(passport.unanswered).toEqual(["step_free_access"]);
  });

  it("does not call a need met when only an employer answer says so until stored", () => {
    const passport = buildPassport(["written_instructions"], JOBS[0]!);
    expect(passport.entries[0]?.outcome).toBe("unknown");
  });

  it("earns trust from evidence, not from an employer claim alone", () => {
    const claimOnly = jobTrust({ ...JOBS[0]!, access: ["screen_reader"] });
    expect(claimOnly.level).toBe(1);
    expect(claimOnly.label).toBe(TRUST_LEVELS[1].label);
    expect(claimOnly.confirmations).toBe(0);

    const confirmed = jobTrust({
      ...JOBS[0]!,
      access: ["screen_reader"],
      candidateConfirmations: 3,
      lastCandidateConfirmation: "2026-12-01T00:00:00.000Z",
    });
    expect(confirmed.level).toBe(3);
    expect(confirmed.confirmations).toBe(3);

    const audited = jobTrust({
      ...JOBS[0]!,
      access: [],
      audit: {
        checkedAt: "2026-12-01T00:00:00.000Z",
        url: "https://x.test",
        failures: 0,
        critical: 0,
      },
    });
    expect(audited.level).toBe(0);
    expect(audited.audit?.critical).toBe(0);

    const confirmedAndAudited = jobTrust({
      ...JOBS[0]!,
      access: ["screen_reader"],
      candidateConfirmations: 2,
      audit: {
        checkedAt: "2026-12-01T00:00:00.000Z",
        url: "https://x.test",
        failures: 0,
        critical: 0,
      },
    });
    expect(confirmedAndAudited.level).toBe(3);
    expect(confirmedAndAudited.label).toBe(TRUST_LEVELS[3].label);
  });

  it("scores employer coverage and points at the missing needs", () => {
    const score = employerAccessScore({
      jobs: [
        {
          id: "a",
          title: "Live role",
          status: "published",
          access: ["captioned_meetings"],
          answeredNeeds: ["step_free_access"],
        },
        { id: "b", title: "Draft", status: "draft", access: [], answeredNeeds: [] },
      ],
      pendingQuestions: 2,
      unmentionedRequests: 4,
      confirmations: 1,
    });
    expect(score.publishedJobs).toBe(1);
    expect(score.answeredSlots).toBe(2);
    expect(score.totalSlots).toBe(6);
    expect(score.score).toBe(33);
    expect(score.fixes.map((fix) => fix.need)).not.toContain("captioned_meetings");
    expect(score.fixes.map((fix) => fix.need)).not.toContain("step_free_access");
    expect(score.fixes.length).toBe(4);
    expect(score.fixes[0]?.impact).toMatch(/4 applicant requests/);
    expect(score.fixes[0]?.impact).toMatch(/not proof anyone was rejected/);
    expect(score.commitmentsMet).toBe(false);
  });

  it("only awards the public commitments badge when all core needs are stated", () => {
    const covered = {
      ...JOBS[0]!,
      access: [
        "captioned_meetings",
        "step_free_access",
        "written_instructions",
        "screen_reader",
        "flexible_hours",
        "accessible_interview",
      ] as const,
    };
    expect(hasAccessCommitment({ ...covered, access: [...covered.access] })).toBe(true);
    expect(hasAccessCommitment({ ...covered, access: [...covered.access.slice(1)] })).toBe(false);
  });
});

describe("application page scan", () => {
  it("reports real failures found in the HTML", () => {
    const findings = scanHtml("<html><body><img src='a.png'><input id='email'></body></html>");
    const ids = findings.map((finding) => finding.id);
    expect(ids).toContain("lang");
    expect(ids).toContain("title");
    expect(ids).toContain("img-alt");
    expect(ids).toContain("input-label");
  });

  it("blocks private, loopback and metadata addresses before fetching", () => {
    for (const url of [
      "http://127.0.0.1/",
      "http://localhost:3000/apply",
      "http://169.254.169.254/latest/meta-data",
      "http://10.0.0.5/internal",
      "http://192.168.1.2/",
      "http://172.16.0.9/",
      "http://[::1]/",
      "http://metadata.google.internal/computeMetadata/v1",
      "http://printer.local/",
      "file:///etc/passwd",
    ]) {
      expect(validateScanUrl(url)).toHaveProperty("error");
    }
    expect(validateScanUrl("https://careers.example.com/apply")).toHaveProperty("url");
  });

  it("does not invent failures on a well-formed page", () => {
    const html = `<!doctype html><html lang="en"><head><title>Apply</title>
      <meta name="viewport" content="width=device-width"></head>
      <body><h1>Apply</h1><img src="a.png" alt="Office entrance">
      <label for="email">Email</label><input id="email">
      <a href="/help">Need help?</a><button aria-label="Submit">→</button></body></html>`;
    expect(scanHtml(html)).toEqual([]);
  });
});

describe("Accessibility Passport server flow", () => {
  let employerToken = "";
  let otherEmployerToken = "";
  let candidateToken = "";
  let jobId = "";

  beforeAll(async () => {
    const stamp = Date.now();
    const regEmployer = await registerAccountHandler({
      fullName: "Passport Employer",
      email: `passport_emp_${stamp}@company.org`,
      password: "StrongPassword123!",
      role: "employer",
      companyName: "Passport Co",
    });
    expect(regEmployer.ok).toBe(true);
    employerToken = regEmployer.token!;

    const regOther = await registerAccountHandler({
      fullName: "Other Employer",
      email: `passport_other_${stamp}@company.org`,
      password: "StrongPassword123!",
      role: "employer",
      companyName: "Other Co",
    });
    expect(regOther.ok).toBe(true);
    otherEmployerToken = regOther.token!;

    const regCandidate = await registerAccountHandler({
      fullName: "Passport Candidate",
      email: `passport_cand_${stamp}@jobseeker.in`,
      password: "StrongPassword123!",
      role: "candidate",
    });
    expect(regCandidate.ok).toBe(true);
    candidateToken = regCandidate.token!;

    const db = await getDatabase();
    db.prepare("UPDATE users SET employer_status = 'approved' WHERE email IN (?, ?)").run(
      `passport_emp_${stamp}@company.org`,
      `passport_other_${stamp}@company.org`,
    );

    const created = await createJobHandler(
      {
        title: "Support role with captions",
        company: "Passport Co",
        description: "Answer customer questions over chat and video.",
        location: "Remote (India)",
        workMode: "Remote",
        employmentType: "Full-time",
        experienceLevel: "Fresher",
        skills: ["Communication"],
        accessibilityFeatures: [{ key: "captioned_meetings", status: "employer-provided" }],
        inclusionFeatures: [],
        status: "draft",
      },
      employerToken,
    );
    expect(created.ok).toBe(true);
    if (created.ok) jobId = created.job.id;
    const published = await publishJobHandler({ jobId }, employerToken);
    expect(published.ok).toBe(true);
  });

  it("rejects an unknown need and an unlisted job", async () => {
    const unknown = await requestAccessNeedHandler({ jobId, need: "not_a_need" }, candidateToken);
    expect(unknown.ok).toBe(false);

    const missing = await requestAccessNeedHandler(
      { jobId: "does-not-exist", need: "step_free_access" },
      candidateToken,
    );
    expect(missing.ok).toBe(false);
  });

  it("lets a candidate ask once and shows the question to the employer", async () => {
    const asked = await requestAccessNeedHandler(
      { jobId, need: "step_free_access" },
      candidateToken,
    );
    expect(asked.ok).toBe(true);
    const again = await requestAccessNeedHandler(
      { jobId, need: "step_free_access" },
      candidateToken,
    );
    expect(again.ok).toBe(true);

    const listed = await requestAccessNeedHandler(
      { jobId, need: "captioned_meetings" },
      candidateToken,
    );
    expect(listed.ok).toBe(false);

    const insights = await getEmployerAccessInsightsHandler(employerToken);
    expect(insights.ok).toBe(true);
    if (insights.ok) {
      const question = insights.questions.find((q) => q.need === "step_free_access");
      expect(question?.jobId).toBe(jobId);
      expect(question?.candidateCount).toBe(1);
      expect(insights.score.pendingQuestions).toBe(1);
    }
  });

  it("refuses answers from an employer who does not own the job", async () => {
    const denied = await answerAccessNeedHandler(
      { jobId, need: "step_free_access", status: "met", source: SOURCE },
      otherEmployerToken,
    );
    expect(denied.ok).toBe(false);
  });

  it("saves the employer answer with its source and date for every candidate", async () => {
    const answered = await answerAccessNeedHandler(
      { jobId, need: "step_free_access", status: "met", source: SOURCE },
      employerToken,
    );
    expect(answered.ok).toBe(true);
    if (answered.ok) {
      expect(answered.answer.source).toBe(SOURCE);
      expect(answered.answer.answeredAt).toBeTruthy();
    }

    const detail = await getJobAccessDetailHandler(jobId);
    expect(detail.ok).toBe(true);
    if (detail.ok) {
      const answer = detail.answers.find((a) => a.key === "step_free_access");
      expect(answer?.status).toBe("met");
      expect(answer?.source).toBe(SOURCE);
      expect(detail.pendingQuestions).toBe(0);
    }

    const publicJobs = await listPublicJobsHandler();
    const listing = publicJobs.jobs.find((job) => job.id === jobId);
    expect(listing?.accessAnswers?.some((a) => a.key === "step_free_access")).toBe(true);
    const job = listing ? employerJobToJob(listing) : null;
    expect(job && jobTrust(job).level).toBeGreaterThanOrEqual(2);
  });

  it("lets only an applicant confirm or dispute an employer answer", async () => {
    const beforeApply = await voteAccessAnswerHandler(
      { jobId, need: "step_free_access", vote: "confirm" },
      candidateToken,
    );
    expect(beforeApply.ok).toBe(false);

    const applied = await applyToJobHandler(
      {
        jobId,
        resumeName: "cv.pdf",
        resumeText: "",
        coverLetter: "",
        accommodations: [],
        accommodationNote: "",
        shareAccommodations: false,
      },
      candidateToken,
    );
    expect(applied.ok).toBe(true);

    const voted = await voteAccessAnswerHandler(
      { jobId, need: "step_free_access", vote: "confirm" },
      candidateToken,
    );
    expect(voted.ok).toBe(true);

    const detail = await getJobAccessDetailHandler(jobId, candidateToken);
    expect(detail.ok).toBe(true);
    if (detail.ok) {
      expect(detail.canReview).toBe(true);
      expect(detail.myVotes["step_free_access"]).toBe("confirm");
      expect(detail.answers.find((answer) => answer.key === "step_free_access")?.confirms).toBe(1);
    }

    const publicJobs = await listPublicJobsHandler();
    const listing = publicJobs.jobs.find((job) => job.id === jobId);
    expect(listing?.answerConfirmations).toBeGreaterThanOrEqual(1);
    const job = listing ? employerJobToJob(listing) : null;
    if (job) expect(jobTrust(job).level).toBeGreaterThanOrEqual(3);

    const nonCandidate = await voteAccessAnswerHandler(
      { jobId, need: "step_free_access", vote: "dispute" },
      otherEmployerToken,
    );
    expect(nonCandidate.ok).toBe(false);
  });

  it("requires a signed-in candidate to ask", async () => {
    const anonymous = await requestAccessNeedHandler({ jobId, need: "written_instructions" });
    expect(anonymous.ok).toBe(false);
    expect((await getSessionUser(candidateToken))?.role).toBe("candidate");
  });

  it("does not count negative accessibility feedback as candidate confirmation (F3)", async () => {
    const stamp = Date.now();
    const negCompany = `NegTestCo ${stamp}`;
    const emp = await registerAccountHandler({
      fullName: "Neg Employer",
      email: `neg_emp_${stamp}@company.org`,
      password: "StrongPassword123!",
      role: "employer",
      companyName: negCompany,
    });
    expect(emp.ok).toBe(true);
    const db = await getDatabase();
    db.prepare("UPDATE users SET employer_status = 'approved' WHERE email = ?").run(
      `neg_emp_${stamp}@company.org`,
    );
    const created = await createJobHandler(
      {
        title: "Neg Feedback Role",
        company: negCompany,
        description: "Testing negative feedback filtering.",
        location: "Pune",
        workMode: "Remote",
        employmentType: "Full-time",
        experienceLevel: "Fresher",
        skills: ["TypeScript"],
        accessibilityFeatures: [{ key: "screen_reader", status: "employer-provided" }],
        inclusionFeatures: [],
        status: "draft",
      },
      emp.token,
    );
    if (!created.ok) throw new Error(created.error);
    await publishJobHandler({ jobId: created.job.id }, emp.token);

    const cand = await registerAccountHandler({
      fullName: "Neg Candidate",
      email: `neg_cand_${stamp}@jobseeker.in`,
      password: "StrongPassword123!",
      role: "candidate",
    });
    expect(cand.ok).toBe(true);
    await applyToJobHandler(
      {
        jobId: created.job.id,
        resumeName: "cv.pdf",
        resumeText: "",
        coverLetter: "Applying.",
        accommodations: [],
        shareAccommodations: false,
      },
      cand.token,
    );
    await submitFeedbackHandler(
      {
        jobId: created.job.id,
        company: negCompany,
        ratings: { application: 1, interview: 2 },
        barriers: ["Inaccessible form"],
        note: "Could not complete form.",
        anonymous: true,
      },
      cand.token,
    );

    const detail = await getJobAccessDetailHandler(created.job.id, cand.token);
    expect(detail.ok).toBe(true);
    if (detail.ok) expect(detail.confirmations).toBe(0);

    const publicJobs = await listPublicJobsHandler();
    const listing = publicJobs.jobs.find((j) => j.id === created.job.id);
    expect(listing?.candidateConfirmations ?? 0).toBe(0);
    const job = listing ? employerJobToJob(listing) : null;
    if (job) expect(jobTrust(job).level).toBe(1);
  });

  it("blocks IPv4-mapped IPv6, unique-local IPv6, and link-local IPv6 in SSRF guard (F9)", () => {
    expect(privateHost("::ffff:127.0.0.1")).toBe(true);
    expect(privateHost("::ffff:7f00:1")).toBe(true);
    expect(privateHost("fc00::1")).toBe(true);
    expect(privateHost("fd12:3456:789a::1")).toBe(true);
    expect(privateHost("fe80::1")).toBe(true);
    expect(privateHost("0.0.0.0")).toBe(true);
    expect(privateHost("example.com")).toBe(false);
    expect("error" in validateScanUrl("https://[::ffff:127.0.0.1]/")).toBe(true);
    expect("error" in validateScanUrl("https://[fd00::1]/")).toBe(true);
    expect("url" in validateScanUrl("https://example.com/apply")).toBe(true);
  });

  it("counts unanswered needs accurately even when unrelated needs are answered (F18)", async () => {
    // Answer a need that was never requested ("rest_breaks"), then request "quiet_workspace".
    await answerAccessNeedHandler(
      { jobId, need: "rest_breaks", status: "met", source: "Flexible breaks" },
      employerToken,
    );
    await requestAccessNeedHandler({ jobId, need: "quiet_workspace" }, candidateToken);
    const detail = await getJobAccessDetailHandler(jobId, candidateToken);
    expect(detail.ok).toBe(true);
    if (detail.ok) {
      expect(detail.pendingQuestions).toBeGreaterThanOrEqual(1);
    }
  });
});
