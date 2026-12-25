import { z } from "zod";
import { getDatabase } from "./auth.server";
import { getSessionUser } from "./jobs.server";
import { isMongoConfigured, getMongoDb } from "./mongodb.server";
import { normalisePrefs } from "./accessibility";
import { ACCESS_FEATURES, type AccessFeature } from "./jobs-data";
import {
  DEFAULT_ANSWER_STALE_DAYS,
  employerAccessScore,
  getAnswerFreshness,
  isPositiveFeedbackRatings,
  type AccessAnswer,
  type EmployerAccessJob,
  type EmployerAccessScore,
} from "./passport";

export function getConfiguredStaleDays(): number {
  const raw = Number(process.env["PASSPORT_ANSWER_STALE_DAYS"]);
  return Number.isFinite(raw) && raw >= 0 ? Math.floor(raw) : DEFAULT_ANSWER_STALE_DAYS;
}

/**
 * Accessibility Passport storage.
 *
 * A candidate's stated need is compared with what the employer listed. When it
 * is not listed the candidate can ask the employer once; the employer's answer
 * is stored with its source and date and is then shown to every candidate for
 * that job. Candidate confirmations come from feedback left by people who
 * actually applied, so the trust level is earned rather than assigned.
 */

export type AccessQuestion = {
  jobId: string;
  jobTitle: string;
  company: string;
  need: AccessFeature;
  label: string;
  candidateCount: number;
  lastAskedAt: string;
  recheck?: boolean | undefined;
};

export type JobAccessDetail = {
  ok: true;
  jobId: string;
  answers: AccessAnswer[];
  /** Needs this candidate already asked about, so the button is not repeated. */
  askedNeeds: AccessFeature[];
  /** The signed-in candidate applied here, so they may confirm/dispute answers. */
  canReview: boolean;
  myVotes: Record<string, "confirm" | "dispute">;
  pendingQuestions: number;
  confirmations: number;
  lastConfirmation?: string | undefined;
  audit?:
    | { checkedAt: string; url: string; failures: number; critical: number; incomplete?: boolean }
    | undefined;
};

export type EmployerAccessInsights = {
  ok: true;
  score: EmployerAccessScore;
  questions: AccessQuestion[];
  answered: (AccessAnswer & {
    jobTitle: string;
    jobId: string;
    needsRecheck?: boolean | undefined;
    ageLabel?: string | undefined;
  })[];
  jobs: {
    id: string;
    title: string;
    status: "draft" | "published" | "closed";
    applicationUrl: string;
  }[];
};

type JobRecord = {
  id: string;
  employerId: string;
  title: string;
  company: string;
  status: "draft" | "published" | "closed";
  access: AccessFeature[];
  applicationUrl: string;
};

let tablesReady = false;

async function ensurePassportTables(): Promise<void> {
  if (tablesReady) return;
  const db = await getDatabase();
  db.exec(`
    CREATE TABLE IF NOT EXISTS job_access_answers (
      id TEXT PRIMARY KEY,
      job_id TEXT NOT NULL,
      need TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('met', 'not_met')),
      source TEXT NOT NULL DEFAULT '',
      employer_id TEXT NOT NULL DEFAULT '',
      answered_at TEXT NOT NULL,
      UNIQUE (job_id, need)
    );

    CREATE TABLE IF NOT EXISTS job_access_requests (
      id TEXT PRIMARY KEY,
      job_id TEXT NOT NULL,
      need TEXT NOT NULL,
      candidate_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE (job_id, need, candidate_id)
    );

    CREATE TABLE IF NOT EXISTS job_access_audits (
      job_id TEXT PRIMARY KEY,
      url TEXT NOT NULL,
      checked_at TEXT NOT NULL,
      failures INTEGER NOT NULL DEFAULT 0,
      critical INTEGER NOT NULL DEFAULT 0,
      incomplete INTEGER NOT NULL DEFAULT 0
    );

    -- A candidate who actually applied can confirm or dispute one employer answer.
    CREATE TABLE IF NOT EXISTS job_access_answer_votes (
      id TEXT PRIMARY KEY,
      job_id TEXT NOT NULL,
      need TEXT NOT NULL,
      candidate_id TEXT NOT NULL,
      vote TEXT NOT NULL CHECK (vote IN ('confirm', 'dispute')),
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      UNIQUE (job_id, need, candidate_id)
    );
  `);
  try {
    db.exec("ALTER TABLE job_access_audits ADD COLUMN incomplete INTEGER NOT NULL DEFAULT 0");
  } catch {
    // Column already present.
  }
  tablesReady = true;
}

function parseFeatures(value: unknown): AccessFeature[] {
  const raw = typeof value === "string" ? safeJson(value) : value;
  if (!Array.isArray(raw)) return [];
  return raw
    .map((entry) => {
      if (typeof entry === "string") return entry;
      if (entry && typeof entry === "object") {
        const record = entry as Record<string, unknown>;
        if (record["status"] === "not-specified") return "";
        return String(record["key"] ?? record["feature"] ?? "");
      }
      return "";
    })
    .filter((key): key is AccessFeature => key in ACCESS_FEATURES);
}

function safeJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return [];
  }
}

async function loadJobRecord(jobId: string): Promise<JobRecord | null> {
  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      const doc = await mongo.collection("employer_jobs").findOne({ id: jobId });
      if (!doc) return null;
      return {
        id: String(doc["id"]),
        employerId: String(doc["employerId"] ?? doc["employer_id"] ?? ""),
        title: String(doc["title"] ?? ""),
        company: String(doc["company"] ?? ""),
        status: (String(doc["status"] ?? "draft") as JobRecord["status"]) ?? "draft",
        access: parseFeatures(doc["accessibilityFeatures"] ?? doc["accessibility_features"]),
        applicationUrl: String(doc["applicationUrl"] ?? doc["application_url"] ?? ""),
      };
    } catch {
      // fall through to SQLite
    }
  }

  await ensurePassportTables();
  const db = await getDatabase();
  let row: Record<string, unknown> | undefined;
  try {
    row = db.prepare("SELECT * FROM employer_jobs WHERE id = ?").get(jobId) as
      Record<string, unknown> | undefined;
  } catch {
    return null;
  }
  if (!row) return null;
  return {
    id: String(row["id"]),
    employerId: String(row["employer_id"] ?? ""),
    title: String(row["title"] ?? ""),
    company: String(row["company"] ?? ""),
    status: String(row["status"] ?? "draft") as JobRecord["status"],
    access: parseFeatures(row["accessibility_features"]),
    applicationUrl: String(row["application_url"] ?? ""),
  };
}

