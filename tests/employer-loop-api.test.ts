import { describe, it, expect, beforeAll } from "vitest";
import { getDatabase, registerAccountHandler } from "@/lib/auth.server";
import {
  createJobHandler,
  getPublicJobHandler,
  listPublicJobsHandler,
  publishJobHandler,
} from "@/lib/jobs.server";
import {
  askQuestionHandler,
  getEmployerQuestionsHandler,
  getJobQuestionsHandler,
  getOpenQuestionCountHandler,
  publishAnswerHandler,
  reportQuestionHandler,
  saveAnswerDraftHandler,
} from "@/lib/loop.server";
import { buildPassport } from "@/lib/passport";
import { employerJobToJob, type AccessFeature } from "@/lib/jobs-data";

const PASSWORD = "StrongPassword123!";
const TODAY_ISO_DAY = new Date().toISOString().slice(0, 10);

let employerToken = "";
let otherEmployerToken = "";
let candidateToken = "";
let secondCandidateToken = "";
let candidateEmail = "";
let candidateName = "";
let jobId = "";

const SECRET_FIELD_PATTERN =
  /askerId|asker_id|askerEmail|asker_email|candidateEmail|candidate_email/i;

describe("employer-to-candidate loop API", () => {
  beforeAll(async () => {
    const stamp = Date.now();
    const employer = await registerAccountHandler({
      fullName: "Loop Employer",
      email: `loop_emp_${stamp}@company.org`,
      password: PASSWORD,
      role: "employer",
      companyName: "Loop Co",
    });
    expect(employer.ok).toBe(true);
    employerToken = employer.token!;

    const other = await registerAccountHandler({
      fullName: "Second Employer",
      email: `loop_other_${stamp}@company.org`,
      password: PASSWORD,
      role: "employer",
      companyName: "Other Co",
    });
    expect(other.ok).toBe(true);
    otherEmployerToken = other.token!;

    candidateEmail = `loop_cand_${stamp}@jobseeker.in`;
    candidateName = "Secret Candidate Name";
    const candidate = await registerAccountHandler({
      fullName: candidateName,
      email: candidateEmail,
      password: PASSWORD,
      role: "candidate",
    });
    expect(candidate.ok).toBe(true);
    candidateToken = candidate.token!;

    const second = await registerAccountHandler({
      fullName: "Second Candidate",
      email: `loop_cand2_${stamp}@jobseeker.in`,
      password: PASSWORD,
      role: "candidate",
    });
    expect(second.ok).toBe(true);
    secondCandidateToken = second.token!;

    const db = await getDatabase();
    db.prepare("UPDATE users SET employer_status = 'approved' WHERE email IN (?, ?)").run(
      `loop_emp_${stamp}@company.org`,
      `loop_other_${stamp}@company.org`,
    );

    const created = await createJobHandler(
      {
        title: "UI/UX Designer",
        company: "Loop Co",
        description: "Design accessible products for every candidate.",
        responsibilities: ["Design flows", "Test with assistive tech"],
        preferredSkills: ["Prototyping"],
        contactEmail: "access@loop.example",
        location: "Bengaluru",
        workMode: "Hybrid",
        employmentType: "Full-time",
        experienceLevel: "2-5 years",
        skills: ["Figma"],
        salaryRange: "8-12 LPA",
        accessibilityFeatures: [],
        inclusionFeatures: [],
        applicationUrl: "",
        statements: [
          { needKey: "captioned_meetings", state: "yes", note: "Captions on every call" },
          { needKey: "keyboard_friendly", state: "not_sure", note: "" },
        ],
        status: "draft",
      },
      employerToken,
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    jobId = created.job.id;
    const published = await publishJobHandler({ jobId }, employerToken);
    expect(published.ok).toBe(true);
  });

  it("returns a published employer job in the candidate Jobs API with statements and the employer tag", async () => {
    const list = await listPublicJobsHandler();
    expect(list.ok).toBe(true);
    const job = list.jobs.find((item) => item.id === jobId);
    expect(job).toBeDefined();
    expect(job?.status).toBe("published");
    expect(job?.responsibilities).toEqual(["Design flows", "Test with assistive tech"]);
    expect(job?.preferredSkills).toEqual(["Prototyping"]);
    expect(job?.contactEmail).toBe("access@loop.example");
    expect(job?.accessStatements?.length).toBe(2);

    const publicJob = await getPublicJobHandler(jobId);
    expect(publicJob.ok).toBe(true);
    const mapped = employerJobToJob(job!);
    expect(mapped.source).toBe("employer");
    expect(mapped.sample).not.toBe(true);
    expect(mapped.accessStatements?.length).toBe(2);
  });

  it("lets signed-out visitors read the thread but not ask", async () => {
    const read = await getJobQuestionsHandler(jobId);
    expect(read.ok).toBe(true);
    expect(Array.isArray(read.questions)).toBe(true);

    const ask = await askQuestionHandler({
      jobId,
      needKey: "keyboard_friendly",
      text: "Can I apply with only a keyboard?",
    });
    expect(ask.ok).toBe(false);
    if (!ask.ok) expect(ask.status).toBe(401);
  });

  it("creates a question, shows it publicly without asker fields, and shows it in the employer inbox without asker fields", async () => {
    const asked = await askQuestionHandler(
      {
        jobId,
        needKey: "keyboard_friendly",
        text: "Can I complete the <b>application</b> using only a keyboard?",
      },
      candidateToken,
    );
    expect(asked.ok).toBe(true);
    if (!asked.ok) return;
    const questionId = asked.question.id;

    const publicThread = await getJobQuestionsHandler(jobId);
    expect(publicThread.ok).toBe(true);
    const entry = publicThread.questions.find((item) => item.id === questionId);
    expect(entry?.text).toBe("Can I complete the application using only a keyboard?");
    expect(entry?.answer).toBeNull();
    expect(entry?.status).toBe("open");
    expect(publicThread.waitingCount).toBeGreaterThanOrEqual(1);
    const publicJson = JSON.stringify(publicThread);
    expect(publicJson).not.toContain(candidateEmail);
    expect(publicJson).not.toContain(candidateName);
    expect(SECRET_FIELD_PATTERN.test(publicJson)).toBe(false);

    const inbox = await getEmployerQuestionsHandler(employerToken);
    expect(inbox.ok).toBe(true);
    if (!inbox.ok) return;
    const inboxEntry = inbox.questions.find((item) => item.id === questionId);
    expect(inboxEntry).toBeDefined();
    expect(inboxEntry?.jobTitle).toBe("UI/UX Designer");
    expect(inboxEntry?.currentState).toBe("unknown");
    expect(inbox.openCount).toBeGreaterThanOrEqual(1);
    const inboxJson = JSON.stringify(inbox);
    expect(SECRET_FIELD_PATTERN.test(inboxJson)).toBe(false);
    expect(inboxJson).not.toContain(candidateEmail);
    expect(inboxJson).not.toContain("Secret Candidate");
    expect(inboxJson).not.toContain("accessibilityPreferences");
    expect(inboxJson).not.toContain("profile");

    const count = await getOpenQuestionCountHandler(employerToken);
    expect(count.ok).toBe(true);
    if (count.ok) expect(count.count).toBeGreaterThanOrEqual(1);
  });

  it("blocks moderation problems: links, profanity and rate limit", async () => {
    const link = await askQuestionHandler(
      { jobId, needKey: null, text: "See https://example.com for the form" },
      candidateToken,
    );
    expect(link.ok).toBe(false);
    if (!link.ok) expect(link.error).toBe("Links are not allowed in questions.");

    const profanity = await askQuestionHandler(
      { jobId, needKey: null, text: "This process is shit" },
      candidateToken,
    );
    expect(profanity.ok).toBe(false);

    // Candidate already asked once in the previous test. Four more fill the
    // 5-per-job-per-day limit; the sixth is refused with 429.
    for (let index = 0; index < 4; index += 1) {
      const result = await askQuestionHandler(
        { jobId, needKey: null, text: `General question number ${index + 1} about the role` },
        candidateToken,
      );
      expect(result.ok).toBe(true);
    }
    const over = await askQuestionHandler(
      { jobId, needKey: null, text: "One question too many for this job" },
      candidateToken,
    );
    expect(over.ok).toBe(false);
    if (!over.ok) expect(over.status).toBe(429);
  });

  it("prevents a second employer from reading or answering another employer's questions", async () => {
    const inbox = await getEmployerQuestionsHandler(otherEmployerToken);
    expect(inbox.ok).toBe(true);
    if (inbox.ok) {
      expect(inbox.questions.some((item) => item.jobId === jobId)).toBe(false);
    }

    const thread = await getJobQuestionsHandler(jobId);
    const questionId = thread.questions[0]!.id;

    const draft = await saveAnswerDraftHandler(
      { questionId, text: "Trying to draft as another employer", outcome: "met" },
      otherEmployerToken,
    );
    expect(draft.ok).toBe(false);
    if (!draft.ok) expect(draft.status).toBe(403);

    const denied = await publishAnswerHandler(
      {
        questionId,
        text: "Trying to answer as another employer",
        outcome: "met",
        confirmedAccurate: true,
      },
      otherEmployerToken,
    );
    expect(denied.ok).toBe(false);
    if (!denied.ok) expect(denied.status).toBe(403);

    const missing = await publishAnswerHandler(
      {
        questionId: "q-does-not-exist",
        text: "Answer to nothing",
        outcome: "met",
        confirmedAccurate: true,
      },
      employerToken,
    );
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.status).toBe(404);
  });

  it("requires a Passport choice when the need is Unknown, and a confirmation to publish", async () => {
    const asked = await askQuestionHandler(
      { jobId, needKey: "keyboard_friendly", text: "Is the application keyboard friendly?" },
      secondCandidateToken,
    );
    expect(asked.ok).toBe(true);
    if (!asked.ok) return;
    const questionId = asked.question.id;

    const noChoice = await publishAnswerHandler(
      {
        questionId,
        text: "The form works with a keyboard.",
        outcome: "no_change",
        confirmedAccurate: true,
      },
      employerToken,
    );
    expect(noChoice.ok).toBe(false);
    if (!noChoice.ok) expect(noChoice.status).toBe(400);

    const unconfirmed = await publishAnswerHandler(
      {
        questionId,
        text: "The form works with a keyboard.",
        outcome: "met",
        confirmedAccurate: false,
      },
      employerToken,
    );
    expect(unconfirmed.ok).toBe(false);

    const draft = await saveAnswerDraftHandler(
      { questionId, text: "Draft answer to finish later", outcome: "met" },
      employerToken,
    );
    expect(draft.ok).toBe(true);
    const inboxWithDraft = await getEmployerQuestionsHandler(employerToken);
    if (inboxWithDraft.ok) {
      const item = inboxWithDraft.questions.find((q) => q.id === questionId);
      expect(item?.draft?.text).toBe("Draft answer to finish later");
      expect(item?.status).toBe("open");
    }
  });

  it("publishes an answer in one step: thread, question status and Passport update with source Employer answered and today's date", async () => {
    const inbox = await getEmployerQuestionsHandler(employerToken);
    expect(inbox.ok).toBe(true);
    if (!inbox.ok) return;
    const question = inbox.questions.find(
      (item) => item.needKey === "keyboard_friendly" && item.status === "open",
    );
    expect(question).toBeDefined();
    if (!question) return;

    const published = await publishAnswerHandler(
      {
        questionId: question.id,
        text: "Yes. The form works fully with a keyboard, and the portfolio upload accepts a file.",
        outcome: "met",
        confirmedAccurate: true,
      },
      employerToken,
    );
    expect(published.ok).toBe(true);
    if (!published.ok) return;
    expect(published.passportChanged).toBe(true);
    expect(published.changedNeed).toBe("keyboard_friendly");
    expect(published.changedTo).toBe("Met");

    const thread = await getJobQuestionsHandler(jobId);
    const entry = thread.questions.find((item) => item.id === question.id);
    expect(entry?.status).toBe("answered");
    expect(entry?.answer?.text).toContain("keyboard");
    expect(entry?.answer?.company).toBe("Loop Co");
    expect(entry?.answer?.outcome).toBe("met");
    expect(entry?.answer?.changedNeedLabel).toBe("Keyboard-friendly application");
    expect(entry?.answer?.changedTo).toBe("Met");
    expect(thread.answeredCount).toBeGreaterThanOrEqual(1);

    // Draft removed after publish.
    const inboxAfter = await getEmployerQuestionsHandler(employerToken);
    if (inboxAfter.ok) {
      const item = inboxAfter.questions.find((q) => q.id === question.id);
      expect(item?.status).toBe("answered");
      expect(item?.draft).toBeNull();
    }

    // Candidate Passport for a candidate with 5 needs: source and date show.
    const publicJob = await getPublicJobHandler(jobId);
    expect(publicJob.ok).toBe(true);
    const job = publicJob.job!;
    const statement = job.accessStatements?.find((item) => item.needKey === "keyboard_friendly");
    expect(statement?.state).toBe("yes");
    expect(statement?.origin).toBe("employer_answer");
    expect(statement?.questionId).toBe(question.id);
    expect(statement?.statedAt.slice(0, 10)).toBe(TODAY_ISO_DAY);

    const needs: AccessFeature[] = [
      "keyboard_friendly",
      "captioned_meetings",
      "remote_work",
      "flexible_hours",
      "quiet_workspace",
    ];
    const passport = buildPassport(needs, job);
    const keyboard = passport.entries.find((item) => item.key === "keyboard_friendly");
    expect(keyboard?.outcome).toBe("met");
    expect(keyboard?.source).toBe("employer_answered");
    expect(keyboard?.sourceLabel).toBe("Employer answered");
    expect(keyboard?.dateLabel.length).toBeGreaterThan(0);
    expect(keyboard?.date?.slice(0, 10)).toBe(TODAY_ISO_DAY);
    // Before this answer keyboard_friendly was Unknown (not_sure); after, Met.
    expect(keyboard?.statement?.origin).toBe("employer_answer");
  });

  it("keeps the statement unchanged for outcome no_change but still shows the answer in the thread", async () => {
    const asked = await askQuestionHandler(
      {
        jobId,
        needKey: "captioned_meetings",
        text: "Are meetings captioned for everyone, including vendors?",
      },
      secondCandidateToken,
    );
    expect(asked.ok).toBe(true);
    if (!asked.ok) return;
    const questionId = asked.question.id;

    const before = await getPublicJobHandler(jobId);
    const beforeStatement = before.job?.accessStatements?.find(
      (item) => item.needKey === "captioned_meetings",
    );
    expect(beforeStatement?.state).toBe("yes");
    expect(beforeStatement?.origin).toBe("employer_form");

    const published = await publishAnswerHandler(
      {
        questionId,
        text: "Yes, every meeting has live captions.",
        outcome: "no_change",
        confirmedAccurate: true,
      },
      employerToken,
    );
    expect(published.ok).toBe(true);
    if (!published.ok) return;
    expect(published.passportChanged).toBe(false);
    expect(published.answer.changedTo).toBeNull();

    const after = await getPublicJobHandler(jobId);
    const afterStatement = after.job?.accessStatements?.find(
      (item) => item.needKey === "captioned_meetings",
    );
    expect(afterStatement).toEqual(beforeStatement);

    const thread = await getJobQuestionsHandler(jobId);
    const entry = thread.questions.find((item) => item.id === questionId);
    expect(entry?.answer?.text).toBe("Yes, every meeting has live captions.");
    expect(entry?.answer?.changedTo).toBeNull();
    expect(entry?.status).toBe("answered");
  });

  it("hides a reported question for review", async () => {
    const asked = await askQuestionHandler(
      { jobId, needKey: null, text: "A question that someone will report" },
      secondCandidateToken,
    );
    expect(asked.ok).toBe(true);
    if (!asked.ok) return;
    const reported = await reportQuestionHandler({ questionId: asked.question.id });
    expect(reported.ok).toBe(true);
    const thread = await getJobQuestionsHandler(jobId);
    expect(thread.questions.some((item) => item.id === asked.question.id)).toBe(false);
    const inbox = await getEmployerQuestionsHandler(employerToken);
    if (inbox.ok) {
      expect(inbox.questions.some((item) => item.id === asked.question.id)).toBe(false);
    }
  });
});
