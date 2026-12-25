import { ensureSqliteTables, getSessionUser } from "./jobs.server";
import { getDatabase } from "./auth.server";
import { isMongoConfigured, getMongoDb } from "./mongodb.server";
import { JOBS } from "./jobs-data";

/**
 * Candidate accessibility feedback is stored on the server so that every
 * candidate — not just the one who submitted it — can benefit from it.
 *
 * PRIVACY: individual submissions (notes, ratings, identity) are never returned
 * by the aggregate endpoint. A company summary is only produced once at least
 * MIN_RESPONSES submissions exist, and it contains averages and barrier counts
 * only.
 */

export const FEEDBACK_CATEGORY_KEYS = [
  "application",
  "interview",
  "communication",
  "assessment",
] as const;
export type FeedbackCategoryKey = (typeof FEEDBACK_CATEGORY_KEYS)[number];

export const MIN_FEEDBACK_RESPONSES = 3;

export type FeedbackSubmission = {
  jobId: string;
  company: string;
  ratings: Partial<Record<FeedbackCategoryKey, number>>;
  barriers: string[];
  note: string;
  anonymous: boolean;
};

export type CompanyFeedbackSummary =
  | { ok: true; enough: false; responses: number; company: string }
  | {
      ok: true;
      enough: true;
      responses: number;
      company: string;
      averages: Record<FeedbackCategoryKey, number>;
      barriers: { label: string; count: number }[];
    }
  | { ok: false; error: string };

type FeedbackDoc = {
  id: string;
  jobId: string;
  company: string;
  candidateId?: string;
  ratings: Partial<Record<FeedbackCategoryKey, number>>;
  barriers: string[];
  note: string;
  anonymous: boolean;
  createdAt: string;
};

let tableReady = false;