async function readAnswers(jobId: string): Promise<AccessAnswer[]> {
  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      const docs = await mongo.collection("job_access_answers").find({ jobId }).toArray();
      return docs.map((doc) => ({
        key: String(doc["need"]) as AccessFeature,
        status: doc["status"] === "not_met" ? "not_met" : "met",
        source: String(doc["source"] ?? ""),
        answeredAt: String(doc["answeredAt"] ?? ""),
      }));
    } catch {
      // fall through
    }
  }
  await ensurePassportTables();
  const db = await getDatabase();
  try {
    const rows = db
      .prepare("SELECT * FROM job_access_answers WHERE job_id = ?")
      .all(jobId) as Record<string, unknown>[];
    return rows.map((row) => ({
      key: String(row["need"]) as AccessFeature,
      status: row["status"] === "not_met" ? "not_met" : "met",
      source: String(row["source"] ?? ""),
      answeredAt: String(row["answered_at"] ?? ""),
    }));
  } catch {
    return [];
  }
}

async function confirmationsFor(company: string): Promise<{ count: number; last?: string }> {
  if (!company) return { count: 0 };
  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      const docs = await mongo
        .collection("accessibility_feedback")
        .find({ company })
        .project({ createdAt: 1, ratings: 1 })
        .toArray();
      const positive = docs.filter((doc) => isPositiveFeedbackRatings(doc["ratings"]));
      const dates = positive
        .map((doc) => String(doc["createdAt"] ?? ""))
        .filter(Boolean)
        .sort();
      return {
        count: positive.length,
        ...(dates.length ? { last: dates[dates.length - 1] } : {}),
      };
    } catch {
      // fall through
    }
  }
  await ensurePassportTables();
  const db = await getDatabase();
  try {
    const rows = db
      .prepare("SELECT created_at, ratings FROM accessibility_feedback WHERE company = ?")
      .all(company) as { created_at: string; ratings: string }[];
    const positive = rows.filter((row) => isPositiveFeedbackRatings(row.ratings));
    const dates = positive
      .map((row) => row.created_at)
      .filter(Boolean)
      .sort();
    return { count: positive.length, ...(dates.length ? { last: dates[dates.length - 1] } : {}) };
  } catch {
    return { count: 0 };
  }
}

async function auditFor(jobId: string) {
  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      const doc = await mongo.collection("job_access_audits").findOne({ jobId });
      if (!doc) return null;
      return {
        checkedAt: String(doc["checkedAt"] ?? ""),
        url: String(doc["url"] ?? ""),
        failures: Number(doc["failures"] ?? 0),
        critical: Number(doc["critical"] ?? 0),
        incomplete: Boolean(doc["incomplete"]),
      };
    } catch {
      // fall through
    }
  }
  await ensurePassportTables();
  const db = await getDatabase();
  try {
    const row = db.prepare("SELECT * FROM job_access_audits WHERE job_id = ?").get(jobId) as
      Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      checkedAt: String(row["checked_at"] ?? ""),
      url: String(row["url"] ?? ""),
      failures: Number(row["failures"] ?? 0),
      critical: Number(row["critical"] ?? 0),
      incomplete: Boolean(row["incomplete"]),
    };
  } catch {
    return null;
  }
}

function validNeed(value: string): value is AccessFeature {
  return value in ACCESS_FEATURES;
}

// ---------------------------------------------------------------------------
// Candidate asks / employer answers
// ---------------------------------------------------------------------------

export async function requestAccessNeedHandler(
  data: { jobId: string; need: string },
  explicitToken?: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await getSessionUser(explicitToken);
  if (!user) return { ok: false, error: "Sign in as a candidate to ask this employer." };
  if (user.role !== "candidate" && !user.isAdmin) {
    return { ok: false, error: "Only candidate accounts can ask employers about access needs." };
  }
  if (!validNeed(data.need)) return { ok: false, error: "Unknown accessibility need." };

  const job = await loadJobRecord(data.jobId);
  if (!job || job.status !== "published") {
    return { ok: false, error: "This job is no longer open, so the employer cannot be asked." };
  }
  if (job.access.includes(data.need)) {
    return { ok: false, error: "This need is already listed by the employer." };
  }
  const answers = await readAnswers(job.id);
  const existingAnswer = answers.find((answer) => answer.key === data.need);
  if (existingAnswer) {
    const freshness = getAnswerFreshness(
      existingAnswer.answeredAt,
      new Date(),
      getConfiguredStaleDays(),
    );
    if (!freshness?.isStale) {
      return { ok: false, error: "The employer has already answered this question." };
    }
  }

  const now = new Date().toISOString();
  const id = `ask-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      await mongo
        .collection("job_access_requests")
        .updateOne(
          { jobId: job.id, need: data.need, candidateId: user.id },
          { $set: { createdAt: now }, $setOnInsert: { id } },
          { upsert: true },
        );
      return { ok: true };
    } catch {
      // fall through
    }
  }

  await ensurePassportTables();
  const db = await getDatabase();
  db.prepare(
    `INSERT INTO job_access_requests (id, job_id, need, candidate_id, created_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(job_id, need, candidate_id) DO UPDATE SET created_at = excluded.created_at`,
  ).run(id, job.id, data.need, user.id, now);
  return { ok: true };
}

export async function answerAccessNeedHandler(
  data: { jobId: string; need: string; status: "met" | "not_met"; source?: string | undefined },
  explicitToken?: string,
): Promise<{ ok: true; answer: AccessAnswer } | { ok: false; error: string }> {
  const user = await getSessionUser(explicitToken);
  if (!user) return { ok: false, error: "Please sign in." };
  if (user.role !== "employer" && !user.isAdmin) {
    return { ok: false, error: "Only employer accounts can answer accessibility questions." };
  }
  if (user.role === "employer" && !user.isAdmin && user.employerStatus !== "approved") {
    return { ok: false, error: "Your company must be verified before you can answer candidates." };
  }
  if (!validNeed(data.need)) return { ok: false, error: "Unknown accessibility need." };

  const job = await loadJobRecord(data.jobId);
  if (!job) return { ok: false, error: "Job not found." };
  if (job.employerId !== user.id && !user.isAdmin) {
    return { ok: false, error: "You can only answer questions about your own jobs." };
  }

  const source =
    (data.source ?? "").trim().slice(0, 500) || "Answered by the employer on Nirbandha";
  const now = new Date().toISOString();
  const answer: AccessAnswer = {
    key: data.need,
    status: data.status,
    source,
    answeredAt: now,
  };
  const id = `ans-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      await mongo.collection("job_access_answers").updateOne(
        { jobId: job.id, need: data.need },
        {
          $set: {
            status: data.status,
            source,
            answeredAt: now,
            employerId: user.id,
            jobId: job.id,
            need: data.need,
          },
          $setOnInsert: { id },
        },
        { upsert: true },
      );
      return { ok: true, answer };
    } catch {
      // fall through
    }
  }

  await ensurePassportTables();
  const db = await getDatabase();
  db.prepare(
    `INSERT INTO job_access_answers (id, job_id, need, status, source, employer_id, answered_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(job_id, need) DO UPDATE SET
       status = excluded.status,
       source = excluded.source,
       answered_at = excluded.answered_at,
       employer_id = excluded.employer_id`,
  ).run(id, job.id, data.need, data.status, source, user.id, now);
  return { ok: true, answer };
}

