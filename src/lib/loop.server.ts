import { getDatabase } from "./auth.server";
import { isMongoConfigured, getMongoDb } from "./mongodb.server";
import {
  ACCESS_FEATURES,
  type AccessFeature,
  type AccessStatement,
  type StatementOrigin,
  type StatementState,
} from "./jobs-data";
import { canonicalNeed } from "./prefs";
import {
  QUESTION_RATE_LIMITS,
  outcomeLabel,
  outcomeToStatement,
  type AnswerOutcome,
  type EmployerQuestion,
  type PublicAnswer,
  type PublicQuestion,
  validateAnswerText,
  validateQuestionText,
  validateStatementNote,
} from "./loop";
import type { AccountRole } from "./auth.functions";

/**
 * Storage and server handlers for the employer-to-candidate loop:
 * AccessStatement, Question and Answer, in both SQLite and MongoDB Atlas.
 *
 * Privacy rule: no employer or public response in this module returns askerId,
 * an asker's name, account, profile or access needs.
 */

export class LoopError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

type SqliteDatabase = import("better-sqlite3").Database;

let tablesReady = false;

export async function ensureLoopTables(): Promise<void> {
  if (tablesReady) return;
  const db = await getDatabase();
  db.exec(`
    CREATE TABLE IF NOT EXISTS job_access_statements (
      job_id TEXT NOT NULL,
      need_key TEXT NOT NULL,
      state TEXT NOT NULL CHECK (state IN ('yes', 'no', 'not_sure')),
      note TEXT NOT NULL DEFAULT '',
      stated_by TEXT NOT NULL DEFAULT '',
      stated_at TEXT NOT NULL,
      origin TEXT NOT NULL CHECK (origin IN ('employer_form', 'employer_answer')),
      question_id TEXT,
      PRIMARY KEY (job_id, need_key)
    );

    CREATE TABLE IF NOT EXISTS job_questions (
      id TEXT PRIMARY KEY,
      job_id TEXT NOT NULL,
      need_key TEXT,
      text TEXT NOT NULL,
      asker_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'answered')),
      moderation TEXT NOT NULL DEFAULT 'ok' CHECK (moderation IN ('ok', 'hidden')),
      report_count INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS job_answers (
      id TEXT PRIMARY KEY,
      question_id TEXT NOT NULL,
      job_id TEXT NOT NULL,
      employer_id TEXT NOT NULL,
      text TEXT NOT NULL,
      outcome TEXT NOT NULL CHECK (outcome IN ('met', 'not_met', 'no_change')),
      status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
  db.exec("CREATE INDEX IF NOT EXISTS idx_job_questions_job ON job_questions(job_id)");
  db.exec(
    "CREATE INDEX IF NOT EXISTS idx_job_questions_asker ON job_questions(asker_id, created_at)",
  );
  db.exec("CREATE INDEX IF NOT EXISTS idx_job_answers_question ON job_answers(question_id)");
  tablesReady = true;
}

function parseNote(value: unknown): string | undefined {
  return value ? String(value) : undefined;
}

function docToStatement(doc: Record<string, unknown>): AccessStatement {
  const questionId = doc["questionId"] ?? doc["question_id"];
  return {
    jobId: String(doc["jobId"] ?? doc["job_id"] ?? ""),
    needKey: String(doc["needKey"] ?? doc["need_key"]) as AccessFeature,
    state: String(doc["state"]) as StatementState,
    ...(parseNote(doc["note"]) ? { note: parseNote(doc["note"]) } : {}),
    statedBy: String(doc["statedBy"] ?? doc["stated_by"] ?? ""),
    statedAt: String(doc["statedAt"] ?? doc["stated_at"] ?? ""),
    origin: String(doc["origin"] ?? "employer_form") as StatementOrigin,
    ...(questionId ? { questionId: String(questionId) } : {}),
  };
}

/** Read statements for one or more jobs from whichever adapter is active. */
export async function readStatementsForJobs(jobIds: string[]): Promise<AccessStatement[]> {
  if (!jobIds.length) return [];
  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      const docs = await mongo
        .collection("job_access_statements")
        .find({ jobId: { $in: jobIds } })
        .toArray();
      return docs.map((doc) => docToStatement(doc as Record<string, unknown>));
    } catch {
      // fall through to SQLite
    }
  }
  await ensureLoopTables();
  const db = await getDatabase();
  const placeholders = jobIds.map(() => "?").join(", ");
  const rows = db
    .prepare(`SELECT * FROM job_access_statements WHERE job_id IN (${placeholders})`)
    .all(...jobIds) as Record<string, unknown>[];
  return rows.map(docToStatement);
}

/**
 * Save the statements from the employer form. Unchanged statements keep their
 * statedAt; new or changed statements get statedAt = now and origin employer_form.
 */
export async function saveEmployerFormStatements(
  jobId: string,
  employerId: string,
  statements: { needKey: AccessFeature; state: StatementState; note?: string }[],
): Promise<void> {
  const now = new Date().toISOString();
  const existing = await readStatementsForJobs([jobId]);
  const existingByNeed = new Map(existing.map((item) => [canonicalNeed(item.needKey), item]));
  const submitted = new Map(
    statements.map((item) => [
      canonicalNeed(item.needKey),
      { ...item, note: validateStatementNote(item.note) },
    ]),
  );

  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      const collection = mongo.collection("job_access_statements");
      for (const [needKey, item] of submitted) {
        const previous = existingByNeed.get(needKey);
        if (
          previous &&
          previous.state === item.state &&
          (previous.note ?? "") === item.note &&
          previous.origin === "employer_form"
        ) {
          continue;
        }
        if (
          previous &&
          previous.state === item.state &&
          (previous.note ?? "") === item.note &&
          previous.origin === "employer_answer"
        ) {
          // The employer re-affirmed an answer in the form: keep its origin and date.
          continue;
        }
        await collection.updateOne(
          { jobId, needKey },
          {
            $set: {
              jobId,
              needKey,
              state: item.state,
              note: item.note,
              statedBy: employerId,
              statedAt: now,
              origin: "employer_form",
              questionId: null,
            },
          },
          { upsert: true },
        );
      }
      // Remove employer-form statements the employer cleared. Answer-derived
      // statements stay until an answer or a new form entry replaces them.
      const stored = await collection.find({ jobId }).toArray();
      for (const row of stored) {
        const key = canonicalNeed(String(row["needKey"]) as AccessFeature);
        if (!submitted.has(key) && row["origin"] === "employer_form") {
          await collection.deleteOne({ jobId, needKey: row["needKey"] });
        }
      }
      return;
    } catch (err) {
      console.warn("MongoDB saveEmployerFormStatements error:", err);
    }
  }

  await ensureLoopTables();
  const db = await getDatabase();
  const tx = db.transaction(() => {
    for (const [needKey, item] of submitted) {
      const previous = existingByNeed.get(needKey);
      if (previous && previous.state === item.state && (previous.note ?? "") === item.note) {
        continue;
      }
      db.prepare(
        `INSERT INTO job_access_statements
         (job_id, need_key, state, note, stated_by, stated_at, origin, question_id)
         VALUES (?, ?, ?, ?, ?, ?, 'employer_form', NULL)
         ON CONFLICT(job_id, need_key) DO UPDATE SET
           state = excluded.state,
           note = excluded.note,
           stated_by = excluded.stated_by,
           stated_at = excluded.stated_at,
           origin = 'employer_form',
           question_id = NULL`,
      ).run(jobId, needKey, item.state, item.note, employerId, now);
    }
    for (const previous of existing) {
      const key = canonicalNeed(previous.needKey);
      if (!submitted.has(key) && previous.origin === "employer_form") {
        db.prepare("DELETE FROM job_access_statements WHERE job_id = ? AND need_key = ?").run(
          jobId,
          previous.needKey,
        );
      }
    }
  });
  tx();
}

// ---------------------------------------------------------------------------
// Session helper (dynamic import avoids a module cycle with jobs.server)
// ---------------------------------------------------------------------------

type SessionUser = {
  id: string;
  email: string;
  fullName: string;
  role: AccountRole;
  isAdmin: boolean;
  companyName: string;
  employerStatus: "pending" | "approved" | "rejected";
};

async function sessionUser(token?: string): Promise<SessionUser | null> {
  const { getSessionUser } = await import("./jobs.server");
  return (await getSessionUser(token)) as SessionUser | null;
}

type JobRecord = {
  id: string;
  employerId: string;
  title: string;
  company: string;
  status: "draft" | "published" | "closed";
  workMode: string;
  access: AccessFeature[];
};

async function loadJob(jobId: string): Promise<JobRecord | null> {
  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      const doc = await mongo.collection("employer_jobs").findOne({ id: jobId });
      if (!doc) return null;
      return jobDocToRecord(doc as Record<string, unknown>);
    } catch {
      // fall through
    }
  }
  await ensureLoopTables();
  const db = await getDatabase();
  const row = db.prepare("SELECT * FROM employer_jobs WHERE id = ?").get(jobId) as
    Record<string, unknown> | undefined;
  if (!row) return null;
  return jobRowToRecord(row);
}

function parseAccess(value: unknown): AccessFeature[] {
  let raw = value;
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw);
    } catch {
      raw = [];
    }
  }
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

function jobDocToRecord(doc: Record<string, unknown>): JobRecord {
  return {
    id: String(doc["id"]),
    employerId: String(doc["employerId"] ?? doc["employer_id"] ?? ""),
    title: String(doc["title"] ?? ""),
    company: String(doc["company"] ?? ""),
    status: (String(doc["status"] ?? "draft") as JobRecord["status"]) ?? "draft",
    workMode: String(doc["workMode"] ?? doc["work_mode"] ?? ""),
    access: parseAccess(doc["accessibilityFeatures"] ?? doc["accessibility_features"]),
  };
}

function jobRowToRecord(row: Record<string, unknown>): JobRecord {
  return {
    id: String(row["id"]),
    employerId: String(row["employer_id"] ?? ""),
    title: String(row["title"] ?? ""),
    company: String(row["company"] ?? ""),
    status: String(row["status"] ?? "draft") as JobRecord["status"],
    workMode: String(row["work_mode"] ?? ""),
    access: parseAccess(row["accessibility_features"]),
  };
}

/** Current Passport state for a need, before any new answer is applied. */
export function currentNeedState(
  job: { workMode: string; access: AccessFeature[] },
  statement: AccessStatement | undefined,
  answerState: "met" | "not_met" | undefined,
  needKey: AccessFeature | null,
): "met" | "not_met" | "unknown" | null {
  if (!needKey) return null;
  if (statement) {
    if (statement.state === "yes") return "met";
    if (statement.state === "no") return "not_met";
    return "unknown";
  }
  if (answerState) return answerState;
  if (needKey === "remote_work" && (job.workMode === "Hybrid" || job.workMode === "Remote")) {
    return "met";
  }
  if (job.access.includes(needKey)) return "met";
  return "unknown";
}

// ---------------------------------------------------------------------------
// Question / answer reads
// ---------------------------------------------------------------------------

type StoredQuestion = {
  id: string;
  jobId: string;
  needKey: AccessFeature | null;
  text: string;
  askerId: string;
  createdAt: string;
  status: "open" | "answered";
  moderation: "ok" | "hidden";
};

type StoredAnswer = {
  id: string;
  questionId: string;
  jobId: string;
  employerId: string;
  text: string;
  outcome: AnswerOutcome;
  status: "draft" | "published";
  createdAt: string;
  updatedAt: string;
};

function questionFromRow(row: Record<string, unknown>): StoredQuestion {
  return {
    id: String(row["id"]),
    jobId: String(row["job_id"] ?? row["jobId"] ?? ""),
    needKey: (row["need_key"] ?? row["needKey"] ?? null) as AccessFeature | null,
    text: String(row["text"] ?? ""),
    askerId: String(row["asker_id"] ?? row["askerId"] ?? ""),
    createdAt: String(row["created_at"] ?? row["createdAt"] ?? ""),
    status: String(row["status"] ?? "open") as StoredQuestion["status"],
    moderation: String(row["moderation"] ?? "ok") as StoredQuestion["moderation"],
  };
}

function answerFromRow(row: Record<string, unknown>): StoredAnswer {
  return {
    id: String(row["id"]),
    questionId: String(row["question_id"] ?? row["questionId"] ?? ""),
    jobId: String(row["job_id"] ?? row["jobId"] ?? ""),
    employerId: String(row["employer_id"] ?? row["employerId"] ?? ""),
    text: String(row["text"] ?? ""),
    outcome: String(row["outcome"] ?? "no_change") as AnswerOutcome,
    status: String(row["status"] ?? "published") as StoredAnswer["status"],
    createdAt: String(row["created_at"] ?? row["createdAt"] ?? ""),
    updatedAt: String(row["updated_at"] ?? row["updatedAt"] ?? ""),
  };
}

async function readQuestionsForJobs(jobIds: string[]): Promise<StoredQuestion[]> {
  if (!jobIds.length) return [];
  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      const docs = await mongo
        .collection("job_questions")
        .find({ jobId: { $in: jobIds } })
        .sort({ createdAt: -1 })
        .toArray();
      return docs.map((doc) => questionFromRow(doc as Record<string, unknown>));
    } catch {
      // fall through
    }
  }
  await ensureLoopTables();
  const db = await getDatabase();
  const placeholders = jobIds.map(() => "?").join(", ");
  const rows = db
    .prepare(
      `SELECT * FROM job_questions WHERE job_id IN (${placeholders}) ORDER BY created_at DESC`,
    )
    .all(...jobIds) as Record<string, unknown>[];
  return rows.map(questionFromRow);
}

async function readAnswersForQuestions(questionIds: string[]): Promise<StoredAnswer[]> {
  if (!questionIds.length) return [];
  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      const docs = await mongo
        .collection("job_answers")
        .find({ questionId: { $in: questionIds } })
        .sort({ createdAt: -1 })
        .toArray();
      return docs.map((doc) => answerFromRow(doc as Record<string, unknown>));
    } catch {
      // fall through
    }
  }
  await ensureLoopTables();
  const db = await getDatabase();
  const placeholders = questionIds.map(() => "?").join(", ");
  const rows = db
    .prepare(
      `SELECT * FROM job_answers WHERE question_id IN (${placeholders}) ORDER BY created_at DESC`,
    )
    .all(...questionIds) as Record<string, unknown>[];
  return rows.map(answerFromRow);
}

function buildPublicQuestions(
  questions: StoredQuestion[],
  answers: StoredAnswer[],
  jobsById: Map<string, JobRecord>,
): PublicQuestion[] {
  const byQuestion = new Map<string, StoredAnswer[]>();
  for (const answer of answers) {
    if (answer.status !== "published") continue;
    const list = byQuestion.get(answer.questionId) ?? [];
    list.push(answer);
    byQuestion.set(answer.questionId, list);
  }
  return questions
    .filter((question) => question.moderation === "ok")
    .map((question) => {
      const job = jobsById.get(question.jobId);
      const company = job?.company ?? "";
      const latest = (byQuestion.get(question.id) ?? [])[0];
      let answer: PublicAnswer | null = null;
      if (latest) {
        const changed = outcomeToStatement(latest.outcome);
        const needKey = question.needKey;
        answer = {
          id: latest.id,
          questionId: latest.questionId,
          text: latest.text,
          outcome: latest.outcome,
          createdAt: latest.createdAt,
          company,
          changedNeed: changed ? needKey : null,
          changedNeedLabel: changed && needKey ? (ACCESS_FEATURES[needKey] ?? null) : null,
          changedTo: changed ? (latest.outcome === "met" ? "Met" : "Not met") : null,
        };
      }
      return {
        id: question.id,
        jobId: question.jobId,
        jobTitle: job?.title ?? "Job",
        company,
        needKey: question.needKey,
        needLabel: question.needKey ? (ACCESS_FEATURES[question.needKey] ?? null) : null,
        text: question.text,
        createdAt: question.createdAt,
        status: question.status,
        answer,
      };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

async function jobsByIds(jobIds: string[]): Promise<Map<string, JobRecord>> {
  const map = new Map<string, JobRecord>();
  if (!jobIds.length) return map;
  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      const docs = await mongo
        .collection("employer_jobs")
        .find({ id: { $in: jobIds } })
        .toArray();
      for (const doc of docs) {
        const record = jobDocToRecord(doc as Record<string, unknown>);
        map.set(record.id, record);
      }
      return map;
    } catch {
      // fall through
    }
  }
  await ensureLoopTables();
  const db = await getDatabase();
  const placeholders = jobIds.map(() => "?").join(", ");
  const rows = db
    .prepare(`SELECT * FROM employer_jobs WHERE id IN (${placeholders})`)
    .all(...jobIds) as Record<string, unknown>[];
  for (const row of rows) {
    const record = jobRowToRecord(row);
    map.set(record.id, record);
  }
  return map;
}

// ---------------------------------------------------------------------------
// Candidate: ask, read public thread, report
// ---------------------------------------------------------------------------

export async function askQuestionHandler(
  data: { jobId: string; needKey?: AccessFeature | null | undefined; text: string },
  explicitToken?: string,
): Promise<{ ok: true; question: PublicQuestion } | { ok: false; error: string; status?: number }> {
  const user = await sessionUser(explicitToken);
  if (!user) {
    return { ok: false, error: "Sign in as a candidate to ask this employer.", status: 401 };
  }
  if (user.role !== "candidate" && !user.isAdmin) {
    return { ok: false, error: "Sign in with a candidate account to ask a question.", status: 403 };
  }
  const job = await loadJob(data.jobId);
  if (!job || job.status !== "published") {
    return { ok: false, error: "This job is not open for questions.", status: 404 };
  }
  const check = validateQuestionText(data.text);
  if (!check.ok) return { ok: false, error: check.error, status: 400 };
  const needKey = data.needKey ?? null;
  if (needKey && !(needKey in ACCESS_FEATURES)) {
    return { ok: false, error: "Unknown accessibility need.", status: 400 };
  }

  // Rate limit: 5 per candidate per job per day, 20 per day in total.
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  let jobToday = 0;
  let today = 0;
  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      [jobToday, today] = await Promise.all([
        mongo
          .collection("job_questions")
          .countDocuments({ askerId: user.id, jobId: job.id, createdAt: { $gte: cutoff } }),
        mongo
          .collection("job_questions")
          .countDocuments({ askerId: user.id, createdAt: { $gte: cutoff } }),
      ]);
    } catch {
      // fall through
    }
  } else {
    await ensureLoopTables();
    const db = await getDatabase();
    jobToday = (
      db
        .prepare(
          "SELECT COUNT(*) AS c FROM job_questions WHERE asker_id = ? AND job_id = ? AND created_at >= ?",
        )
        .get(user.id, job.id, cutoff) as { c: number }
    ).c;
    today = (
      db
        .prepare("SELECT COUNT(*) AS c FROM job_questions WHERE asker_id = ? AND created_at >= ?")
        .get(user.id, cutoff) as { c: number }
    ).c;
  }
  if (jobToday >= QUESTION_RATE_LIMITS.perJobPerDay) {
    return {
      ok: false,
      error: `You can ask up to ${QUESTION_RATE_LIMITS.perJobPerDay} questions per job per day. Try again tomorrow.`,
      status: 429,
    };
  }
  if (today >= QUESTION_RATE_LIMITS.perDay) {
    return {
      ok: false,
      error: `You can ask up to ${QUESTION_RATE_LIMITS.perDay} questions per day. Try again tomorrow.`,
      status: 429,
    };
  }

  const id = `q-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const now = new Date().toISOString();
  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      await mongo.collection("job_questions").insertOne({
        id,
        jobId: job.id,
        needKey,
        text: check.value,
        askerId: user.id,
        createdAt: now,
        status: "open",
        moderation: "ok",
        reportCount: 0,
      });
      return {
        ok: true,
        question: {
          id,
          jobId: job.id,
          jobTitle: job.title,
          company: job.company,
          needKey,
          needLabel: needKey ? ACCESS_FEATURES[needKey] : null,
          text: check.value,
          createdAt: now,
          status: "open",
          answer: null,
        },
      };
    } catch (err) {
      console.warn("MongoDB askQuestion error:", err);
    }
  }
  await ensureLoopTables();
  const db = await getDatabase();
  db.prepare(
    `INSERT INTO job_questions (id, job_id, need_key, text, asker_id, created_at, status, moderation, report_count)
     VALUES (?, ?, ?, ?, ?, ?, 'open', 'ok', 0)`,
  ).run(id, job.id, needKey, check.value, user.id, now);
  return {
    ok: true,
    question: {
      id,
      jobId: job.id,
      jobTitle: job.title,
      company: job.company,
      needKey,
      needLabel: needKey ? ACCESS_FEATURES[needKey] : null,
      text: check.value,
      createdAt: now,
      status: "open",
      answer: null,
    },
  };
}

