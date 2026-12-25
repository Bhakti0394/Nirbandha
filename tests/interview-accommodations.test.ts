import { beforeAll, describe, expect, it } from "vitest";
import { getDatabase, registerAccountHandler } from "@/lib/auth.server";
import {
  applyToJobHandler,
  createJobHandler,
  getMyApplicationsHandler,
  listApplicationsForEmployerHandler,
  publishJobHandler,
  updateApplicationStatusHandler,
  updateInterviewAccommodationsHandler,
} from "@/lib/jobs.server";

describe("Interview access confirmation (Feature 1)", () => {
  let ownerToken: string;
  let otherEmployerToken: string;
  let candidateToken: string;
  let otherCandidateToken: string;
  let jobId: string;
  let sharedAppId: string;
  let privateAppId: string;

  beforeAll(async () => {
    const stamp = Date.now();
    const ownerEmail = `f1_owner_${stamp}@company.org`;
    const otherEmpEmail = `f1_other_emp_${stamp}@company.org`;
    const candEmail = `f1_cand_${stamp}@jobseeker.in`;
    const otherCandEmail = `f1_other_cand_${stamp}@jobseeker.in`;

    const owner = await registerAccountHandler({
      fullName: "Owner Employer",
      email: ownerEmail,
      password: "StrongPassword123!",
      role: "employer",
      companyName: "AccessConfirm Co",
    });
    expect(owner.ok).toBe(true);
    ownerToken = owner.token!;

    const otherEmp = await registerAccountHandler({
      fullName: "Other Employer",
      email: otherEmpEmail,
      password: "StrongPassword123!",
      role: "employer",
      companyName: "Other Co",
    });
    expect(otherEmp.ok).toBe(true);
    otherEmployerToken = otherEmp.token!;

    const db = await getDatabase();
    db.prepare("UPDATE users SET employer_status = 'approved' WHERE email IN (?, ?)").run(
      ownerEmail,
      otherEmpEmail,
    );

    const created = await createJobHandler(
      {
        title: "Accessibility Specialist",
        company: "AccessConfirm Co",
        description: "Testing interview access confirmation.",
        location: "Bengaluru",
        workMode: "Remote",
        employmentType: "Full-time",
        experienceLevel: "0-2 years",
        skills: ["React", "WAI-ARIA"],
        accessibilityFeatures: [],
        inclusionFeatures: [],
        status: "draft",
      },
      ownerToken,
    );
    if (!created.ok) throw new Error(created.error);
    jobId = created.job.id;
    expect((await publishJobHandler({ jobId }, ownerToken)).ok).toBe(true);

    const cand = await registerAccountHandler({
      fullName: "Candidate One",
      email: candEmail,
      password: "StrongPassword123!",
      role: "candidate",
    });
    expect(cand.ok).toBe(true);
    candidateToken = cand.token!;

    const otherCand = await registerAccountHandler({
      fullName: "Candidate Two",
      email: otherCandEmail,
      password: "StrongPassword123!",
      role: "candidate",
    });
    expect(otherCand.ok).toBe(true);
    otherCandidateToken = otherCand.token!;

    const sharedApp = await applyToJobHandler(
      {
        jobId,
        resumeName: "cand1.pdf",
        resumeText: "React WAI-ARIA",
        coverLetter: "Looking forward to interviewing.",
        accommodations: [
          "Captioned interview / live subtitles",
          "Written questions / chat-based interview",
        ],
        accommodationNote: "Prefer live captions.",
        shareAccommodations: true,
      },
      candidateToken,
    );
    if (!sharedApp.ok) throw new Error(sharedApp.error);
    sharedAppId = sharedApp.application.id;

    const privateApp = await applyToJobHandler(
      {
        jobId,
        resumeName: "cand2.pdf",
        resumeText: "React",
        coverLetter: "Applying without sharing accommodations.",
        accommodations: ["Indian Sign Language (ISL) interpreter"],
        accommodationNote: "Private note",
        shareAccommodations: false,
      },
      otherCandidateToken,
    );
    if (!privateApp.ok) throw new Error(privateApp.error);
    privateAppId = privateApp.application.id;
  });

  it("rejects updates before application status is Interview", async () => {
    const res = await updateInterviewAccommodationsHandler(
      {
        applicationId: sharedAppId,
        confirmations: [{ item: "Captioned interview / live subtitles", status: "confirmed" }],
      },
      ownerToken,
    );
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/interview/i);
  });

  it("rejects wrong employer, invalid status, unshared item, and cannot_provide without note", async () => {
    await updateApplicationStatusHandler(
      { applicationId: sharedAppId, status: "Interview" },
      ownerToken,
    );
    await updateApplicationStatusHandler(
      { applicationId: privateAppId, status: "Interview" },
      ownerToken,
    );

    // Wrong employer
    const wrongEmp = await updateInterviewAccommodationsHandler(
      {
        applicationId: sharedAppId,
        confirmations: [{ item: "Captioned interview / live subtitles", status: "confirmed" }],
      },
      otherEmployerToken,
    );
    expect(wrongEmp.ok).toBe(false);

    // Unshared item (candidate chose shareAccommodations: false)
    const unshared = await updateInterviewAccommodationsHandler(
      {
        applicationId: privateAppId,
        confirmations: [{ item: "Indian Sign Language (ISL) interpreter", status: "confirmed" }],
      },
      ownerToken,
    );
    expect(unshared.ok).toBe(false);

    // Item not requested by candidate
    const notRequested = await updateInterviewAccommodationsHandler(
      {
        applicationId: sharedAppId,
        confirmations: [{ item: "Quiet, low-distraction interview space", status: "confirmed" }],
      },
      ownerToken,
    );
    expect(notRequested.ok).toBe(false);

    // Invalid status
    const invalidStatus = await updateInterviewAccommodationsHandler(
      {
        applicationId: sharedAppId,
        confirmations: [{ item: "Captioned interview / live subtitles", status: "approved" }],
      },
      ownerToken,
    );
    expect(invalidStatus.ok).toBe(false);

    // Cannot provide without note
    const missingNote = await updateInterviewAccommodationsHandler(
      {
        applicationId: sharedAppId,
        confirmations: [{ item: "Captioned interview / live subtitles", status: "cannot_provide" }],
      },
      ownerToken,
    );
    expect(missingNote.ok).toBe(false);
  });

  it("persists Confirmed and Cannot provide (with note & optional alternative) for owner and candidate only", async () => {
    const res = await updateInterviewAccommodationsHandler(
      {
        applicationId: sharedAppId,
        confirmations: [
          { item: "Captioned interview / live subtitles", status: "confirmed" },
          {
            item: "Written questions / chat-based interview",
            status: "cannot_provide",
            note: "Panel interview is live video with captions.",
            alternative: "Questions will be pasted into the meeting chat in real time.",
          },
        ],
      },
      ownerToken,
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.application.accommodationConfirmations).toHaveLength(2);
      expect(res.application.accommodationConfirmations?.[0]?.status).toBe("confirmed");
      expect(res.application.accommodationConfirmations?.[1]?.status).toBe("cannot_provide");
      expect(res.application.accommodationConfirmations?.[1]?.alternative).toContain(
        "meeting chat",
      );
    }

    // Owning candidate sees confirmations
    const mine = await getMyApplicationsHandler(candidateToken);
    expect(mine.ok).toBe(true);
    const myApp = mine.applications.find((a) => a.id === sharedAppId);
    expect(myApp?.accommodationConfirmations?.[0]?.status).toBe("confirmed");

    // Wrong candidate does not see Candidate One's application
    const otherMine = await getMyApplicationsHandler(otherCandidateToken);
    expect(otherMine.applications.find((a) => a.id === sharedAppId)).toBeUndefined();
    const otherPrivate = otherMine.applications.find((a) => a.id === privateAppId);
    expect(otherPrivate?.accommodationConfirmations).toEqual([]);

    // Employer list returns confirmations only for shared applications
    const empApps = await listApplicationsForEmployerHandler({ jobId }, ownerToken);
    expect(empApps.ok).toBe(true);
    if (empApps.ok) {
      const empShared = empApps.applications.find((a) => a.id === sharedAppId);
      const empPrivate = empApps.applications.find((a) => a.id === privateAppId);
      expect(empShared?.accommodationConfirmations?.[0]?.status).toBe("confirmed");
      expect(empPrivate?.accommodationConfirmations).toEqual([]);
    }
  });

  it("handles legacy applications with empty/missing accommodation_confirmations cleanly", async () => {
    const db = await getDatabase();
    db.prepare("UPDATE job_applications SET accommodation_confirmations = '' WHERE id = ?").run(
      sharedAppId,
    );
    const mine = await getMyApplicationsHandler(candidateToken);
    const myApp = mine.applications.find((a) => a.id === sharedAppId);
    expect(myApp?.accommodationConfirmations).toEqual([]);
  });
});