export async function voteAccessAnswerHandler(
  data: { jobId: string; need: string; vote: "confirm" | "dispute"; note?: string | undefined },
  explicitToken?: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await getSessionUser(explicitToken);
  if (!user) return { ok: false, error: "Sign in to confirm or dispute an answer." };
  if (user.role !== "candidate" && !user.isAdmin) {
    return { ok: false, error: "Only candidates who applied can review an employer answer." };
  }
  if (!validNeed(data.need)) return { ok: false, error: "Unknown accessibility need." };

  const job = await loadJobRecord(data.jobId);
  if (!job) return { ok: false, error: "Job not found." };
  const answers = await readAnswers(job.id);
  if (!answers.some((answer) => answer.key === data.need)) {
    return { ok: false, error: "There is no employer answer to review for this need." };
  }
  // Confirming requires lived experience of the process, so an application
  // to this job is mandatory. This is what separates evidence from opinion.
  if (!(await hasAppliedToJob(job.id, user.id))) {
    return { ok: false, error: "You can confirm or dispute this after you apply to this job." };
  }

  const now = new Date().toISOString();
  const id = `vote-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const note = (data.note ?? "").trim().slice(0, 500);

  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      await mongo.collection("job_access_answer_votes").updateOne(
        { jobId: job.id, need: data.need, candidateId: user.id },
        {
          $set: { vote: data.vote, note, createdAt: now },
          $setOnInsert: { id, jobId: job.id, need: data.need, candidateId: user.id },
        },
        { upsert: true },
      );
      return { ok: true };
    } catch {
      // fall through
    }
  }

  await ensurePassportTables();
  const db = await getDatabase();
  db.prepare(
    `INSERT INTO job_access_answer_votes (id, job_id, need, candidate_id, vote, note, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(job_id, need, candidate_id) DO UPDATE SET
       vote = excluded.vote,
       note = excluded.note,
       created_at = excluded.created_at`,
  ).run(id, job.id, data.need, user.id, data.vote, note, now);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Candidate-facing detail for one job
// ---------------------------------------------------------------------------

export type AnswerVoteCounts = { confirms: number; disputes: number };

async function readVoteCounts(jobId: string): Promise<Map<string, AnswerVoteCounts>> {
  const counts = new Map<string, AnswerVoteCounts>();
  const add = (need: string, vote: string) => {
    const current = counts.get(need) ?? { confirms: 0, disputes: 0 };
    if (vote === "confirm") current.confirms += 1;
    else if (vote === "dispute") current.disputes += 1;
    counts.set(need, current);
  };
  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      const docs = await mongo.collection("job_access_answer_votes").find({ jobId }).toArray();
      docs.forEach((doc) => add(String(doc["need"]), String(doc["vote"])));
      return counts;
    } catch {
      // fall through
    }
  }
  await ensurePassportTables();
  const db = await getDatabase();
  try {
    const rows = db
      .prepare("SELECT need, vote FROM job_access_answer_votes WHERE job_id = ?")
      .all(jobId) as { need: string; vote: string }[];
    rows.forEach((row) => add(row.need, row.vote));
  } catch {
    // no votes yet
  }
  return counts;
}

async function readMyVotes(
  jobId: string,
  candidateId: string,
): Promise<Record<string, "confirm" | "dispute">> {
  const votes: Record<string, "confirm" | "dispute"> = {};
  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      const docs = await mongo
        .collection("job_access_answer_votes")
        .find({ jobId, candidateId })
        .toArray();
      docs.forEach((doc) => {
        votes[String(doc["need"])] = doc["vote"] === "dispute" ? "dispute" : "confirm";
      });
      return votes;
    } catch {
      // fall through
    }
  }
  await ensurePassportTables();
  const db = await getDatabase();
  try {
    const rows = db
      .prepare(
        "SELECT need, vote FROM job_access_answer_votes WHERE job_id = ? AND candidate_id = ?",
      )
      .all(jobId, candidateId) as { need: string; vote: string }[];
    rows.forEach((row) => {
      votes[row.need] = row.vote === "dispute" ? "dispute" : "confirm";
    });
  } catch {
    // no votes yet
  }
  return votes;
}

async function hasAppliedToJob(jobId: string, candidateId: string): Promise<boolean> {
  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      const doc = await mongo
        .collection("job_applications")
        .findOne({ jobId, candidateId }, { projection: { id: 1 } });
      return Boolean(doc);
    } catch {
      // fall through
    }
  }
  await ensurePassportTables();
  const db = await getDatabase();
  try {
    const row = db
      .prepare("SELECT id FROM job_applications WHERE job_id = ? AND candidate_id = ?")
      .get(jobId, candidateId);
    return Boolean(row);
  } catch {
    return false;
  }
}

export async function getJobAccessDetailHandler(
  jobId: string,
  explicitToken?: string,
): Promise<JobAccessDetail | { ok: false; error: string }> {
  const job = await loadJobRecord(jobId);
  if (!job) return { ok: false, error: "Job not found." };

  const [answerRows, confirmation, audit, voteCounts] = await Promise.all([
    readAnswers(job.id),
    confirmationsFor(job.company),
    auditFor(job.id),
    readVoteCounts(job.id),
  ]);
  const answers = answerRows.map((answer) => {
    const counts = voteCounts.get(answer.key);
    return {
      ...answer,
      ...(counts ? { confirms: counts.confirms, disputes: counts.disputes } : {}),
    };
  });

  let askedNeeds: AccessFeature[] = [];
  let canReview = false;
  let myVotes: Record<string, "confirm" | "dispute"> = {};
  const staleDays = getConfiguredStaleDays();
  const answerByNeed = new Map(answers.map((a) => [a.key, a]));
  const isActiveRequest = (need: string, createdAt: string) => {
    const ans = answerByNeed.get(need as AccessFeature);
    if (!ans) return true;
    const freshness = getAnswerFreshness(ans.answeredAt, new Date(), staleDays);
    return Boolean(freshness?.isStale && createdAt > ans.answeredAt);
  };
  const user = explicitToken ? await getSessionUser(explicitToken) : null;
  if (user) {
    [canReview, myVotes] = await Promise.all([
      hasAppliedToJob(job.id, user.id),
      readMyVotes(job.id, user.id),
    ]);
    if (isMongoConfigured()) {
      try {
        const mongo = await getMongoDb();
        const docs = await mongo
          .collection("job_access_requests")
          .find({ jobId: job.id, candidateId: user.id })
          .toArray();
        askedNeeds = docs
          .filter((doc) => isActiveRequest(String(doc["need"]), String(doc["createdAt"] ?? "")))
          .map((doc) => String(doc["need"]) as AccessFeature);
      } catch {
        askedNeeds = [];
      }
    } else {
      await ensurePassportTables();
      const db = await getDatabase();
      try {
        const rows = db
          .prepare(
            "SELECT need, created_at FROM job_access_requests WHERE job_id = ? AND candidate_id = ?",
          )
          .all(job.id, user.id) as { need: string; created_at: string }[];
        askedNeeds = rows
          .filter((row) => isActiveRequest(row.need, row.created_at))
          .map((row) => row.need as AccessFeature);
      } catch {
        askedNeeds = [];
      }
    }
  }

  const pendingQuestions = await countUnansweredNeeds(job.id, answerByNeed, staleDays);

  return {
    ok: true,
    jobId: job.id,
    answers,
    askedNeeds,
    canReview,
    myVotes,
    pendingQuestions,
    confirmations: confirmation.count,
    ...(confirmation.last ? { lastConfirmation: confirmation.last } : {}),
    ...(audit ? { audit } : {}),
  };
}

async function countUnansweredNeeds(
  jobId: string,
  answerByNeed: Map<AccessFeature, AccessAnswer>,
  staleDays: number,
): Promise<number> {
  const isPending = (need: string, createdAt: string) => {
    const ans = answerByNeed.get(need as AccessFeature);
    if (!ans) return true;
    const freshness = getAnswerFreshness(ans.answeredAt, new Date(), staleDays);
    return Boolean(freshness?.isStale && createdAt > ans.answeredAt);
  };
  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      const docs = await mongo
        .collection("job_access_requests")
        .find({ jobId })
        .project({ need: 1, createdAt: 1 })
        .toArray();
      const pending = new Set<string>();
      for (const doc of docs) {
        const need = String(doc["need"] ?? "");
        if (need && isPending(need, String(doc["createdAt"] ?? ""))) pending.add(need);
      }
      return pending.size;
    } catch {
      // fall through
    }
  }
  await ensurePassportTables();
  const db = await getDatabase();
  try {
    const rows = db
      .prepare("SELECT need, created_at FROM job_access_requests WHERE job_id = ?")
      .all(jobId) as { need: string; created_at: string }[];
    const pending = new Set<string>();
    for (const row of rows) {
      if (isPending(row.need, row.created_at)) pending.add(row.need);
    }
    return pending.size;
  } catch {
    return 0;
  }
}

// ---------------------------------------------------------------------------
// Employer view: score, fixes, questions inbox, unmentioned requests
// ---------------------------------------------------------------------------

export async function getEmployerAccessInsightsHandler(
  explicitToken?: string,
): Promise<EmployerAccessInsights | { ok: false; error: string }> {
  const user = await getSessionUser(explicitToken);
  if (!user) return { ok: false, error: "Please sign in." };
  if (user.role !== "employer" && !user.isAdmin) {
    return { ok: false, error: "Only employer accounts have accessibility insights." };
  }

  const records = await loadEmployerRecords(user.id);
  const ids = records.map((job) => job.id);
  const jobById = new Map(records.map((job) => [job.id, job]));

  const answers = await readAnswersForJobs(ids);
  const requests = await readRequestsForJobs(ids);
  const unmentionedRequests = await countScreenedOut(records);
  const companies = Array.from(new Set(records.map((job) => job.company)));
  const confirmations = await countConfirmations(companies);

  const answeredByJob = new Map<string, AccessFeature[]>();
  for (const answer of answers) {
    const list = answeredByJob.get(answer.jobId) ?? [];
    list.push(answer.key);
    answeredByJob.set(answer.jobId, list);
  }

  const accessJobs: EmployerAccessJob[] = records.map((job) => ({
    id: job.id,
    title: job.title,
    status: job.status,
    access: job.access,
    answeredNeeds: answeredByJob.get(job.id) ?? [],
  }));

  const staleDays = getConfiguredStaleDays();
  const answerByKey = new Map(answers.map((answer) => [`${answer.jobId}:${answer.key}`, answer]));
  const unanswered = requests.filter((request) => {
    const existing = answerByKey.get(`${request.jobId}:${request.need}`);
    if (!existing) return true;
    const freshness = getAnswerFreshness(existing.answeredAt, new Date(), staleDays);
    return Boolean(freshness?.isStale && request.createdAt > existing.answeredAt);
  });
  const grouped = new Map<string, AccessQuestion>();
  for (const request of unanswered) {
    const key = `${request.jobId}:${request.need}`;
    const job = jobById.get(request.jobId);
    const isRecheck = answerByKey.has(key);
    const current = grouped.get(key);
    if (current) {
      current.candidateCount += 1;
      if (request.createdAt > current.lastAskedAt) current.lastAskedAt = request.createdAt;
    } else {
      grouped.set(key, {
        jobId: request.jobId,
        jobTitle: job?.title ?? "Job",
        company: job?.company ?? "",
        need: request.need,
        label: ACCESS_FEATURES[request.need],
        candidateCount: 1,
        lastAskedAt: request.createdAt,
        ...(isRecheck ? { recheck: true } : {}),
      });
    }
  }

  const score = employerAccessScore({
    jobs: accessJobs,
    pendingQuestions: unanswered.length,
    unmentionedRequests,
    confirmations,
  });

  return {
    ok: true,
    score,
    questions: Array.from(grouped.values()).sort((a, b) =>
      b.lastAskedAt.localeCompare(a.lastAskedAt),
    ),
    answered: answers.map((answer) => {
      const freshness = getAnswerFreshness(answer.answeredAt, new Date(), staleDays);
      return {
        ...answer,
        jobId: answer.jobId,
        jobTitle: jobById.get(answer.jobId)?.title ?? "Job",
        ...(freshness ? { needsRecheck: freshness.isStale, ageLabel: freshness.ageLabel } : {}),
      };
    }),
    jobs: records.map((job) => ({
      id: job.id,
      title: job.title,
      status: job.status,
      applicationUrl: job.applicationUrl,
    })),
  };
}

async function loadEmployerRecords(employerId: string): Promise<JobRecord[]> {
  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      const docs = await mongo
        .collection("employer_jobs")
        .find({ employerId })
        .sort({ updatedAt: -1 })
        .toArray();
      return docs.map((doc) => ({
        id: String(doc["id"]),
        employerId: String(doc["employerId"] ?? employerId),
        title: String(doc["title"] ?? ""),
        company: String(doc["company"] ?? ""),
        status: String(doc["status"] ?? "draft") as JobRecord["status"],
        access: parseFeatures(doc["accessibilityFeatures"]),
        applicationUrl: String(doc["applicationUrl"] ?? ""),
      }));
    } catch {
      // fall through
    }
  }
  await ensurePassportTables();
  const db = await getDatabase();
  const rows = db
    .prepare("SELECT * FROM employer_jobs WHERE employer_id = ? ORDER BY updated_at DESC")
    .all(employerId) as Record<string, unknown>[];
  return rows.map((row) => ({
    id: String(row["id"]),
    employerId: String(row["employer_id"] ?? employerId),
    title: String(row["title"] ?? ""),
    company: String(row["company"] ?? ""),
    status: String(row["status"] ?? "draft") as JobRecord["status"],
    access: parseFeatures(row["accessibility_features"]),
    applicationUrl: String(row["application_url"] ?? ""),
  }));
}

async function readAnswersForJobs(jobIds: string[]): Promise<(AccessAnswer & { jobId: string })[]> {
  if (!jobIds.length) return [];
  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      const docs = await mongo
        .collection("job_access_answers")
        .find({ jobId: { $in: jobIds } })
        .toArray();
      return docs.map((doc) => ({
        jobId: String(doc["jobId"]),
        key: String(doc["need"]) as AccessFeature,
        status: doc["status"] === "not_met" ? "not_met" : "met",
        source: String(doc["source"] ?? ""),
        answeredAt: String(doc["answeredAt"] ?? ""),
      }));
    } catch {
      // fall through
    }
  }
  await ensurePassportTables();
  const db = await getDatabase();
  const placeholders = jobIds.map(() => "?").join(", ");
  try {
    const rows = db
      .prepare(`SELECT * FROM job_access_answers WHERE job_id IN (${placeholders})`)
      .all(...jobIds) as Record<string, unknown>[];
    return rows.map((row) => ({
      jobId: String(row["job_id"]),
      key: String(row["need"]) as AccessFeature,
      status: row["status"] === "not_met" ? "not_met" : "met",
      source: String(row["source"] ?? ""),
      answeredAt: String(row["answered_at"] ?? ""),
    }));
  } catch {
    return [];
  }
}

async function readRequestsForJobs(
  jobIds: string[],
): Promise<{ jobId: string; need: AccessFeature; createdAt: string }[]> {
  if (!jobIds.length) return [];
  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      const docs = await mongo
        .collection("job_access_requests")
        .find({ jobId: { $in: jobIds } })
        .toArray();
      return docs.map((doc) => ({
        jobId: String(doc["jobId"]),
        need: String(doc["need"]) as AccessFeature,
        createdAt: String(doc["createdAt"] ?? ""),
      }));
    } catch {
      // fall through
    }
  }
  await ensurePassportTables();
  const db = await getDatabase();
  const placeholders = jobIds.map(() => "?").join(", ");
  try {
    const rows = db
      .prepare(`SELECT * FROM job_access_requests WHERE job_id IN (${placeholders})`)
      .all(...jobIds) as Record<string, unknown>[];
    return rows.map((row) => ({
      jobId: String(row["job_id"]),
      need: String(row["need"]) as AccessFeature,
      createdAt: String(row["created_at"] ?? ""),
    }));
  } catch {
    return [];
  }
}

/** Applications where a shared accommodation request is not covered by the job. */
async function countScreenedOut(records: JobRecord[]): Promise<number> {
  if (!records.length) return 0;
  const byId = new Map(records.map((job) => [job.id, job]));
  const needsFor = (accommodations: string[]) => normalisePrefs(accommodations);

  const apps: { jobId: string; accommodations: string[] }[] = [];
  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      const docs = await mongo
        .collection("job_applications")
        .find({ jobId: { $in: records.map((job) => job.id) } })
        .toArray();
      for (const doc of docs) {
        if (!doc["shareAccommodations"]) continue;
        apps.push({
          jobId: String(doc["jobId"]),
          accommodations: Array.isArray(doc["accommodations"])
            ? (doc["accommodations"] as string[])
            : [],
        });
      }
    } catch {
      // fall through
    }
  } else {
    await ensurePassportTables();
    const db = await getDatabase();
    const placeholders = records.map(() => "?").join(", ");
    try {
      const rows = db
        .prepare(
          `SELECT job_id, accommodations FROM job_applications
           WHERE job_id IN (${placeholders}) AND share_accommodations = 1`,
        )
        .all(...records.map((job) => job.id)) as { job_id: string; accommodations: string }[];
      for (const row of rows) {
        const parsed = safeJson(row.accommodations);
        apps.push({
          jobId: row.job_id,
          accommodations: Array.isArray(parsed) ? (parsed as string[]) : [],
        });
      }
    } catch {
      // no applications table yet
    }
  }

  const screened = new Set<string>();
  for (const app of apps) {
    const job = byId.get(app.jobId);
    if (!job) continue;
    const needs = needsFor(app.accommodations);
    const uncovered = needs.filter((need) => !job.access.includes(need));
    if (uncovered.length) screened.add(`${app.jobId}:${app.accommodations.join("|")}`);
  }
  return screened.size;
}

async function countConfirmations(companies: string[]): Promise<number> {
  if (!companies.length) return 0;
  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      const docs = await mongo
        .collection("accessibility_feedback")
        .find({ company: { $in: companies } })
        .project({ ratings: 1 })
        .toArray();
      return docs.filter((doc) => isPositiveFeedbackRatings(doc["ratings"])).length;
    } catch {
      // fall through
    }
  }
  await ensurePassportTables();
  const db = await getDatabase();
  const placeholders = companies.map(() => "?").join(", ");
  try {
    const rows = db
      .prepare(`SELECT ratings FROM accessibility_feedback WHERE company IN (${placeholders})`)
      .all(...companies) as { ratings: string }[];
    return rows.filter((row) => isPositiveFeedbackRatings(row.ratings)).length;
  } catch {
    return 0;
  }
}

// ---------------------------------------------------------------------------
// Automated application-page scan
// ---------------------------------------------------------------------------

export type ScanFinding = {
  id: string;
  title: string;
  detail: string;
  severity: "critical" | "major" | "minor";
};

export type ScanResult = {
  ok: true;
  url: string;
  checkedAt: string;
  findings: ScanFinding[];
  critical: number;
  /** True when the page needed a sign-in, JavaScript or was too large to judge. */
  incomplete: boolean;
  /** Plain-language reason the checks were or were not complete. */
  note: string;
};

const SCAN_MAX_BYTES = 512 * 1024;
const SCAN_MAX_REDIRECTS = 3;
const SCAN_TIMEOUT_MS = 8_000;

function isPrivateIpv4(host: string): boolean {
  if (/^\d+$/.test(host)) return true;
  if (/^0\./.test(host)) return true;
  if (/^127\./.test(host)) return true;
  if (/^10\./.test(host)) return true;
  if (/^192\.168\./.test(host)) return true;
  if (/^169\.254\./.test(host)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(host)) return true;
  if (/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(host)) return true;
  return false;
}

function isPrivateIpv6(host: string): boolean {
  // Strip zone ID if present (e.g. fe80::1%eth0)
  const clean = host.split("%")[0]!.toLowerCase();
  if (
    clean === "::" ||
    clean === "::1" ||
    clean === "0:0:0:0:0:0:0:1" ||
    clean === "0:0:0:0:0:0:0:0"
  ) {
    return true;
  }
  // IPv4-mapped IPv6 dotted form: ::ffff:127.0.0.1
  const mappedDotted = clean.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mappedDotted?.[1]) return isPrivateIpv4(mappedDotted[1]);
  // IPv4-mapped IPv6 hex form: ::ffff:7f00:1
  const mappedHex = clean.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (mappedHex?.[1] && mappedHex?.[2]) {
    const hi = parseInt(mappedHex[1], 16);
    const lo = parseInt(mappedHex[2], 16);
    const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
    return isPrivateIpv4(ipv4);
  }
  // Unique local IPv6 (fc00::/7 -> fc.. or fd..)
  if (/^f[cd][0-9a-f]{2}:/.test(clean) || /^f[cd][0-9a-f]{0,2}:/.test(clean)) return true;
  // Link-local IPv6 (fe80::/10 -> fe80..febf)
  if (/^fe[89ab][0-9a-f]:/.test(clean)) return true;
  // Multicast (ff00::/8)
  if (/^ff[0-9a-f]{2}:/.test(clean)) return true;
  return false;
}

export function privateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal" ||
    host === ""
  ) {
    return true;
  }
  if (host.includes(":")) return isPrivateIpv6(host);
  return isPrivateIpv4(host);
}

async function resolvesToPrivateIp(hostname: string): Promise<boolean> {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (privateHost(host)) return true;
  const net = await import("node:net");
  if (net.isIP(host)) return privateHost(host);
  try {
    const dns = await import("node:dns/promises");
    const records = await dns.lookup(host, { all: true });
    if (!records.length) return true;
    return records.some((r) => privateHost(r.address));
  } catch {
    return true;
  }
}

export function validateScanUrl(raw: string): { url: URL } | { error: string } {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { error: "Enter a full address, starting with https://" };
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return { error: "Only http and https application pages can be scanned." };
  }
  if (url.port && url.port !== "80" && url.port !== "443") {
    return { error: "Only standard web ports can be scanned." };
  }
  if (url.username || url.password) {
    return { error: "Links with embedded credentials cannot be scanned." };
  }
  if (privateHost(url.hostname)) {
    return { error: "Private and local addresses cannot be scanned." };
  }
  return { url };
}

type FetchOutcome =
  | { html: string; url: string; truncated: boolean }
  | { signIn: true; url: string }
  | { error: string };

/**
 * Fetch one public HTML page with a hard byte cap, a per-hop timeout and
 * manually validated redirects. Every redirect target is re-checked against
 * the same private-address rules, so a public URL cannot bounce the server to
 * localhost, a private network or a cloud metadata endpoint.
 */
async function safeFetchHtml(start: string): Promise<FetchOutcome> {
  let current: URL;
  const first = validateScanUrl(start);
  if ("error" in first) return { error: first.error };
  current = first.url;

  for (let hop = 0; hop <= SCAN_MAX_REDIRECTS; hop += 1) {
    if (await resolvesToPrivateIp(current.hostname)) {
      return {
        error:
          hop === 0
            ? "Private and local addresses cannot be scanned."
            : "The page redirected to an address that is not allowed.",
      };
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), SCAN_TIMEOUT_MS);
    try {
      const response = await fetch(current.toString(), {
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "user-agent": "Nirbandha basic accessibility checks (+https://nirbandha.example)",
          accept: "text/html,application/xhtml+xml",
        },
      });

      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get("location");
        if (!location) return { error: "The page redirected without a destination." };
        const next = validateScanUrl(new URL(location, current).toString());
        if ("error" in next)
          return { error: "The page redirected to an address that is not allowed." };
        current = next.url;
        continue;
      }
      if (response.status === 401 || response.status === 403) {
        return { signIn: true, url: current.toString() };
      }
      if (!response.ok) return { error: `The page returned HTTP ${response.status}.` };

      const contentType = response.headers.get("content-type") ?? "";
      if (!contentType.includes("html")) {
        return { error: "That address did not return an HTML page." };
      }
      const reader = response.body?.getReader();
      if (!reader) return { error: "The page body could not be read." };

      const decoder = new TextDecoder();
      const chunks: string[] = [];
      let received = 0;
      let truncated = false;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;
        const remaining = SCAN_MAX_BYTES - received;
        if (value.length > remaining) {
          chunks.push(decoder.decode(value.subarray(0, remaining), { stream: true }));
          truncated = true;
          await reader.cancel();
          break;
        }
        received += value.length;
        chunks.push(decoder.decode(value, { stream: true }));
      }
      chunks.push(decoder.decode());
      return { html: chunks.join(""), url: current.toString(), truncated };
    } catch {
      return {
        error:
          "The page could not be fetched. It may block automated requests; the checks never guess results.",
      };
    } finally {
      clearTimeout(timeout);
    }
  }
  return { error: "The page redirected too many times." };
}

/** Pages whose content is drawn by client-side JavaScript cannot be judged. */
function looksJavaScriptDependent(html: string): boolean {
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  const appShell =
    /<div[^>]+id=["'](root|app|__next|__nuxt)["']/i.test(html) ||
    /__NEXT_DATA__|window\.__NUXT__|data-reactroot/i.test(html);
  return (appShell && text.length < 400) || (text.length < 120 && /<script/i.test(html));
}

export function scanHtml(html: string): ScanFinding[] {
  const findings: ScanFinding[] = [];

  if (!/<html[^>]*\slang\s*=/i.test(html)) {
    findings.push({
      id: "lang",
      title: "Page language is not declared",
      detail: "The <html> element has no lang attribute, so screen readers cannot choose a voice.",
      severity: "critical",
    });
  }
  if (!/<title[^>]*>\s*[^<\s]/i.test(html)) {
    findings.push({
      id: "title",
      title: "Page has no descriptive title",
      detail: "A missing <title> means the browser tab and screen reader announce nothing useful.",
      severity: "critical",
    });
  }
  if (!/<meta[^>]+name=["']viewport["']/i.test(html)) {
    findings.push({
      id: "viewport",
      title: "No viewport meta tag",
      detail:
        "Pages without a viewport tag do not scale on mobile, which blocks zoom on small screens.",
      severity: "major",
    });
  }

  const h1s = html.match(/<h1\b/gi) ?? [];
  if (h1s.length === 0) {
    findings.push({
      id: "h1",
      title: "No first-level heading",
      detail: "Screen reader users navigate by headings; this page has no <h1>.",
      severity: "major",
    });
  } else if (h1s.length > 1) {
    findings.push({
      id: "h1-multiple",
      title: `${h1s.length} first-level headings`,
      detail: "More than one <h1> makes the page outline ambiguous.",
      severity: "minor",
    });
  }

  const images = html.match(/<img\b[^>]*>/gi) ?? [];
  const withoutAlt = images.filter((tag) => !/\balt\s*=/i.test(tag));
  if (withoutAlt.length) {
    findings.push({
      id: "img-alt",
      title: `${withoutAlt.length} image${withoutAlt.length === 1 ? "" : "s"} without alt text`,
      detail:
        "Images without an alt attribute are announced as their file name or skipped entirely.",
      severity: "major",
    });
  }

  const inputs = html.match(/<input\b[^>]*>/gi) ?? [];
  const visibleInputs = inputs.filter(
    (tag) => !/type\s*=\s*["']?(hidden|submit|button|reset|image)/i.test(tag),
  );
  const unlabelled = visibleInputs.filter((tag) => {
    if (/\baria-label(ledby)?\s*=/i.test(tag)) return false;
    const id = /\bid\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
    if (!id) return true;
    const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return !new RegExp(`<label[^>]*\\bfor\\s*=\\s*["']${escaped}["']`, "i").test(html);
  });
  if (unlabelled.length) {
    findings.push({
      id: "input-label",
      title: `${unlabelled.length} form field${unlabelled.length === 1 ? "" : "s"} without a label`,
      detail:
        "Fields need a <label for>, aria-label or aria-labelledby so candidates know what to enter.",
      severity: "critical",
    });
  }

  const anchors = html.match(/<a\b[^>]*>[\s\S]*?<\/a>/gi) ?? [];
  const emptyLinks = anchors.filter((anchor) => {
    if (/\baria-label(ledby)?\s*=/i.test(anchor)) return false;
    const body = anchor
      .replace(/<[^>]+>/g, "")
      .replace(/&nbsp;/gi, " ")
      .trim();
    return body.length === 0 && !/<img[^>]+alt\s*=\s*["'][^"']+["']/i.test(anchor);
  });
  if (emptyLinks.length) {
    findings.push({
      id: "link-name",
      title: `${emptyLinks.length} link${emptyLinks.length === 1 ? "" : "s"} with no accessible name`,
      detail: "Links built only from icons are announced as “link” and cannot be understood.",
      severity: "major",
    });
  }

  const buttons = html.match(/<button\b[^>]*>[\s\S]*?<\/button>/gi) ?? [];
  const emptyButtons = buttons.filter((button) => {
    if (/\baria-label(ledby)?\s*=/i.test(button)) return false;
    return (
      button
        .replace(/<[^>]+>/g, "")
        .replace(/&nbsp;/gi, " ")
        .trim().length === 0
    );
  });
  if (emptyButtons.length) {
    findings.push({
      id: "button-name",
      title: `${emptyButtons.length} button${emptyButtons.length === 1 ? "" : "s"} with no accessible name`,
      detail: "Icon-only buttons need an aria-label so they can be operated with a screen reader.",
      severity: "major",
    });
  }

  return findings;
}