/** Public thread for one job. Safe for signed-out visitors; no asker fields. */
export async function getJobQuestionsHandler(jobId: string): Promise<{
  ok: boolean;
  questions: PublicQuestion[];
  answeredCount: number;
  waitingCount: number;
  error?: string;
}> {
  const job = await loadJob(jobId);
  if (!job)
    return { ok: false, questions: [], answeredCount: 0, waitingCount: 0, error: "Job not found." };
  const questions = await readQuestionsForJobs([jobId]);
  const answers = await readAnswersForQuestions(questions.map((q) => q.id));
  const mapped = buildPublicQuestions(questions, answers, new Map([[job.id, job]]));
  const answeredCount = mapped.filter((q) => q.answer).length;
  const waitingCount = mapped.filter((q) => !q.answer).length;
  return { ok: true, questions: mapped, answeredCount, waitingCount };
}

/** Hides a reported question for review. */
export async function reportQuestionHandler(data: {
  questionId: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      const result = await mongo
        .collection("job_questions")
        .updateOne(
          { id: data.questionId },
          { $set: { moderation: "hidden" }, $inc: { reportCount: 1 } },
        );
      if (result.matchedCount === 0) return { ok: false, error: "Question not found." };
      return { ok: true };
    } catch {
      // fall through
    }
  }
  await ensureLoopTables();
  const db = await getDatabase();
  const result = db
    .prepare(
      "UPDATE job_questions SET moderation = 'hidden', report_count = report_count + 1 WHERE id = ?",
    )
    .run(data.questionId);
  if (result.changes === 0) return { ok: false, error: "Question not found." };
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Employer: inbox, drafts, publish
// ---------------------------------------------------------------------------

