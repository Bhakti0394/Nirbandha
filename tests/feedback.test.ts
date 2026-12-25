import { describe, it, expect, beforeAll } from "vitest";
import { getDatabase, registerAccountHandler } from "@/lib/auth.server";
import { createJobHandler, publishJobHandler, applyToJobHandler } from "@/lib/jobs.server";
import { submitFeedbackHandler } from "@/lib/feedback.server";

describe("Accessibility feedback requires an application", () => {
  let employerToken: string;
  let applicantToken: string;
  let nonApplicantToken: string;
  let jobId: string;
  const company = "Feedback Test Co";

  beforeAll(async () => {
    const stamp = Date.now();
    const employerEmail = `fb_emp_${stamp}@company.org`;
    const employer = await registerAccountHandler({
      fullName: "Feedback Employer",
      email: employerEmail,
      password: "StrongPassword123!",
      role: "employer",
      companyName: company,
    });
    expect(employer.ok).toBe(true);
    employerToken = employer.token!;

    const db = await getDatabase();
    db.prepare("UPDATE users SET employer_status = 'approved' WHERE email = ?").run(employerEmail);

    const created = await createJobHandler(
      {
        title: "Feedback Test Role",
        company,
        description: "A role used to check that feedback follows an application.",
        location: "Pune",
        workMode: "Remote",
        employmentType: "Full-time",
        experienceLevel: "Fresher",
        skills: ["React"],
        accessibilityFeatures: [],
        inclusionFeatures: [],
        status: "draft",
      },
      employerToken,
    );
    if (!created.ok) throw new Error(created.error);
    jobId = created.job.id;
    expect((await publishJobHandler({ jobId }, employerToken)).ok).toBe(true);

    const applicant = await registerAccountHandler({
      fullName: "Feedback Applicant",
      email: `fb_applicant_${stamp}@jobseeker.in`,
      password: "StrongPassword123!",
      role: "candidate",
    });
    expect(applicant.ok).toBe(true);
    applicantToken = applicant.token!;

    const nonApplicant = await registerAccountHandler({
      fullName: "Feedback Non Applicant",
      email: `fb_nonapplicant_${stamp}@jobseeker.in`,
      password: "StrongPassword123!",
      role: "candidate",
    });
    expect(nonApplicant.ok).toBe(true);
    nonApplicantToken = nonApplicant.token!;

    const applied = await applyToJobHandler(
      {
        jobId,
        resumeName: "feedback.pdf",
        resumeText: "",
        coverLetter: "Applying before sharing feedback.",
        accommodations: [],
        shareAccommodations: false,
      },
      applicantToken,
    );
    if (!applied.ok) throw new Error(applied.error);
  });

  it("rejects feedback from a candidate who has not applied to the job", async () => {
    const res = await submitFeedbackHandler(
      {
        jobId,
        company,
        ratings: { interview: 4 },
        barriers: [],
        note: "",
        anonymous: true,
      },
      nonApplicantToken,
    );
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/after you apply/i);
  });

  it("rejects feedback from employer accounts", async () => {
    const res = await submitFeedbackHandler(
      {
        jobId,
        company,
        ratings: { interview: 4 },
        barriers: [],
        note: "",
        anonymous: true,
      },
      employerToken,
    );
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/candidate accounts/i);
  });

  it("accepts feedback once the candidate has applied, and only once", async () => {
    const first = await submitFeedbackHandler(
      {
        jobId,
        company,
        ratings: { application: 5, interview: 4 },
        barriers: ["No captions"],
        note: "Sorted quickly.",
        anonymous: true,
      },
      applicantToken,
    );
    expect(first.ok).toBe(true);

    const second = await submitFeedbackHandler(
      {
        jobId,
        company,
        ratings: { application: 3 },
        barriers: [],
        note: "",
        anonymous: true,
      },
      applicantToken,
    );
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.error).toMatch(/already shared/i);
  });

  it("derives company server-side from the applied job and ignores client-supplied company (F2)", async () => {
    const stamp = Date.now();
    const cand2 = await registerAccountHandler({
      fullName: "Feedback Applicant 2",
      email: `fb_applicant2_${stamp}@jobseeker.in`,
      password: "StrongPassword123!",
      role: "candidate",
    });
    expect(cand2.ok).toBe(true);
    const cand2Token = cand2.token!;

    const applied = await applyToJobHandler(
      {
        jobId,
        resumeName: "feedback2.pdf",
        resumeText: "",
        coverLetter: "Applying before sharing feedback.",
        accommodations: [],
        shareAccommodations: false,
      },
      cand2Token,
    );
    expect(applied.ok).toBe(true);

    const res = await submitFeedbackHandler(
      {
        jobId,
        company: "Spoofed Rival Corp",
        ratings: { application: 5 },
        barriers: [],
        note: "Great process.",
        anonymous: true,
      },
      cand2Token,
    );
    expect(res.ok).toBe(true);

    const db = await getDatabase();
    const row = db
      .prepare(
        "SELECT company FROM accessibility_feedback WHERE job_id = ? ORDER BY created_at DESC LIMIT 1",
      )
      .get(jobId) as { company: string } | undefined;
    expect(row?.company).toBe(company);
  });
});