async function ensureFeedbackTable(): Promise<void> {
  if (tableReady) return;
  const db = await getDatabase();
  db.exec(`
    CREATE TABLE IF NOT EXISTS accessibility_feedback (
      id TEXT PRIMARY KEY,
      job_id TEXT NOT NULL,
      company TEXT NOT NULL,
      candidate_id TEXT,
      ratings TEXT NOT NULL DEFAULT '{}',
      barriers TEXT NOT NULL DEFAULT '[]',
      note TEXT NOT NULL DEFAULT '',
      anonymous INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);
  tableReady = true;
}

function parseJson<T>(value: unknown, fallback: T): T {
  if (typeof value !== "string") return (value as T) ?? fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function normaliseRatings(value: unknown): Partial<Record<FeedbackCategoryKey, number>> {
  const raw = typeof value === "string" ? parseJson<Record<string, unknown>>(value, {}) : value;
  const out: Partial<Record<FeedbackCategoryKey, number>> = {};
  if (!raw || typeof raw !== "object") return out;
  for (const key of FEEDBACK_CATEGORY_KEYS) {
    const n = Number((raw as Record<string, unknown>)[key]);
    if (Number.isFinite(n) && n >= 1 && n <= 5) out[key] = n;
  }
  return out;
}

function docFromRow(row: Record<string, unknown>): FeedbackDoc {
  return {
    id: String(row["id"]),
    jobId: String(row["job_id"]),
    company: String(row["company"]),
    ...(row["candidate_id"] ? { candidateId: String(row["candidate_id"]) } : {}),
    ratings: normaliseRatings(row["ratings"]),
    barriers: parseJson<string[]>(row["barriers"], []),
    note: String(row["note"] || ""),
    anonymous: Boolean(row["anonymous"]),
    createdAt: String(row["created_at"] || ""),
  };
}

async function resolveJobCompany(jobId: string): Promise<string | null> {
  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      const doc = await mongo
        .collection("employer_jobs")
        .findOne({ id: jobId }, { projection: { company: 1 } });
      if (doc?.["company"]) {
        const name = String(doc["company"]).trim();
        if (name) return name;
      }
    } catch {
      // fall through to SQLite / static jobs
    }
  }
  await ensureSqliteTables();
  const db = await getDatabase();
  const row = db.prepare("SELECT company FROM employer_jobs WHERE id = ?").get(jobId) as
    | { company?: string }
    | undefined;
  if (row?.company?.trim()) return row.company.trim();
  const staticJob = JOBS.find((j) => j.id === jobId);
  return staticJob?.company.trim() || null;
}

export async function submitFeedbackHandler(
  data: FeedbackSubmission,
  explicitToken?: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await getSessionUser(explicitToken);
  if (!user) return { ok: false, error: "Please sign in to share accessibility feedback." };
  // Feedback describes a candidate's own application experience.
  if (user.role !== "candidate" && !user.isAdmin) {
    return { ok: false, error: "Only candidate accounts can share application feedback." };
  }

  const id = `fb-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const now = new Date().toISOString();
  if (!Object.keys(data.ratings).length && !data.barriers.length && !data.note.trim()) {
    return { ok: false, error: "Add at least one rating or note before submitting." };
  }
  const company = await resolveJobCompany(data.jobId);
  if (!company) return { ok: false, error: "This listing has no company to review." };

  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      // Feedback describes an application experience, so it is only accepted
      // from candidates who actually applied to this job.
      const application = await mongo
        .collection("job_applications")
        .findOne({ jobId: data.jobId, candidateId: user.id });
      if (!application) {
        return { ok: false, error: "You can share feedback after you apply to this job." };
      }
      const existing = await mongo
        .collection("accessibility_feedback")
        .findOne({ jobId: data.jobId, candidateId: user.id });
      if (existing) {
        return { ok: false, error: "You have already shared feedback for this job." };
      }
      await mongo.collection("accessibility_feedback").insertOne({
        id,
        jobId: data.jobId,
        company,
        candidateId: user.id,
        ratings: data.ratings,
        barriers: data.barriers,
        note: data.note,
        anonymous: data.anonymous,
        createdAt: now,
      });
      return { ok: true };
    } catch (err) {
      console.warn("MongoDB submitFeedback error:", err);
    }
  }

  await ensureFeedbackTable();
  await ensureSqliteTables();
  const db = await getDatabase();
  const application = db
    .prepare("SELECT id FROM job_applications WHERE job_id = ? AND candidate_id = ?")
    .get(data.jobId, user.id);
  if (!application) {
    return { ok: false, error: "You can share feedback after you apply to this job." };
  }
  const existing = db
    .prepare("SELECT id FROM accessibility_feedback WHERE job_id = ? AND candidate_id = ?")
    .get(data.jobId, user.id);
  if (existing) return { ok: false, error: "You have already shared feedback for this job." };

  db.prepare(
    `INSERT INTO accessibility_feedback
     (id, job_id, company, candidate_id, ratings, barriers, note, anonymous, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    data.jobId,
    company,
    user.id,
    JSON.stringify(data.ratings),
    JSON.stringify(data.barriers),
    data.note,
    data.anonymous ? 1 : 0,
    now,
  );
  return { ok: true };
}

function summarise(docs: FeedbackDoc[], company: string): CompanyFeedbackSummary {
  if (docs.length < MIN_FEEDBACK_RESPONSES) {
    return { ok: true, company, enough: false, responses: docs.length };
  }
  const averages = {} as Record<FeedbackCategoryKey, number>;
  for (const key of FEEDBACK_CATEGORY_KEYS) {
    const values = docs
      .map((d) => d.ratings[key])
      .filter((v): v is number => typeof v === "number");
    averages[key] = values.length
      ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10
      : 0;
  }
  const counts = new Map<string, number>();
  for (const doc of docs) {
    for (const barrier of doc.barriers) {
      counts.set(barrier, (counts.get(barrier) ?? 0) + 1);
    }
  }
  const barriers = Array.from(counts.entries())
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);
  return { ok: true, company, enough: true, responses: docs.length, averages, barriers };
}

export async function getCompanyFeedbackSummaryHandler(
  company: string,
): Promise<CompanyFeedbackSummary> {
  const target = company.trim();
  if (!target) return { ok: false, error: "Company is required." };

  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      const docs = await mongo
        .collection("accessibility_feedback")
        .find({ company: target })
        .limit(500)
        .toArray();
      const mapped: FeedbackDoc[] = docs.map((d) => ({
        id: String(d["id"]),
        jobId: String(d["jobId"]),
        company: String(d["company"]),
        ratings: normaliseRatings(d["ratings"]),
        barriers: Array.isArray(d["barriers"]) ? (d["barriers"] as string[]) : [],
        note: String(d["note"] || ""),
        anonymous: Boolean(d["anonymous"]),
        createdAt: String(d["createdAt"] || ""),
      }));
      return summarise(mapped, target);
    } catch (err) {
      console.warn("MongoDB company feedback summary error:", err);
    }
  }

  await ensureFeedbackTable();
  const db = await getDatabase();
  const rows = db
    .prepare("SELECT * FROM accessibility_feedback WHERE company = ? LIMIT 500")
    .all(target) as Record<string, unknown>[];
  return summarise(rows.map(docFromRow), target);
}