async function loadOwnedJobs(employerId: string): Promise<JobRecord[]> {
  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      const docs = await mongo
        .collection("employer_jobs")
        .find({ employerId })
        .sort({ updatedAt: -1 })
        .toArray();
      return docs.map((doc) => jobDocToRecord(doc as Record<string, unknown>));
    } catch {
      // fall through
    }
  }
  await ensureLoopTables();
  const db = await getDatabase();
  const rows = db
    .prepare("SELECT * FROM employer_jobs WHERE employer_id = ? ORDER BY updated_at DESC")
    .all(employerId) as Record<string, unknown>[];
  return rows.map(jobRowToRecord);
}

async function readAnswerStatesForJobs(jobIds: string[]): Promise<Map<string, "met" | "not_met">> {
  const map = new Map<string, "met" | "not_met">();
  if (!jobIds.length) return map;
  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      const docs = await mongo
        .collection("job_access_answers")
        .find({ jobId: { $in: jobIds } })
        .toArray();
      for (const doc of docs) {
        map.set(
          `${String(doc["jobId"])}:${String(doc["need"])}`,
          doc["status"] === "not_met" ? "not_met" : "met",
        );
      }
      return map;
    } catch {
      // fall through
    }
  }
  await ensureLoopTables();
  const db = await getDatabase();
  const placeholders = jobIds.map(() => "?").join(", ");
  try {
    const rows = db
      .prepare(
        `SELECT job_id, need, status FROM job_access_answers WHERE job_id IN (${placeholders})`,
      )
      .all(...jobIds) as { job_id: string; need: string; status: string }[];
    for (const row of rows) {
      map.set(`${row.job_id}:${row.need}`, row.status === "not_met" ? "not_met" : "met");
    }
  } catch {
    // old table may not exist yet
  }
  return map;
}

