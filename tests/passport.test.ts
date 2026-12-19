import { describe, it, expect, beforeAll } from "vitest";
import { getDatabase, registerAccountHandler } from "@/lib/auth.server";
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
  requestAccessNeedHandler,
  scanHtml,
  validateScanUrl,
  voteAccessAnswerHandler,
} from "@/lib/passport.server";
import {
  buildPassport,
  employerAccessScore,
  hasAccessCommitment,
  isStale,
  jobTrust,
  SOURCE_LABELS,
  STALE_AFTER_DAYS,
  STATUS_LABELS,
  TRUST_LEVELS,
} from "@/lib/passport";
import { accessibilityFit } from "@/lib/accessibility";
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
    const entry = passport.entries.find((e) => e.key === "captioned_meetings");
    expect(entry?.source).toBe("employer_statement");
    expect(entry?.sourceLabel).toBe(SOURCE_LABELS.employer_statement);
    expect(entry?.sourceNote).toBe(SOURCE);
    expect(entry?.dateLabel).toBe("4 December 2026");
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
    expect(audited.level).toBe(4);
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

describe("Accessibility Passport audit rules", () => {
  const NOW = Date.UTC(2026, 11, 19, 12, 0, 0);
  const DAY = 24 * 60 * 60 * 1000;
  const recent = new Date(NOW - 5 * DAY).toISOString();
  const old = new Date(NOW - 400 * DAY).toISOString();

  function employerJob(overrides: Partial<(typeof JOBS)[number]> = {}) {
    return {
      ...JOBS[0]!,
      source: "employer" as const,
      workMode: "Hybrid" as const,
      postedAt: recent,
      access: [],
      accessAnswers: [],
      ...overrides,
    };
  }

  it("writes the fit summary as confirmed, not met and unknown with exact counts", () => {
    const job = employerJob({
      access: ["screen_reader", "keyboard_friendly", "flexible_work"],
      accessAnswers: [
        {
          key: "captioned_meetings",
          status: "not_met",
          source: "Team said no",
          answeredAt: recent,
        },
        { key: "remote_work", status: "met", source: "Policy says yes", answeredAt: recent },
        {
          key: "written_instructions",
          status: "met",
          source: "Brief is written",
          answeredAt: recent,
        },
      ],
    });
    const passport = buildPassport(
      ["screen_reader", "keyboard_friendly", "flexible_work", "remote_work"],
      job,
      NOW,
    );
    expect(passport.summary).toBe("4 of 4 confirmed · 0 not met · 0 unknown");
    expect(passport.met).toBe(4);

    const mixed = buildPassport(
      ["screen_reader", "keyboard_friendly", "captioned_meetings", "step_free_access"],
      job,
      NOW,
    );
    expect(mixed.met).toBe(2);
    expect(mixed.notMet).toBe(1);
    expect(mixed.unknown).toBe(1);
    expect(mixed.summary).toBe("2 of 4 confirmed · 1 not met · 1 unknown");
  });

  it("gives every entry one of the fixed source words and a date label", () => {
    const job = employerJob({
      access: ["screen_reader"],
      accessAnswers: [
        {
          key: "captioned_meetings",
          status: "met",
          source: "Checked with HR",
          answeredAt: recent,
          confirms: 1,
          disputes: 0,
        },
        { key: "remote_work", status: "not_met", source: "No remote", answeredAt: recent },
      ],
    });
    const passport = buildPassport(
      ["screen_reader", "captioned_meetings", "remote_work", "quiet_workspace"],
      job,
      NOW,
    );
    const allowed = Object.keys(SOURCE_LABELS);
    for (const entry of passport.entries) {
      expect(allowed).toContain(entry.source);
      expect(entry.sourceLabel).toBe(SOURCE_LABELS[entry.source]);
      expect(entry.dateLabel.length).toBeGreaterThan(0);
      expect(entry.sentence).toContain(STATUS_LABELS[entry.outcome]);
      expect(entry.sentence).toContain(entry.sourceLabel);
    }
    expect(passport.entries.find((e) => e.key === "screen_reader")?.source).toBe("employer_claim");
    expect(passport.entries.find((e) => e.key === "captioned_meetings")?.source).toBe(
      "candidate_confirmed",
    );
    expect(passport.entries.find((e) => e.key === "quiet_workspace")?.source).toBe("not_stated");
  });

  it("never counts unknown as met or as not met", () => {
    const job = employerJob();
    const passport = buildPassport(
      ["screen_reader", "captioned_meetings", "quiet_workspace"],
      job,
      NOW,
    );
    expect(passport.met).toBe(0);
    expect(passport.notMet).toBe(0);
    expect(passport.unknown).toBe(3);
    expect(passport.summary).toBe("0 of 3 confirmed · 0 not met · 3 unknown");
    const fit = accessibilityFit(["screen_reader", "captioned_meetings", "quiet_workspace"], job);
    expect(fit.availableCount).toBe(0);
    expect(fit.notMetCount).toBe(0);
    expect(fit.unknownCount).toBe(3);
    expect(fit.score).toBe(0);
  });

  it("handles a user with no needs set", () => {
    const passport = buildPassport([], employerJob(), NOW);
    expect(passport.hasNeeds).toBe(false);
    expect(passport.total).toBe(0);
    expect(passport.summary).toBe("Choose your needs to see how this job fits you.");
  });

  it("reports a job with no accessibility data as an honest no-information state", () => {
    const passport = buildPassport(["screen_reader", "captioned_meetings"], employerJob(), NOW);
    expect(passport.noInfo).toBe(true);
    expect(passport.entries.every((entry) => entry.source === "not_stated")).toBe(true);
    expect(passport.entries.every((entry) => entry.outcome === "unknown")).toBe(true);
    expect(passport.unanswered).toEqual(["screen_reader", "captioned_meetings"]);
  });

  it("handles an employer who entered nothing but a listed need exists", () => {
    const passport = buildPassport(["screen_reader", "quiet_workspace"], employerJob(), NOW);
    expect(passport.noInfo).toBe(true);
    expect(passport.met).toBe(0);
    const withListing = buildPassport(
      ["screen_reader", "quiet_workspace"],
      employerJob({ access: ["screen_reader"] }),
      NOW,
    );
    expect(withListing.noInfo).toBe(false);
    expect(withListing.met).toBe(1);
  });

  it("does not count a disputed employer answer as met", () => {
    const disputed = employerJob({
      accessAnswers: [
        {
          key: "step_free_access",
          status: "met",
          source: "HR said yes",
          answeredAt: recent,
          confirms: 0,
          disputes: 2,
        },
      ],
    });
    const lost = buildPassport(["step_free_access"], disputed, NOW);
    expect(lost.entries[0]?.outcome).toBe("unknown");
    expect(lost.entries[0]?.contested).toBe(true);
    expect(lost.met).toBe(0);
    expect(lost.unknown).toBe(1);
    expect(lost.summary).toBe("0 of 1 confirmed · 0 not met · 1 unknown");
    expect(lost.entries[0]?.sentence).toContain("Disputed");

    const confirmed = employerJob({
      accessAnswers: [
        {
          key: "step_free_access",
          status: "met",
          source: "HR said yes",
          answeredAt: recent,
          confirms: 2,
          disputes: 1,
        },
      ],
    });
    const kept = buildPassport(["step_free_access"], confirmed, NOW);
    expect(kept.entries[0]?.outcome).toBe("met");
    expect(kept.entries[0]?.contested).toBe(false);
    expect(kept.entries[0]?.source).toBe("candidate_confirmed");
  });

  it("marks a statement older than a year as stale and stops counting it as met", () => {
    expect(isStale(old, NOW)).toBe(true);
    expect(isStale(recent, NOW)).toBe(false);
    expect(isStale(new Date(NOW - (STALE_AFTER_DAYS - 1) * DAY).toISOString(), NOW)).toBe(false);
    expect(isStale(undefined, NOW)).toBe(false);

    const job = employerJob({
      access: ["screen_reader"],
      accessAnswers: [
        { key: "captioned_meetings", status: "met", source: "Old answer", answeredAt: old },
      ],
    });
    const staleListing = employerJob({ access: ["keyboard_friendly"], postedAt: old });
    const mixed = buildPassport(
      ["captioned_meetings", "keyboard_friendly"],
      { ...job, access: [...job.access, ...staleListing.access], postedAt: old },
      NOW,
    );
    for (const entry of mixed.entries) {
      expect(entry.stale).toBe(true);
      expect(entry.outcome).toBe("unknown");
      expect(entry.sentence).toContain("Stale");
    }
    expect(mixed.met).toBe(0);
    expect(mixed.unknown).toBe(2);
  });

  it("keeps a need that may not apply to a remote role, with a clear note", () => {
    const job = employerJob({ workMode: "Remote" as const, access: [] });
    const passport = buildPassport(["step_free_access", "screen_reader"], job, NOW);
    const physical = passport.entries.find((e) => e.key === "step_free_access");
    const desk = passport.entries.find((e) => e.key === "screen_reader");
    expect(physical?.outcome).toBe("unknown");
    expect(physical?.applies).toBe(false);
    expect(physical?.note).toMatch(/remote/i);
    expect(desk?.applies).toBe(true);
  });

  it("sorts not met first, then unknown, then met", () => {
    const job = employerJob({
      access: ["screen_reader"],
      accessAnswers: [
        { key: "captioned_meetings", status: "not_met", source: "No captions", answeredAt: recent },
      ],
    });
    const passport = buildPassport(
      ["screen_reader", "quiet_workspace", "captioned_meetings"],
      job,
      NOW,
    );
    expect(passport.entries.map((e) => e.outcome)).toEqual(["not_met", "unknown", "met"]);
  });

  it("keeps the fit helpers and the Passport in agreement for the same job", () => {
    const job = employerJob({
      access: ["screen_reader", "keyboard_friendly"],
      accessAnswers: [
        { key: "captioned_meetings", status: "not_met", source: "No captions", answeredAt: recent },
        { key: "remote_work", status: "met", source: "Remote first", answeredAt: recent },
      ],
    });
    const needs = [
      "screen_reader",
      "keyboard_friendly",
      "captioned_meetings",
      "remote_work",
      "quiet_workspace",
    ];
    const passport = buildPassport(needs, job, NOW);
    const fit = accessibilityFit(needs, job);
    expect(fit.availableCount).toBe(passport.met);
    expect(fit.notMetCount).toBe(passport.notMet);
    expect(fit.unknownCount).toBe(passport.unknown);
    expect(fit.summary).toBe(passport.summary);
    expect(fit.availableCount + fit.notMetCount + fit.unknownCount).toBe(needs.length);
    expect(fit.score).toBe(Math.round((passport.met / (passport.met + passport.notMet)) * 100));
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

  it("counts only unanswered questions as pending and serves the same answers everywhere", async () => {
    const second = await requestAccessNeedHandler(
      { jobId, need: "written_instructions" },
      candidateToken,
    );
    expect(second.ok).toBe(true);
    const openDetail = await getJobAccessDetailHandler(jobId, candidateToken);
    expect(openDetail.ok && openDetail.pendingQuestions).toBe(1);

    const answered = await answerAccessNeedHandler(
      {
        jobId,
        need: "written_instructions",
        status: "not_met",
        source: "Interview is verbal only",
      },
      employerToken,
    );
    expect(answered.ok).toBe(true);

    const detail = await getJobAccessDetailHandler(jobId, candidateToken);
    const publicJobs = await listPublicJobsHandler();
    const listing = publicJobs.jobs.find((job) => job.id === jobId);
    const job = listing ? employerJobToJob(listing) : null;
    if (!detail.ok || !job) throw new Error("Expected detail and public job");
    expect(detail.pendingQuestions).toBe(0);

    const fromDetail = detail.answers
      .map((a) => `${a.key}:${a.status}:${a.source}:${a.answeredAt}`)
      .sort();
    const fromList = (job.accessAnswers ?? [])
      .map((a) => `${a.key}:${a.status}:${a.source}:${a.answeredAt}`)
      .sort();
    expect(fromList).toEqual(fromDetail);

    const needs = ["step_free_access", "written_instructions", "quiet_workspace"];
    const fromListPassport = buildPassport(needs, job, Date.now());
    const fromDetailPassport = buildPassport(
      needs,
      { ...job, accessAnswers: detail.answers },
      Date.now(),
    );
    expect(fromDetailPassport.summary).toBe(fromListPassport.summary);
    expect(fromDetailPassport.notMet).toBe(1);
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
});
