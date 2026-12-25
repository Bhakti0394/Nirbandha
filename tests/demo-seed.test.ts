import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import { afterAll, describe, expect, it } from "vitest";

const tempDb = path.join(os.tmpdir(), `nirbandha-demo-seed-${Date.now()}.sqlite`);
process.env["ABLEO_AUTH_DB"] = tempDb;

describe("Demo seeding (F10)", () => {
  afterAll(() => {
    for (const ext of ["", "-wal", "-shm"]) {
      try {
        fs.unlinkSync(tempDb + ext);
      } catch {
        // ignore cleanup errors
      }
    }
  });

  it("seeds demo jobs without fake candidate confirmations, feedback, or answer votes", async () => {
    const { getDatabase } = await import("@/lib/auth.server");
    const { getJobAccessDetailHandler } = await import("@/lib/passport.server");
    const { getCompanyFeedbackSummaryHandler } = await import("@/lib/feedback.server");
    const { ensureDemoEmployersSeeded } = await import("@/lib/demo-seed.server");

    // Ensure passport & feedback tables exist on this fresh temp DB
    await getCompanyFeedbackSummaryHandler("Meridian Systems");
    await getJobAccessDetailHandler("demo-job-meridian-backend");

    await ensureDemoEmployersSeeded();
    const db = await getDatabase();
    const jobs = db
      .prepare("SELECT COUNT(*) AS count FROM employer_jobs WHERE id LIKE 'demo-job-%'")
      .get() as { count: number };
    const fb = db
      .prepare("SELECT COUNT(*) AS count FROM accessibility_feedback WHERE id LIKE 'demo-fb-%'")
      .get() as { count: number };
    const votes = db
      .prepare("SELECT COUNT(*) AS count FROM job_access_answer_votes WHERE id LIKE 'demo-vote-%'")
      .get() as { count: number };
    expect(jobs.count).toBeGreaterThan(0);
    expect(fb.count).toBe(0);
    expect(votes.count).toBe(0);
  });
});