/** Open question count per job, for My jobs. */
export async function countOpenQuestionsByJob(employerId: string): Promise<Record<string, number>> {
  const jobs = await loadOwnedJobs(employerId);
  if (!jobs.length) return {};
  const questions = await readQuestionsForJobs(jobs.map((job) => job.id));
  const counts: Record<string, number> = {};
  for (const question of questions) {
    if (question.moderation !== "ok" || question.status !== "open") continue;
    counts[question.jobId] = (counts[question.jobId] ?? 0) + 1;
  }
  return counts;
}

export async function getEmployerQuestionsHandler(explicitToken?: string): Promise<
  | {
      ok: true;
      questions: EmployerQuestion[];
      jobs: { id: string; title: string; status: "draft" | "published" | "closed" }[];
      openCount: number;
      answeredCount: number;
    }
  | { ok: false; error: string; status?: number }
> {
  const user = await sessionUser(explicitToken);
  if (!user) return { ok: false, error: "Please sign in.", status: 401 };
  if (user.role !== "employer" && !user.isAdmin) {
    return { ok: false, error: "Only employer accounts have a questions inbox.", status: 403 };
  }
  const jobs = await loadOwnedJobs(user.id);
  const jobIds = jobs.map((job) => job.id);
  const jobMap = new Map(jobs.map((job) => [job.id, job]));
  const questions = (await readQuestionsForJobs(jobIds)).filter((q) => q.moderation === "ok");
  const answers = await readAnswersForQuestions(questions.map((q) => q.id));
  const statements = await readStatementsForJobs(jobIds);
  const answerStates = await readAnswerStatesForJobs(jobIds);

  const statementByKey = new Map(
    statements.map((statement) => [
      `${statement.jobId}:${canonicalNeed(statement.needKey)}`,
      statement,
    ]),
  );
  const draftsByQuestion = new Map<string, StoredAnswer>();
  const publishedByQuestion = new Map<string, StoredAnswer>();
  for (const answer of answers) {
    if (answer.status === "draft") draftsByQuestion.set(answer.questionId, answer);
    else publishedByQuestion.set(answer.questionId, answer);
  }

  const publicList = buildPublicQuestions(questions, answers, jobMap);
  const publicById = new Map(publicList.map((q) => [q.id, q]));

  const mapped: EmployerQuestion[] = [];
  for (const question of questions) {
    const base = publicById.get(question.id);
    if (!base) continue;
    const job = jobMap.get(question.jobId);
    if (!job) continue;
    const statement = question.needKey
      ? statementByKey.get(`${job.id}:${canonicalNeed(question.needKey)}`)
      : undefined;
    const answerState = question.needKey
      ? answerStates.get(`${job.id}:${question.needKey}`)
      : undefined;
    const draft = draftsByQuestion.get(question.id);
    mapped.push({
      ...base,
      jobStatus: job.status,
      currentState: currentNeedState(job, statement, answerState, question.needKey),
      draft: draft
        ? { text: draft.text, outcome: draft.outcome, updatedAt: draft.updatedAt }
        : null,
    });
  }
  // Drafts without a published answer are still open questions.
  const openCount = mapped.filter((q) => q.status === "open").length;
  const answeredCount = mapped.filter((q) => q.status === "answered").length;
  return {
    ok: true,
    questions: mapped.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    jobs: jobs.map((job) => ({ id: job.id, title: job.title, status: job.status })),
    openCount,
    answeredCount,
  };
}

