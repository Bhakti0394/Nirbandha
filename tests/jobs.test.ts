import { describe, it, expect, beforeAll } from "vitest";
import { getDatabase, registerAccountHandler } from "@/lib/auth.server";
import {
  createJobHandler,
  updateJobHandler,
  publishJobHandler,
  closeJobHandler,
  listMyJobsHandler,
  listPublicJobsHandler,
  getPublicJobHandler,
  applyToJobHandler,
  listApplicationsForEmployerHandler,
  updateApplicationStatusHandler,
  getMyApplicationsHandler,
} from "@/lib/jobs.server";
import { employerJobToJob } from "@/lib/jobs-data";
import { scoreJob } from "@/lib/matching";
import { buildApplicationPayload } from "@/components/application-wizard";
import { EMPTY_PROFILE } from "@/lib/app-state";

describe("Employer Job Posting & Applications (Part 1)", () => {
  let employerTokenA: string;
  let employerTokenB: string;
  let candidateToken: string;
  let createdJobId: string;

  beforeAll(async () => {
    const timestamp = Date.now();
    const emailA = `emp_alice_${timestamp}@company.org`;
    const emailB = `emp_bob_${timestamp}@othercompany.org`;

    // Register Employer A
    const regEmpA = await registerAccountHandler({
      fullName: "Employer Alice",
      email: emailA,
      password: "StrongPassword123!",
      role: "employer",
      companyName: "TechInclusive India",
    });
    expect(regEmpA.ok).toBe(true);
    employerTokenA = regEmpA.token!;

    // Register Employer B
    const regEmpB = await registerAccountHandler({
      fullName: "Employer Bob",
      email: emailB,
      password: "StrongPassword123!",
      role: "employer",
      companyName: "Other Company",
    });
    expect(regEmpB.ok).toBe(true);
    employerTokenB = regEmpB.token!;

    // Test fixture: mark both companies approved, as an administrator would.
    const db = await getDatabase();
    db.prepare("UPDATE users SET employer_status = 'approved' WHERE email IN (?, ?)").run(
      emailA,
      emailB,
    );

    // Register Candidate
    const regCand = await registerAccountHandler({
      fullName: "Candidate Carol",
      email: `cand_carol_${timestamp}@jobseeker.in`,
      password: "StrongPassword123!",
      role: "candidate",
    });
    expect(regCand.ok).toBe(true);
    candidateToken = regCand.token!;
  });

  describe("Validation & Role Authorization", () => {
    it("rejects job posting from candidate accounts", async () => {
      const res = await createJobHandler(
        {
          title: "Frontend Engineer",
          company: "Candidate Corp",
          description: "This should fail because role is candidate.",
          location: "Bengaluru",
          workMode: "Remote",
          employmentType: "Full-time",
          experienceLevel: "0-2 years",
          skills: ["React", "TypeScript"],
          accessibilityFeatures: [{ key: "screen_reader", status: "employer-provided" }],
          inclusionFeatures: [],
          status: "draft",
        },
        candidateToken,
      );

      expect(res.ok).toBe(false);
      expect(res.error).toMatch(/only employer accounts/i);
    });

    it("allows employers to leave support unspecified", async () => {
      const result = await createJobHandler(
        {
          title: "Frontend Engineer",
          company: "Acme",
          description: "A valid description for this role.",
          location: "Pune",
          workMode: "Hybrid",
          employmentType: "Full-time",
          experienceLevel: "2-5 years",
          skills: ["JavaScript"],
          accessibilityFeatures: [],
          inclusionFeatures: [],
          status: "draft",
        },
        employerTokenA,
      );
      expect(result.ok).toBe(true);
      if (result.ok) {
        const saved = await listMyJobsHandler(employerTokenA);
        const job = saved.jobs.find((job) => job.id === result.job.id);
        expect(job?.workDetails?.support).toEqual({});
      }
    });

    it("rejects an employer registration without a company name", async () => {
      const res = await registerAccountHandler({
        fullName: "Anonymous Recruiter",
        email: `anon_${Date.now()}@company.org`,
        password: "StrongPassword123!",
        role: "employer",
      });
      expect(res.ok).toBe(false);
    });

    it("blocks a pending employer from creating, editing and publishing jobs", async () => {
      const email = `emp_pending_${Date.now()}@company.org`;
      const reg = await registerAccountHandler({
        fullName: "Pending Employer",
        email,
        password: "StrongPassword123!",
        role: "employer",
        companyName: "Pending Co",
      });
      expect(reg.ok).toBe(true);

      const created = await createJobHandler(
        {
          title: "Pending Role",
          company: "Pending Co",
          description: "A pending company must not be able to post jobs.",
          location: "Pune",
          workMode: "Remote",
          employmentType: "Full-time",
          experienceLevel: "Fresher",
          skills: ["React"],
          accessibilityFeatures: [],
          inclusionFeatures: [],
          status: "draft",
        },
        reg.token,
      );
      expect(created.ok).toBe(false);
      if (!created.ok) expect(created.error).toMatch(/awaiting company verification/i);

      const updated = await updateJobHandler({ jobId: "any-job", title: "Edited" }, reg.token);
      expect(updated.ok).toBe(false);
      if (!updated.ok) expect(updated.error).toMatch(/awaiting company verification/i);

      const published = await publishJobHandler({ jobId: "any-job" }, reg.token);
      expect(published.ok).toBe(false);
      if (!published.ok) expect(published.error).toMatch(/awaiting company verification/i);
    });

    it("blocks a rejected employer from creating, editing and publishing jobs", async () => {
      const email = `emp_rejected_${Date.now()}@company.org`;
      const reg = await registerAccountHandler({
        fullName: "Rejected Employer",
        email,
        password: "StrongPassword123!",
        role: "employer",
        companyName: "Rejected Co",
      });
      expect(reg.ok).toBe(true);
      const db = await getDatabase();
      db.prepare("UPDATE users SET employer_status = 'rejected' WHERE email = ?").run(email);

      const created = await createJobHandler(
        {
          title: "Rejected Role",
          company: "Rejected Co",
          description: "A rejected company must not be able to post jobs.",
          location: "Pune",
          workMode: "Remote",
          employmentType: "Full-time",
          experienceLevel: "Fresher",
          skills: ["React"],
          accessibilityFeatures: [],
          inclusionFeatures: [],
          status: "draft",
        },
        reg.token,
      );
      expect(created.ok).toBe(false);
      if (!created.ok) expect(created.error).toMatch(/not approved/i);

      const updated = await updateJobHandler({ jobId: "any-job", title: "Edited" }, reg.token);
      expect(updated.ok).toBe(false);
      if (!updated.ok) expect(updated.error).toMatch(/not approved/i);

      const published = await publishJobHandler({ jobId: "any-job" }, reg.token);
      expect(published.ok).toBe(false);
      if (!published.ok) expect(published.error).toMatch(/not approved/i);
    });

    it("hides live jobs of a company that is no longer approved", async () => {
      const email = `emp_live_${Date.now()}@company.org`;
      const reg = await registerAccountHandler({
        fullName: "Live Employer",
        email,
        password: "StrongPassword123!",
        role: "employer",
        companyName: "Live Co",
      });
      expect(reg.ok).toBe(true);
      const db = await getDatabase();
      db.prepare("UPDATE users SET employer_status = 'approved' WHERE email = ?").run(email);

      const created = await createJobHandler(
        {
          title: "Live Role",
          company: "Live Co",
          description: "This live job disappears when the company is rejected.",
          location: "Pune",
          workMode: "Remote",
          employmentType: "Full-time",
          experienceLevel: "Fresher",
          skills: ["React"],
          accessibilityFeatures: [],
          inclusionFeatures: [],
          status: "draft",
        },
        reg.token,
      );
      if (!created.ok) throw new Error(created.error);
      const jobId = created.job.id;
      expect((await publishJobHandler({ jobId }, reg.token)).ok).toBe(true);
      expect((await listPublicJobsHandler()).jobs.some((j) => j.id === jobId)).toBe(true);
      expect((await getPublicJobHandler(jobId)).job?.id).toBe(jobId);

      for (const status of ["pending", "rejected"] as const) {
        db.prepare("UPDATE users SET employer_status = ? WHERE email = ?").run(status, email);
        expect((await listPublicJobsHandler()).jobs.some((j) => j.id === jobId)).toBe(false);
        const lookup = await getPublicJobHandler(jobId);
        expect(lookup.ok).toBe(false);
        expect(lookup.job).toBeNull();
      }

      db.prepare("UPDATE users SET employer_status = 'approved' WHERE email = ?").run(email);
      expect((await listPublicJobsHandler()).jobs.some((j) => j.id === jobId)).toBe(true);
    });

    it("creates a job draft successfully for an employer with honest feature statuses", async () => {
      const res = await createJobHandler(
        {
          title: "Accessibility Engineer",
          company: "TechInclusive India",
          description: "Build accessible web applications and conduct audits for WCAG 2.2 AA.",
          location: "Bengaluru",
          workMode: "Hybrid",
          employmentType: "Full-time",
          experienceLevel: "2-5 years",
          skills: ["React", "TypeScript", "WCAG", "ARIA"],
          salaryRange: "₹18,00,000 - ₹24,00,000",
          accessibilityFeatures: [
            { key: "screen_reader", status: "verified" },
            { key: "accessible_application", status: "employer-provided" },
            { key: "captioned_meetings", status: "not-specified" },
          ],
          inclusionFeatures: ["equal_opportunity", "inclusive_hiring"],
          status: "draft",
        },
        employerTokenA,
      );

      expect(res.ok).toBe(true);
      if (res.ok) {
        createdJobId = res.job.id;
        expect(res.job.title).toBe("Accessibility Engineer");
        expect(res.job.status).toBe("draft");
        expect(res.job.accessibilityFeatures).toHaveLength(3);
        // Legacy "verified" submissions are downgraded, never trusted.
        expect(res.job.accessibilityFeatures[0]?.status).toBe("employer-provided");
        expect(res.job.accessibilityFeatures[1]?.status).toBe("employer-provided");
        expect(res.job.accessibilityFeatures[2]?.status).toBe("not-specified");
      }
    });
  });

  describe("Ownership & Edit Controls", () => {
    it("allows the owner (Employer A) to edit the job", async () => {
      const res = await updateJobHandler(
        {
          jobId: createdJobId,
          title: "Senior Accessibility Engineer",
          salaryRange: "₹22,00,000 - ₹28,00,000",
        },
        employerTokenA,
      );

      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.job.title).toBe("Senior Accessibility Engineer");
        expect(res.job.salaryRange).toBe("₹22,00,000 - ₹28,00,000");
      }
    });

    it("round-trips updated duties and support statuses", async () => {
      const created = await createJobHandler(
        {
          title: "Customer Support Associate",
          company: "Test employer",
          description: "Respond to customer enquiries.",
          location: "Pune",
          workMode: "Hybrid",
          employmentType: "Full-time",
          experienceLevel: "0-2 years",
          skills: ["Customer support"],
          accessibilityFeatures: [],
          inclusionFeatures: [],
          status: "draft",
          workDetails: { duties: "", support: { voice_dictation: "available" } },
        },
        employerTokenA,
      );
      if (!created.ok) throw new Error(created.error);
      const jobId = created.job.id;
      const details = {
        duties: "Review accessibility feedback and reply to email.",
        support: { voice_dictation: "available", switch_input: "discuss" },
      } as const;
      const updated = await updateJobHandler({ jobId, workDetails: details }, employerTokenA);
      expect(updated.ok).toBe(true);
      if (updated.ok) expect(updated.job.workDetails).toEqual(details);
      expect((await publishJobHandler({ jobId }, employerTokenA)).ok).toBe(true);
      const publicJob = (await listPublicJobsHandler()).jobs.find((job) => job.id === jobId);
      expect(publicJob && employerJobToJob(publicJob).workDetails).toEqual(details);
      await closeJobHandler({ jobId }, employerTokenA);
    });

    it("prevents another employer (Employer B) from editing Employer A's job", async () => {
      const res = await updateJobHandler(
        {
          jobId: createdJobId,
          title: "Hacked Job Title",
        },
        employerTokenB,
      );

      expect(res.ok).toBe(false);
      expect(res.error).toMatch(/only edit your own jobs/i);
    });

    it("lists only Employer A's jobs for Employer A", async () => {
      const listA = await listMyJobsHandler(employerTokenA);
      expect(listA.ok).toBe(true);
      expect(listA.jobs.some((j) => j.id === createdJobId)).toBe(true);

      const listB = await listMyJobsHandler(employerTokenB);
      expect(listB.ok).toBe(true);
      expect(listB.jobs.some((j) => j.id === createdJobId)).toBe(false);
    });
  });

  describe("Publish / Close Lifecycle & Public Listing", () => {
    it("draft job does not appear in public listings", async () => {
      const publicJobs = await listPublicJobsHandler();
      expect(publicJobs.ok).toBe(true);
      expect(publicJobs.jobs.some((j) => j.id === createdJobId)).toBe(false);
    });

    it("publishes the job and makes it visible in public listings", async () => {
      const pubRes = await publishJobHandler({ jobId: createdJobId }, employerTokenA);
      expect(pubRes.ok).toBe(true);
      if (pubRes.ok) {
        expect(pubRes.job.status).toBe("published");
      }

      const publicJobs = await listPublicJobsHandler();
      expect(publicJobs.ok).toBe(true);
      const found = publicJobs.jobs.find((j) => j.id === createdJobId);
      expect(found).toBeDefined();
      expect(found?.title).toBe("Senior Accessibility Engineer");
    });

    it("converts EmployerJob to unified Job type properly for candidates", async () => {
      const publicJobs = await listPublicJobsHandler();
      const employerJob = publicJobs.jobs.find((j) => j.id === createdJobId)!;
      expect(employerJob).toBeDefined();

      const candidateJob = employerJobToJob(employerJob);
      expect(candidateJob.id).toBe(createdJobId);
      expect(candidateJob.source).toBe("employer");
      expect(candidateJob.accessSource).toBe("Provided by employer");
      // Screen-reader is verified, accessible_application is employer-provided, captioned_meetings is not-specified
      expect(candidateJob.access).toContain("screen_reader");
      expect(candidateJob.access).toContain("accessible_application");
      expect(candidateJob.access).not.toContain("captioned_meetings");
    });

    it("closes the job and removes it from public listings", async () => {
      const closeRes = await closeJobHandler({ jobId: createdJobId }, employerTokenA);
      expect(closeRes.ok).toBe(true);
      if (closeRes.ok) {
        expect(closeRes.job.status).toBe("closed");
      }

      const publicJobs = await listPublicJobsHandler();
      expect(publicJobs.ok).toBe(true);
      expect(publicJobs.jobs.some((j) => j.id === createdJobId)).toBe(false);

      // Re-publish so we can test applications
      await publishJobHandler({ jobId: createdJobId }, employerTokenA);
    });
  });

  describe("Job Applications & Privacy Protections", () => {
    let applicationId: string;

    it("allows candidate to apply with shared or private accommodations", async () => {
      const applyRes = await applyToJobHandler(
        {
          jobId: createdJobId,
          resumeName: "Carol_Resume_2026.pdf",
          resumeText: "CONFIDENTIAL CANDIDATE RESUME TEXT - SHOULD NOT BE EXPOSED",
          coverLetter: "Excited to apply for the Senior Accessibility Engineer position.",
          accommodations: ["Screen reader assessment", "Extra time"],
          shareAccommodations: false, // Candidate opted out of sharing accommodations initially
        },
        candidateToken,
      );

      expect(applyRes.ok).toBe(true);
      if (applyRes.ok) {
        applicationId = applyRes.application.id;
        expect(applyRes.application.status).toBe("Applied");
        expect(applyRes.application.candidateName).toBe("Candidate Carol");
      }
    });

    it("prevents duplicate applications for the same job and candidate", async () => {
      const duplicateRes = await applyToJobHandler(
        {
          jobId: createdJobId,
          resumeName: "Carol_Resume_2026.pdf",
          resumeText: "Duplicate application",
          coverLetter: "Trying again",
          accommodations: [],
          shareAccommodations: false,
        },
        candidateToken,
      );

      expect(duplicateRes.ok).toBe(false);
      expect(duplicateRes.error).toMatch(/already applied/i);
    });

    it("NEVER exposes sensitive profile fields or unshared accommodations to the employer", async () => {
      const appsRes = await listApplicationsForEmployerHandler(
        { jobId: createdJobId },
        employerTokenA,
      );

      expect(appsRes.ok).toBe(true);
      if (appsRes.ok) {
        const app = appsRes.applications.find((a) => a.id === applicationId);
        expect(app).toBeDefined();
        // Since shareAccommodations was false, accommodations MUST be sanitized (empty)
        expect(app?.accommodations).toEqual([]);
        // Raw resume text must NEVER be returned to the employer (stripped for privacy)
        expect(app?.resumeText).toBe("");
        // Candidate public application fields are visible
        expect(app?.resumeName).toBe("Carol_Resume_2026.pdf");
        expect(app?.coverLetter).toBe(
          "Excited to apply for the Senior Accessibility Engineer position.",
        );
        expect(app?.candidateName).toBe("Candidate Carol");
      }
    });

    it("allows the employer to update application status and interview link", async () => {
      const statusRes = await updateApplicationStatusHandler(
        {
          applicationId,
          status: "Interview",
          interviewMeetingLink: "https://meet.google.com/abc-defg-hij",
        },
        employerTokenA,
      );

      expect(statusRes.ok).toBe(true);
      if (statusRes.ok) {
        expect(statusRes.application.status).toBe("Interview");
        expect(statusRes.application.interviewMeetingLink).toBe(
          "https://meet.google.com/abc-defg-hij",
        );
      }
    });

    it("prevents Employer B from managing applications for Employer A's job", async () => {
      const unauthorizedUpdate = await updateApplicationStatusHandler(
        {
          applicationId,
          status: "Offer",
        },
        employerTokenB,
      );

      expect(unauthorizedUpdate.ok).toBe(false);
      expect(unauthorizedUpdate.error).toMatch(/only manage applications for your own jobs/i);
    });

    it("loads published employer jobs directly via getPublicJobHandler and hides drafts", async () => {
      const pubLookup = await getPublicJobHandler(createdJobId);
      expect(pubLookup.ok).toBe(true);
      expect(pubLookup.job?.id).toBe(createdJobId);
      expect(pubLookup.job?.source).toBe("employer");

      const draftRes = await createJobHandler(
        {
          title: "Unpublished Draft Role",
          company: "TechInclusive India",
          description: "Should not be publicly accessible while draft.",
          location: "Mumbai",
          workMode: "Remote",
          employmentType: "Full-time",
          experienceLevel: "Fresher",
          skills: ["React"],
          accessibilityFeatures: [{ key: "remote_work", status: "employer-provided" }],
          inclusionFeatures: [],
          status: "draft",
        },
        employerTokenA,
      );
      expect(draftRes.ok).toBe(true);
      if (draftRes.ok) {
        const draftLookup = await getPublicJobHandler(draftRes.job.id);
        expect(draftLookup.ok).toBe(false);
        expect(draftLookup.job).toBeNull();

        const applyDraft = await applyToJobHandler(
          {
            jobId: draftRes.job.id,
            resumeName: "Carol_Resume_2026.pdf",
            resumeText: "",
            coverLetter: "Trying draft role",
            accommodations: [],
            accommodationNote: "",
            shareAccommodations: false,
          },
          candidateToken,
        );
        expect(applyDraft.ok).toBe(false);
      }
    });

    it("returns persisted status and interview link to candidate without leaking demo apps to other users", async () => {
      const myApps = await getMyApplicationsHandler(candidateToken);
      expect(myApps.ok).toBe(true);
      const mine = myApps.applications.find((a) => a.jobId === createdJobId);
      expect(mine).toBeDefined();
      expect(mine?.status).toBe("Interview");
      expect(mine?.interviewMeetingLink).toBe("https://meet.google.com/abc-defg-hij");
      expect(mine?.jobTitle).toBe("Senior Accessibility Engineer");

      const otherReg = await registerAccountHandler({
        fullName: "Candidate Dave",
        email: `cand_dave_${Date.now()}@jobseeker.in`,
        password: "StrongPassword123!",
        role: "candidate",
      });
      expect(otherReg.ok).toBe(true);
      const otherApps = await getMyApplicationsHandler(otherReg.token);
      expect(otherApps.ok).toBe(true);
      expect(otherApps.applications).toEqual([]);
    });

    it("computes the saved match score on the server and ignores a client-supplied value", async () => {
      const created = await createJobHandler(
        {
          title: "Server Scored Role",
          company: "TechInclusive India",
          description: "Score computation test role.",
          location: "Bengaluru",
          workMode: "Hybrid",
          employmentType: "Full-time",
          experienceLevel: "2-5 years",
          skills: ["React", "TypeScript"],
          accessibilityFeatures: [],
          inclusionFeatures: [],
          status: "draft",
        },
        employerTokenA,
      );
      if (!created.ok) throw new Error(created.error);
      expect((await publishJobHandler({ jobId: created.job.id }, employerTokenA)).ok).toBe(true);

      const email = `cand_score_${Date.now()}@jobseeker.in`;
      const reg = await registerAccountHandler({
        fullName: "Score Candidate",
        email,
        password: "StrongPassword123!",
        role: "candidate",
      });
      expect(reg.ok).toBe(true);

      const profile = {
        ...EMPTY_PROFILE,
        skills: ["React", "TypeScript"],
        experienceBand: "2-5 years" as const,
        workPreference: "Hybrid" as const,
        preferredLocation: "Bengaluru",
      };
      const db = await getDatabase();
      db.prepare(
        `INSERT INTO profiles (email, profile_data, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)
         ON CONFLICT(email) DO UPDATE SET profile_data = excluded.profile_data`,
      ).run(email, JSON.stringify(profile));

      const job = (await getPublicJobHandler(created.job.id)).job!;
      const expected = scoreJob(profile, job).total;
      expect(expected).toBeGreaterThan(0);

      const applied = await applyToJobHandler(
        {
          jobId: created.job.id,
          resumeName: "score.pdf",
          coverLetter: "Server scoring test",
          accommodations: [],
          shareAccommodations: false,
          // A tampered client value must not be trusted or saved.
          matchScore: 100,
        } as Parameters<typeof applyToJobHandler>[0],
        reg.token,
      );
      expect(applied.ok).toBe(true);
      if (applied.ok) {
        expect(applied.application.matchScore).toBe(expected);
        expect(applied.application.matchScore).not.toBe(100);
      }
    });

    it("computes matchScore from matching logic and respects display/accommodation consent flags", async () => {
      const pubLookup = await getPublicJobHandler(createdJobId);
      const job = pubLookup.job!;
      const profile = {
        ...EMPTY_PROFILE,
        name: "Candidate Carol",
        displayName: "Carol C.",
        pronouns: "she/her",
        legalName: "Carol Legal Name",
        email: "carol@example.com",
        headline: "Accessibility Engineer",
        skills: ["React", "TypeScript", "WCAG", "ARIA"],
        experienceBand: "2-5 years" as const,
        workPreference: "Hybrid" as const,
        shareDisplayName: false,
        shareLegalName: false,
        sharePronouns: false,
      };

      const payload = buildApplicationPayload(
        {
          fullName: profile.name,
          preferredName: profile.displayName,
          email: profile.email,
          headline: profile.headline,
          resumeName: "carol.pdf",
          resumeText: "React TypeScript WCAG ARIA",
          accommodations: ["Captioned interview / live subtitles"],
          accNote: "Need live captions",
          requestText: "",
          shareRequests: false,
          pronouns: profile.pronouns,
          legalName: profile.legalName,
          shareDisplayName: false,
          shareLegalName: false,
          sharePronouns: false,
          q1: "Strong accessibility background",
          extraNote: "",
        },
        profile,
        job,
      );

      expect(payload.matchScore).toBeGreaterThan(0);
      expect(payload.preferredName).toBe("");
      expect(payload.shareAccommodations).toBe(false);
      expect(payload.accommodationNote).toBe("Need live captions");
      expect(payload.pronouns).toBe("");
      expect(payload.sharePronouns).toBe(false);
      expect(payload.legalName).toBe("");
      expect(payload.shareLegalName).toBe(false);

      const optedInPayload = buildApplicationPayload(
        {
          fullName: profile.name,
          preferredName: profile.displayName,
          email: profile.email,
          headline: profile.headline,
          resumeName: "carol.pdf",
          resumeText: "React TypeScript WCAG ARIA",
          accommodations: [],
          accNote: "",
          requestText: "",
          shareRequests: false,
          pronouns: "they/them",
          legalName: "Carol Legal",
          shareDisplayName: false,
          shareLegalName: true,
          sharePronouns: true,
          q1: "Strong accessibility background",
          extraNote: "",
        },
        profile,
        job,
      );
      expect(optedInPayload.pronouns).toBe("they/them");
      expect(optedInPayload.sharePronouns).toBe(true);
      expect(optedInPayload.legalName).toBe("Carol Legal");
      expect(optedInPayload.shareLegalName).toBe(true);
    });

    it("binds created and updated job company to the approved employer account (F4)", async () => {
      const created = await createJobHandler(
        {
          title: "Company Bound Role",
          company: "Spoofed Rival Corp",
          description: "Testing that employer cannot spoof company name.",
          location: "Bengaluru",
          workMode: "Remote",
          employmentType: "Full-time",
          experienceLevel: "0-2 years",
          skills: ["React"],
          accessibilityFeatures: [],
          inclusionFeatures: [],
          status: "draft",
        },
        employerTokenA,
      );
      expect(created.ok).toBe(true);
      if (created.ok) {
        expect(created.job.company).toBe("TechInclusive India");
        const updated = await updateJobHandler(
          { jobId: created.job.id, company: "Another Spoofed Corp" },
          employerTokenA,
        );
        expect(updated.ok).toBe(true);
        if (updated.ok) expect(updated.job.company).toBe("TechInclusive India");
      }
    });

    it("escapes HTML special characters in notification email values (F7)", async () => {
      const { escapeHtml } = await import("@/lib/jobs.server");
      const escaped = escapeHtml("<script>alert(\"xss\")</script> & 'test'");
      expect(escaped).toBe(
        "&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &#39;test&#39;",
      );
      expect(escaped).not.toContain("<script>");
    });
  });
});