export async function scanApplicationPageHandler(
  data: { jobId: string; url?: string | undefined },
  explicitToken?: string,
): Promise<ScanResult | { ok: false; error: string }> {
  const user = await getSessionUser(explicitToken);
  if (!user) return { ok: false, error: "Please sign in." };
  if (user.role !== "employer" && !user.isAdmin) {
    return { ok: false, error: "Only employer accounts can scan an application page." };
  }

  const job = await loadJobRecord(data.jobId);
  if (!job) return { ok: false, error: "Job not found." };
  if (job.employerId !== user.id && !user.isAdmin) {
    return { ok: false, error: "You can only scan pages linked from your own jobs." };
  }
  const url = (data.url || job.applicationUrl || "").trim();
  if (!url) return { ok: false, error: "Add the application page URL to this job first." };

  const target = validateScanUrl(url);
  if ("error" in target) return { ok: false, error: target.error };

  const fetched = await safeFetchHtml(target.url.toString());
  if ("error" in fetched) return { ok: false, error: fetched.error };

  const checkedAt = new Date().toISOString();

  // A sign-in wall means the actual application form was never seen. Report
  // that plainly instead of pretending a page with no findings passed.
  if ("signIn" in fetched) {
    return {
      ok: true,
      url: fetched.url,
      checkedAt,
      findings: [],
      critical: 0,
      incomplete: true,
      note: "This link needs a sign-in, so the application form itself could not be checked. Ask the employer for a public page or a copy of the form.",
    };
  }

  const findings = scanHtml(fetched.html);
  const critical = findings.filter((finding) => finding.severity === "critical").length;
  const jsDependent = looksJavaScriptDependent(fetched.html);
  const incomplete = jsDependent || fetched.truncated;
  const notes: string[] = [];
  if (jsDependent) {
    notes.push(
      "The page draws most of its content with JavaScript, so these basic checks only saw the initial HTML.",
    );
  }
  if (fetched.truncated) {
    notes.push("The page was larger than 512 KB; only the first part was checked.");
  }
  if (findings.length === 0 && !incomplete) {
    notes.push(
      "No failures in these basic automated checks. This is not an accessibility audit and does not mean the page is accessible.",
    );
  }
  const note = notes.join(" ") || "Basic automated checks of the first HTML response only.";

  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      await mongo.collection("job_access_audits").updateOne(
        { jobId: job.id },
        {
          $set: {
            jobId: job.id,
            url: fetched.url,
            checkedAt,
            failures: findings.length,
            critical,
            incomplete,
          },
        },
        { upsert: true },
      );
    } catch {
      // The result is still returned to the employer.
    }
  }
  await ensurePassportTables();
  const db = await getDatabase();
  db.prepare(
    `INSERT INTO job_access_audits (job_id, url, checked_at, failures, critical, incomplete)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(job_id) DO UPDATE SET
       url = excluded.url,
       checked_at = excluded.checked_at,
       failures = excluded.failures,
       critical = excluded.critical,
       incomplete = excluded.incomplete`,
  ).run(job.id, fetched.url, checkedAt, findings.length, critical, incomplete ? 1 : 0);

  return { ok: true, url: fetched.url, checkedAt, findings, critical, incomplete, note };
}

// ---------------------------------------------------------------------------
// Server function validators live here so the route tree stays declarative.
// ---------------------------------------------------------------------------

export const requestNeedSchema = z.object({
  jobId: z.string().min(1).max(200),
  need: z.string().min(1).max(60),
});

export const answerNeedSchema = z.object({
  jobId: z.string().min(1).max(200),
  need: z.string().min(1).max(60),
  status: z.enum(["met", "not_met"]),
  source: z.string().max(500).optional(),
});

export const scanSchema = z.object({
  jobId: z.string().min(1).max(200),
  url: z.string().max(500).optional(),
});

export const voteSchema = z.object({
  jobId: z.string().min(1).max(200),
  need: z.string().min(1).max(60),
  vote: z.enum(["confirm", "dispute"]),
  note: z.string().max(500).optional(),
});