/** Open question count for the employer header badge. */
export async function getOpenQuestionCountHandler(
  explicitToken?: string,
): Promise<{ ok: true; count: number }> {
  const result = await getEmployerQuestionsHandler(explicitToken);
  if (!result.ok) return { ok: true, count: 0 };
  return { ok: true, count: result.openCount };
}

type OwnedQuestion = {
  question: StoredQuestion;
  job: JobRecord;
};

/** Load a question and check that the signed-in employer owns its job. */
async function loadOwnedQuestion(questionId: string, user: SessionUser): Promise<OwnedQuestion> {
  let question: StoredQuestion | null = null;
  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      const doc = await mongo.collection("job_questions").findOne({ id: questionId });
      if (doc) question = questionFromRow(doc as Record<string, unknown>);
    } catch {
      // fall through
    }
  }
  if (!question) {
    await ensureLoopTables();
    const db = await getDatabase();
    const row = db.prepare("SELECT * FROM job_questions WHERE id = ?").get(questionId) as
      Record<string, unknown> | undefined;
    if (row) question = questionFromRow(row);
  }
  if (!question) throw new LoopError("Question not found.", 404);
  const job = await loadJob(question.jobId);
  if (!job) throw new LoopError("Question not found.", 404);
  if (job.employerId !== user.id && !user.isAdmin) {
    throw new LoopError("You can only answer questions about your own jobs.", 403);
  }
  return { question, job };
}

async function saveDraft(
  questionId: string,
  jobId: string,
  employerId: string,
  text: string,
  outcome: AnswerOutcome,
): Promise<void> {
  const now = new Date().toISOString();
  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      const existing = await mongo
        .collection("job_answers")
        .findOne({ questionId, status: "draft" });
      if (existing) {
        await mongo
          .collection("job_answers")
          .updateOne({ id: existing["id"] }, { $set: { text, outcome, updatedAt: now } });
      } else {
        await mongo.collection("job_answers").insertOne({
          id: `ans-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          questionId,
          jobId,
          employerId,
          text,
          outcome,
          status: "draft",
          createdAt: now,
          updatedAt: now,
        });
      }
      return;
    } catch {
      // fall through
    }
  }
  await ensureLoopTables();
  const db = await getDatabase();
  const existing = db
    .prepare("SELECT id FROM job_answers WHERE question_id = ? AND status = 'draft'")
    .get(questionId) as { id: string } | undefined;
  if (existing) {
    db.prepare("UPDATE job_answers SET text = ?, outcome = ?, updated_at = ? WHERE id = ?").run(
      text,
      outcome,
      now,
      existing.id,
    );
  } else {
    db.prepare(
      `INSERT INTO job_answers
       (id, question_id, job_id, employer_id, text, outcome, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'draft', ?, ?)`,
    ).run(
      `ans-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      questionId,
      jobId,
      employerId,
      text,
      outcome,
      now,
      now,
    );
  }
}

export async function saveAnswerDraftHandler(
  data: { questionId: string; text: string; outcome: AnswerOutcome },
  explicitToken?: string,
): Promise<{ ok: true } | { ok: false; error: string; status?: number }> {
  const user = await sessionUser(explicitToken);
  if (!user) return { ok: false, error: "Please sign in.", status: 401 };
  if (user.role !== "employer" && !user.isAdmin) {
    return { ok: false, error: "Only employer accounts can answer questions.", status: 403 };
  }
  try {
    const { question, job } = await loadOwnedQuestion(data.questionId, user);
    const check = validateAnswerText(data.text);
    if (!check.ok) return { ok: false, error: check.error, status: 400 };
    const outcome = question.needKey ? data.outcome : "no_change";
    await saveDraft(question.id, job.id, user.id, check.value, outcome);
    return { ok: true };
  } catch (err) {
    if (err instanceof LoopError) return { ok: false, error: err.message, status: err.status };
    throw err;
  }
}

/**
 * Publish an answer: Answer + question status + AccessStatement in one
 * transaction. SQLite uses db.transaction; MongoDB uses a session transaction
 * when the deployment supports it, with a sequential fallback.
 */
export async function publishAnswerHandler(
  data: { questionId: string; text: string; outcome: AnswerOutcome; confirmedAccurate: boolean },
  explicitToken?: string,
): Promise<
  | {
      ok: true;
      answer: PublicAnswer;
      passportChanged: boolean;
      changedNeed: AccessFeature | null;
      changedTo: "Met" | "Not met" | null;
    }
  | { ok: false; error: string; status?: number }
> {
  const user = await sessionUser(explicitToken);
  if (!user) return { ok: false, error: "Please sign in.", status: 401 };
  if (user.role !== "employer" && !user.isAdmin) {
    return { ok: false, error: "Only employer accounts can answer questions.", status: 403 };
  }
  if (!data.confirmedAccurate) {
    return {
      ok: false,
      error: "Confirm that the answer is accurate before you publish it.",
      status: 400,
    };
  }
  const check = validateAnswerText(data.text);
  if (!check.ok) return { ok: false, error: check.error, status: 400 };

  try {
    const { question, job } = await loadOwnedQuestion(data.questionId, user);
    const needKey = question.needKey;
    const outcome: AnswerOutcome = needKey ? data.outcome : "no_change";

    // If the need is currently Unknown, the employer must choose Met or Not met.
    if (needKey) {
      const statements = await readStatementsForJobs([job.id]);
      const statement = statements.find(
        (item) => canonicalNeed(item.needKey) === canonicalNeed(needKey),
      );
      const answerStates = await readAnswerStatesForJobs([job.id]);
      const state = currentNeedState(
        job,
        statement,
        answerStates.get(`${job.id}:${needKey}`),
        needKey,
      );
      if (state === "unknown" && outcome === "no_change") {
        return {
          ok: false,
          error: "This need is shown as Unknown. Choose Met or Not met so the Passport can update.",
          status: 400,
        };
      }
    }

    const now = new Date().toISOString();
    const answerId = `ans-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const statementState = outcomeToStatement(outcome);

    if (isMongoConfigured()) {
      try {
        const mongo = await getMongoDb();
        const session = mongo.client.startSession();
        try {
          await session.withTransaction(async () => {
            const dbSession = { session };
            await mongo
              .collection("job_answers")
              .deleteMany({ questionId: question.id, status: "draft" }, dbSession);
            await mongo.collection("job_answers").insertOne(
              {
                id: answerId,
                questionId: question.id,
                jobId: job.id,
                employerId: user.id,
                text: check.value,
                outcome,
                status: "published",
                createdAt: now,
                updatedAt: now,
              },
              dbSession,
            );
            await mongo
              .collection("job_questions")
              .updateOne({ id: question.id }, { $set: { status: "answered" } }, dbSession);
            if (statementState && needKey) {
              await mongo.collection("job_access_statements").updateOne(
                { jobId: job.id, needKey: canonicalNeed(needKey) },
                {
                  $set: {
                    jobId: job.id,
                    needKey: canonicalNeed(needKey),
                    state: statementState,
                    note: "",
                    statedBy: user.id,
                    statedAt: now,
                    origin: "employer_answer",
                    questionId: question.id,
                  },
                },
                { upsert: true, ...dbSession },
              );
            }
          });
        } finally {
          await session.endSession();
        }
      } catch (err) {
        console.warn("MongoDB publishAnswer transaction fallback:", err);
        const mongo = await getMongoDb();
        await mongo.collection("job_answers").deleteMany({
          questionId: question.id,
          status: "draft",
        });
        await mongo.collection("job_answers").insertOne({
          id: answerId,
          questionId: question.id,
          jobId: job.id,
          employerId: user.id,
          text: check.value,
          outcome,
          status: "published",
          createdAt: now,
          updatedAt: now,
        });
        await mongo
          .collection("job_questions")
          .updateOne({ id: question.id }, { $set: { status: "answered" } });
        if (statementState && needKey) {
          await mongo.collection("job_access_statements").updateOne(
            { jobId: job.id, needKey: canonicalNeed(needKey) },
            {
              $set: {
                jobId: job.id,
                needKey: canonicalNeed(needKey),
                state: statementState,
                note: "",
                statedBy: user.id,
                statedAt: now,
                origin: "employer_answer",
                questionId: question.id,
              },
            },
            { upsert: true },
          );
        }
      }
      const changed = Boolean(statementState && needKey);
      return {
        ok: true,
        answer: {
          id: answerId,
          questionId: question.id,
          text: check.value,
          outcome,
          createdAt: now,
          company: job.company,
          changedNeed: changed ? needKey : null,
          changedNeedLabel: changed && needKey ? ACCESS_FEATURES[needKey] : null,
          changedTo: changed ? (outcome === "met" ? "Met" : "Not met") : null,
        },
        passportChanged: changed,
        changedNeed: changed ? needKey : null,
        changedTo: changed ? (outcome === "met" ? "Met" : "Not met") : null,
      };
    }

    await ensureLoopTables();
    const db = await getDatabase();
    const tx = db.transaction(() => {
      db.prepare("DELETE FROM job_answers WHERE question_id = ? AND status = 'draft'").run(
        question.id,
      );
      db.prepare(
        `INSERT INTO job_answers
         (id, question_id, job_id, employer_id, text, outcome, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'published', ?, ?)`,
      ).run(answerId, question.id, job.id, user.id, check.value, outcome, now, now);
      db.prepare("UPDATE job_questions SET status = 'answered' WHERE id = ?").run(question.id);
      if (statementState && needKey) {
        db.prepare(
          `INSERT INTO job_access_statements
           (job_id, need_key, state, note, stated_by, stated_at, origin, question_id)
           VALUES (?, ?, ?, '', ?, ?, 'employer_answer', ?)
           ON CONFLICT(job_id, need_key) DO UPDATE SET
             state = excluded.state,
             note = '',
             stated_by = excluded.stated_by,
             stated_at = excluded.stated_at,
             origin = 'employer_answer',
             question_id = excluded.question_id`,
        ).run(job.id, canonicalNeed(needKey), statementState, user.id, now, question.id);
      }
    });
    tx();
    const changed = Boolean(statementState && needKey);
    return {
      ok: true,
      answer: {
        id: answerId,
        questionId: question.id,
        text: check.value,
        outcome,
        createdAt: now,
        company: job.company,
        changedNeed: changed ? needKey : null,
        changedNeedLabel: changed && needKey ? ACCESS_FEATURES[needKey] : null,
        changedTo: changed ? (outcome === "met" ? "Met" : "Not met") : null,
      },
      passportChanged: changed,
      changedNeed: changed ? needKey : null,
      changedTo: changed ? (outcome === "met" ? "Met" : "Not met") : null,
    };
  } catch (err) {
    if (err instanceof LoopError) return { ok: false, error: err.message, status: err.status };
    throw err;
  }
}

/** The latest published employer answer to a question this candidate asked. */
export type LatestAnswerForMe = {
  jobId: string;
  jobTitle: string;
  company: string;
  needKey: AccessFeature | null;
  needLabel: string | null;
  outcome: AnswerOutcome;
  outcomeLabel: string;
  changedTo: "Met" | "Not met" | null;
  answeredAt: string;
  questionText: string;
};

type LatestAnswerRow = {
  jobId: string;
  needKey: string | null;
  questionText: string;
  outcome: AnswerOutcome;
  answeredAt: string;
};

/**
 * For the home dashboard: the signed-in candidate's most recent employer
 * answer. Returns null when signed out, when they asked nothing yet, or when
 * no answer is published.
 */
export async function getLatestAnswerForMeHandler(): Promise<{
  ok: boolean;
  latest: LatestAnswerForMe | null;
  error?: string;
}> {
  try {
    const user = await sessionUser();
    if (!user) return { ok: true, latest: null };

    let row: LatestAnswerRow | null = null;

    if (isMongoConfigured()) {
      try {
        const mongo = await getMongoDb();
        const questions = await mongo
          .collection("job_questions")
          .find({ askerId: user.id, moderation: "ok", status: "answered" })
          .toArray();
        if (questions.length) {
          const qById = new Map(questions.map((q) => [String(q["id"]), q]));
          const answers = await mongo
            .collection("job_answers")
            .find({
              questionId: { $in: Array.from(qById.keys()) },
              status: "published",
            })
            .sort({ createdAt: -1 })
            .limit(5)
            .toArray();
          const latest = answers[0];
          const q = latest ? qById.get(String(latest["questionId"])) : undefined;
          if (latest && q) {
            row = {
              jobId: String(latest["jobId"] ?? q["jobId"] ?? ""),
              needKey: q["needKey"] ? String(q["needKey"]) : null,
              questionText: String(q["text"] ?? ""),
              outcome: String(latest["outcome"] ?? "no_change") as AnswerOutcome,
              answeredAt: String(latest["createdAt"] ?? latest["created_at"] ?? ""),
            };
          }
        }
      } catch {
        // fall through to SQLite
      }
    }

    if (!row) {
      await ensureLoopTables();
      const db = await getDatabase();
      const latest = db
        .prepare(
          `SELECT q.job_id AS jobId, q.need_key AS needKey, q.text AS questionText,
                  a.outcome AS outcome, a.created_at AS answeredAt
           FROM job_answers a
           JOIN job_questions q ON q.id = a.question_id
           WHERE a.status = 'published' AND q.asker_id = ? AND q.moderation = 'ok'
           ORDER BY a.created_at DESC
           LIMIT 1`,
        )
        .get(user.id) as LatestAnswerRow | undefined;
      if (latest) {
        row = {
          jobId: String(latest.jobId),
          needKey: latest.needKey ? String(latest.needKey) : null,
          questionText: String(latest.questionText ?? ""),
          outcome: String(latest.outcome ?? "no_change") as AnswerOutcome,
          answeredAt: String(latest.answeredAt ?? ""),
        };
      }
    }

    if (!row) return { ok: true, latest: null };
    const job = await loadJob(row.jobId);
    if (!job) return { ok: true, latest: null };

    const needKey =
      row.needKey && row.needKey in ACCESS_FEATURES ? (row.needKey as AccessFeature) : null;
    const changed = needKey ? outcomeToStatement(row.outcome) : null;
    return {
      ok: true,
      latest: {
        jobId: job.id,
        jobTitle: job.title,
        company: job.company,
        needKey,
        needLabel: needKey ? ACCESS_FEATURES[needKey] : null,
        outcome: row.outcome,
        outcomeLabel: outcomeLabel(row.outcome),
        changedTo: changed ? (row.outcome === "met" ? "Met" : "Not met") : null,
        answeredAt: row.answeredAt,
        questionText: row.questionText,
      },
    };
  } catch {
    return { ok: true, latest: null };
  }
}
