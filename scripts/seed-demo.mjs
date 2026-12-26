/**
 * Seed the employer-to-candidate demo loop into the active database.
 *
 * Uses MongoDB when MONGODB_URI is set (the same switch as the app). Otherwise
 * it writes the local SQLite file at data/ableo-auth.sqlite.
 *
 * Idempotent: running it again resets the same rows and never creates
 * duplicates. It creates:
 *  - employer account "Pixelmint Design" (employer@nirbandha.example / demo1234)
 *  - candidate account "komal" with 5 standard needs (komal@nirbandha.example / demo1234)
 *  - 1 published job "UI/UX Designer" with 4 of 30 accessibility items stated
 *  - 3 open candidate questions as in docs/design/seeker-job-questions
 *  - komal's Passport for that job: 3 of 5 confirmed, 0 not met, 2 unknown
 *    (Keyboard-friendly application and Quiet workspace are Unknown).
 *    Answering the Keyboard-friendly application question with Met gives 4 of 5.
 *
 * Usage: npm run seed:demo
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { MongoClient } from "mongodb";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export const DEMO_EMPLOYER = {
  email: "employer@nirbandha.example",
  password: "demo1234",
  fullName: "Meera Iyer",
  companyName: "Pixelmint Design",
  salt: "nirbandha-loop-employer-salt",
};

export const DEMO_CANDIDATE = {
  email: "komal@nirbandha.example",
  password: "demo1234",
  fullName: "komal",
  salt: "nirbandha-loop-candidate-salt",
};

export const DEMO_JOB_ID = "demo-loop-pixelmint-designer";

const CANDIDATE_NEEDS = [
  "keyboard_friendly",
  "captioned_meetings",
  "remote_work",
  "flexible_hours",
  "quiet_workspace",
];

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;

function hashPassword(password, salt) {
  return crypto.scryptSync(password, salt, 64).toString("hex");
}

/** Same switch as src/lib/mongodb.server.ts: MONGODB_URI selects MongoDB. */
function activeMongoUri() {
  const raw = process.env["MONGODB_URI"] || process.env["MONGO_URI"] || process.env["MONGODB_URL"];
  if (!raw) return null;
  let uri = raw.trim().replace(/^['"]|['"]$/g, "");
  if (!uri.startsWith("mongodb")) return null;
  uri = uri.replace(/(mongodb(?:\+srv)?:\/\/[^:]+:)<([^>]+)>(@)/, "$1$2$3");
  if (/^mongodb(?:\+srv)?:\/\/[^/]+\/(\?.*)?$/.test(uri)) {
    uri = uri.replace(/^mongodb(?:\+srv)?:\/\/[^/]+\//, (match) => match + "ableo");
  }
  return uri;
}

function mongoDbName(uri) {
  try {
    const name = new URL(uri).pathname.replace(/^\//, "");
    if (name && !name.includes("?")) return name;
  } catch {
    // fall through to the default below
  }
  return process.env["MONGODB_DB_NAME"] || "ableo";
}

function demoProfile(nowIso) {
  return {
    name: DEMO_CANDIDATE.fullName,
    displayName: DEMO_CANDIDATE.fullName,
    email: DEMO_CANDIDATE.email,
    headline: "Product designer",
    skills: ["Figma", "User research", "Design systems", "Prototyping"],
    preferredLocation: "Bengaluru",
    workPreference: "Hybrid",
    accessibilityPreferences: CANDIDATE_NEEDS,
    shareAccessibilityWithEmployers: false,
    updatedAt: nowIso,
  };
}

function demoStatements(ago) {
  return [
    {
      need: "captioned_meetings",
      state: "yes",
      note: "Live captions in team meetings and interviews.",
      at: ago(2 * DAY),
    },
    {
      need: "flexible_hours",
      state: "yes",
      note: "Core hours 11:00 to 16:00 IST, the rest of the day is flexible.",
      at: ago(6 * DAY),
    },
    {
      need: "screen_reader",
      state: "yes",
      note: "We test the application with a screen reader every quarter.",
      at: ago(2 * DAY),
    },
    {
      need: "written_instructions",
      state: "yes",
      note: "Interview questions are sent in writing 24 hours before the interview.",
      at: ago(4 * DAY),
    },
    { need: "quiet_workspace", state: "not_sure", note: "", at: ago(1 * DAY) },
    { need: "step_free_access", state: "not_sure", note: "", at: ago(1 * DAY) },
  ];
}

function demoQuestions(ago) {
  return [
    {
      id: "loop-q-keyboard",
      need: "keyboard_friendly",
      text: "Can I complete the application and the portfolio upload using only a keyboard?",
      at: ago(2 * DAY),
    },
    {
      id: "loop-q-remote",
      need: "remote_work",
      text: "Is the studio hybrid for everyone, or only senior staff?",
      at: ago(1 * DAY),
    },
    {
      id: "loop-q-quiet",
      need: "quiet_workspace",
      text: "Do you provide a quiet room for calls?",
      at: ago(5 * HOUR),
    },
  ];
}

function ensureSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      role TEXT NOT NULL CHECK (role IN ('candidate', 'employer')),
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      email_verified INTEGER NOT NULL DEFAULT 0,
      company_name TEXT NOT NULL DEFAULT '',
      employer_status TEXT NOT NULL DEFAULT 'pending',
      is_face_account INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS profiles (
      email TEXT PRIMARY KEY COLLATE NOCASE,
      profile_data TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS employer_jobs (
      id TEXT PRIMARY KEY,
      employer_id TEXT NOT NULL,
      title TEXT NOT NULL,
      company TEXT NOT NULL,
      description TEXT NOT NULL,
      work_details TEXT NOT NULL DEFAULT '{}',
      location TEXT NOT NULL DEFAULT '',
      work_mode TEXT NOT NULL DEFAULT 'Remote',
      employment_type TEXT NOT NULL DEFAULT 'Full-time',
      experience_level TEXT NOT NULL DEFAULT 'Fresher',
      skills TEXT NOT NULL DEFAULT '[]',
      salary_range TEXT,
      accessibility_features TEXT NOT NULL DEFAULT '[]',
      inclusion_features TEXT NOT NULL DEFAULT '[]',
      application_url TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'closed')),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      responsibilities TEXT NOT NULL DEFAULT '[]',
      preferred_skills TEXT NOT NULL DEFAULT '[]',
      contact_email TEXT NOT NULL DEFAULT ''
    );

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

  // Add newer columns to databases created by earlier project versions.
  const columns = new Set(
    db
      .prepare("PRAGMA table_info(employer_jobs)")
      .all()
      .map((row) => String(row.name)),
  );
  for (const [name, definition] of [
    ["responsibilities", "TEXT NOT NULL DEFAULT '[]'"],
    ["preferred_skills", "TEXT NOT NULL DEFAULT '[]'"],
    ["contact_email", "TEXT NOT NULL DEFAULT ''"],
    ["work_details", "TEXT NOT NULL DEFAULT '{}'"],
    ["application_url", "TEXT NOT NULL DEFAULT ''"],
  ]) {
    if (!columns.has(name)) {
      db.exec(`ALTER TABLE employer_jobs ADD COLUMN ${name} ${definition}`);
    }
  }
}

export async function seedDemo({ silent = false } = {}) {
  const uri = activeMongoUri();
  if (uri) return seedDemoMongo(uri, { silent });
  return seedDemoSqlite({ silent });
}

function seedDemoSqlite({ silent = false } = {}) {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const dbPath = process.env["ABLEO_AUTH_DB"] ?? path.join(rootDir, "data", "ableo-auth.sqlite");
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new Database(dbPath);
  db.pragma("journal_mode = WAL");

  try {
    ensureSchema(db);
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const ago = (ms) => new Date(now - ms).toISOString();

    const upsertUser = db.prepare(
      `INSERT INTO users (full_name, email, role, password_hash, password_salt, email_verified, company_name, employer_status)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?)
       ON CONFLICT(email) DO UPDATE SET
         full_name = excluded.full_name,
         role = excluded.role,
         password_hash = excluded.password_hash,
         password_salt = excluded.password_salt,
         email_verified = 1,
         company_name = excluded.company_name,
         employer_status = excluded.employer_status`,
    );

    upsertUser.run(
      DEMO_EMPLOYER.fullName,
      DEMO_EMPLOYER.email,
      "employer",
      hashPassword(DEMO_EMPLOYER.password, DEMO_EMPLOYER.salt),
      DEMO_EMPLOYER.salt,
      DEMO_EMPLOYER.companyName,
      "approved",
    );
    upsertUser.run(
      DEMO_CANDIDATE.fullName,
      DEMO_CANDIDATE.email,
      "candidate",
      hashPassword(DEMO_CANDIDATE.password, DEMO_CANDIDATE.salt),
      DEMO_CANDIDATE.salt,
      "",
      "pending",
    );

    const employerRow = db.prepare("SELECT id FROM users WHERE email = ?").get(DEMO_EMPLOYER.email);
    const candidateRow = db
      .prepare("SELECT id FROM users WHERE email = ?")
      .get(DEMO_CANDIDATE.email);
    const employerId = String(employerRow.id);
    const candidateId = String(candidateRow.id);

    // Candidate profile: 5 standard needs, so a fresh browser shows the Passport.
    const profile = demoProfile(nowIso);
    db.prepare(
      `INSERT INTO profiles (email, profile_data, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(email) DO UPDATE SET
         profile_data = excluded.profile_data,
         updated_at = excluded.updated_at`,
    ).run(DEMO_CANDIDATE.email, JSON.stringify(profile), nowIso);

    // One published job with 4 of 30 items stated and 2 marked not sure yet.
    db.prepare(
      `INSERT INTO employer_jobs
       (id, employer_id, title, company, description, work_details, location, work_mode,
        employment_type, experience_level, skills, salary_range, accessibility_features,
        inclusion_features, application_url, status, created_at, updated_at,
        responsibilities, preferred_skills, contact_email)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', 'published', ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         employer_id = excluded.employer_id,
         title = excluded.title,
         company = excluded.company,
         description = excluded.description,
         location = excluded.location,
         work_mode = excluded.work_mode,
         employment_type = excluded.employment_type,
         experience_level = excluded.experience_level,
         skills = excluded.skills,
         salary_range = excluded.salary_range,
         accessibility_features = '[]',
         status = 'published',
         created_at = excluded.created_at,
         updated_at = excluded.updated_at,
         responsibilities = excluded.responsibilities,
         preferred_skills = excluded.preferred_skills,
         contact_email = excluded.contact_email`,
    ).run(
      DEMO_JOB_ID,
      employerId,
      "UI/UX Designer",
      DEMO_EMPLOYER.companyName,
      "Design accessible product experiences for healthcare and education clients. You work with researchers and engineers from first sketch to shipped feature. The studio shares critique notes in writing and never uses cold calling in interviews.",
      JSON.stringify({ duties: "", support: {} }),
      "Bengaluru",
      "Hybrid",
      "Full-time",
      "2-5 years",
      JSON.stringify(["Figma", "User research", "Design systems"]),
      "₹8–12 LPA",
      "[]",
      "[]",
      nowIso,
      nowIso,
      JSON.stringify([
        "Lead design for one product area from research to handoff",
        "Run accessibility reviews with the engineering team",
        "Share written critique notes after every review",
      ]),
      JSON.stringify(["Prototyping", "Accessibility testing"]),
      "access@pixelmint.example",
    );

    // Reset answers and statements for the demo job, then write the seed state.
    db.prepare("DELETE FROM job_answers WHERE job_id = ?").run(DEMO_JOB_ID);
    db.prepare("DELETE FROM job_access_statements WHERE job_id = ?").run(DEMO_JOB_ID);
    const insertStatement = db.prepare(
      `INSERT INTO job_access_statements
       (job_id, need_key, state, note, stated_by, stated_at, origin, question_id)
       VALUES (?, ?, ?, ?, ?, ?, 'employer_form', NULL)`,
    );
    const statements = demoStatements(ago);
    for (const item of statements) {
      insertStatement.run(DEMO_JOB_ID, item.need, item.state, item.note, employerId, item.at);
    }

    // Three open candidate questions, anonymous in every response.
    const upsertQuestion = db.prepare(
      `INSERT INTO job_questions
       (id, job_id, need_key, text, asker_id, created_at, status, moderation, report_count)
       VALUES (?, ?, ?, ?, ?, ?, 'open', 'ok', 0)
       ON CONFLICT(id) DO UPDATE SET
         job_id = excluded.job_id,
         need_key = excluded.need_key,
         text = excluded.text,
         asker_id = excluded.asker_id,
         created_at = excluded.created_at,
         status = 'open',
         moderation = 'ok',
         report_count = 0`,
    );
    const questions = demoQuestions(ago);
    for (const item of questions) {
      upsertQuestion.run(item.id, DEMO_JOB_ID, item.need, item.text, candidateId, item.at);
    }

    if (!silent) {
      console.log("Demo seed ready.");
      console.log(`Storage: SQLite (${dbPath}).`);
      console.log(
        `Employer: ${DEMO_EMPLOYER.email} / ${DEMO_EMPLOYER.password} (${DEMO_EMPLOYER.companyName})`,
      );
      console.log(
        `Candidate: ${DEMO_CANDIDATE.email} / ${DEMO_CANDIDATE.password} (${DEMO_CANDIDATE.fullName})`,
      );
      console.log(
        `Job: ${DEMO_JOB_ID} — UI/UX Designer, published, 4 of 30 items stated, 26 unknown.`,
      );
      console.log("Questions: 3 open (keyboard, remote, quiet room).");
      console.log("komal before any answer: Passport 3 of 5 confirmed, 0 not met, 2 unknown.");
    }
    return { jobId: DEMO_JOB_ID, questions: questions.length, storage: "sqlite" };
  } finally {
    db.pragma("wal_checkpoint(TRUNCATE)");
    db.close();
  }
}

async function seedDemoMongo(uri, { silent = false } = {}) {
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 8000 });
  await client.connect();
  try {
    const dbName = mongoDbName(uri);
    const db = client.db(dbName);
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const ago = (ms) => new Date(now - ms).toISOString();

    const users = db.collection("users");
    const upsertUser = async (doc) => {
      await users.updateOne({ email: doc.email }, { $set: doc }, { upsert: true });
      const saved = await users.findOne({ email: doc.email });
      return String(saved._id);
    };
    const employerId = await upsertUser({
      fullName: DEMO_EMPLOYER.fullName,
      email: DEMO_EMPLOYER.email,
      role: "employer",
      passwordHash: hashPassword(DEMO_EMPLOYER.password, DEMO_EMPLOYER.salt),
      passwordSalt: DEMO_EMPLOYER.salt,
      emailVerified: true,
      companyName: DEMO_EMPLOYER.companyName,
      employerStatus: "approved",
    });
    const candidateId = await upsertUser({
      fullName: DEMO_CANDIDATE.fullName,
      email: DEMO_CANDIDATE.email,
      role: "candidate",
      passwordHash: hashPassword(DEMO_CANDIDATE.password, DEMO_CANDIDATE.salt),
      passwordSalt: DEMO_CANDIDATE.salt,
      emailVerified: true,
      companyName: "",
      employerStatus: "pending",
    });

    await db
      .collection("profiles")
      .updateOne({ email: DEMO_CANDIDATE.email }, { $set: demoProfile(nowIso) }, { upsert: true });

    await db.collection("employer_jobs").updateOne(
      { id: DEMO_JOB_ID },
      {
        $set: {
          id: DEMO_JOB_ID,
          employerId,
          title: "UI/UX Designer",
          company: DEMO_EMPLOYER.companyName,
          description:
            "Design accessible product experiences for healthcare and education clients. You work with researchers and engineers from first sketch to shipped feature. The studio shares critique notes in writing and never uses cold calling in interviews.",
          workDetails: { duties: "", support: {} },
          responsibilities: [
            "Lead design for one product area from research to handoff",
            "Run accessibility reviews with the engineering team",
            "Share written critique notes after every review",
          ],
          preferredSkills: ["Prototyping", "Accessibility testing"],
          contactEmail: "access@pixelmint.example",
          location: "Bengaluru",
          workMode: "Hybrid",
          employmentType: "Full-time",
          experienceLevel: "2-5 years",
          skills: ["Figma", "User research", "Design systems"],
          salaryRange: "₹8–12 LPA",
          accessibilityFeatures: [],
          inclusionFeatures: [],
          applicationUrl: "",
          status: "published",
          createdAt: nowIso,
          updatedAt: nowIso,
        },
      },
      { upsert: true },
    );

    // Reset answers and statements for the demo job, then write the seed state.
    await db.collection("job_answers").deleteMany({ jobId: DEMO_JOB_ID });
    await db.collection("job_access_statements").deleteMany({ jobId: DEMO_JOB_ID });
    for (const item of demoStatements(ago)) {
      await db.collection("job_access_statements").insertOne({
        jobId: DEMO_JOB_ID,
        needKey: item.need,
        state: item.state,
        note: item.note,
        statedBy: employerId,
        statedAt: item.at,
        origin: "employer_form",
        questionId: null,
      });
    }

    const questions = demoQuestions(ago);
    for (const item of questions) {
      await db.collection("job_questions").updateOne(
        { id: item.id },
        {
          $set: {
            id: item.id,
            jobId: DEMO_JOB_ID,
            needKey: item.need,
            text: item.text,
            askerId: candidateId,
            createdAt: item.at,
            status: "open",
            moderation: "ok",
            reportCount: 0,
          },
        },
        { upsert: true },
      );
    }

    if (!silent) {
      console.log("Demo seed ready.");
      console.log(`Storage: MongoDB (${dbName}).`);
      console.log(
        `Employer: ${DEMO_EMPLOYER.email} / ${DEMO_EMPLOYER.password} (${DEMO_EMPLOYER.companyName})`,
      );
      console.log(
        `Candidate: ${DEMO_CANDIDATE.email} / ${DEMO_CANDIDATE.password} (${DEMO_CANDIDATE.fullName})`,
      );
      console.log(
        `Job: ${DEMO_JOB_ID} — UI/UX Designer, published, 4 of 30 items stated, 26 unknown.`,
      );
      console.log("Questions: 3 open (keyboard, remote, quiet room).");
      console.log("komal before any answer: Passport 3 of 5 confirmed, 0 not met, 2 unknown.");
    }
    return { jobId: DEMO_JOB_ID, questions: questions.length, storage: "mongodb" };
  } finally {
    await client.close();
  }
}

/**
 * MongoDB reset: removes demo jobs, their loop rows and test-domain accounts,
 * then restores the loop seed. Keeps real accounts and their jobs.
 */
export async function resetDemoMongo(uri) {
  const resolved = uri || activeMongoUri();
  if (!resolved) throw new Error("MONGODB_URI is not set.");
  const client = new MongoClient(resolved, { serverSelectionTimeoutMS: 8000 });
  await client.connect();
  try {
    const db = client.db(mongoDbName(resolved));
    const testDomains = ["company.org", "othercompany.org", "jobseeker.in", "example.com"];
    const testUsers = await db
      .collection("users")
      .find({
        $or: testDomains.map((domain) => ({
          email: { $regex: `@${domain.replace(/\./g, "\\\\.")}$`, $options: "i" },
        })),
      })
      .toArray();
    const testUserIds = new Set(testUsers.map((user) => String(user._id)));
    const jobs = await db
      .collection("employer_jobs")
      .find({})
      .project({ id: 1, employerId: 1 })
      .toArray();
    const removeJobIds = jobs
      .filter(
        (job) =>
          String(job.id || "").startsWith("demo-job-") ||
          job.id === DEMO_JOB_ID ||
          testUserIds.has(String(job.employerId)),
      )
      .map((job) => String(job.id));
    for (const collection of [
      "job_answers",
      "job_questions",
      "job_access_statements",
      "job_access_answers",
      "job_access_requests",
      "job_access_audits",
      "job_access_answer_votes",
      "job_applications",
      "accessibility_feedback",
    ]) {
      await db.collection(collection).deleteMany({ jobId: { $in: removeJobIds } });
    }
    await db.collection("job_questions").deleteMany({ id: /^loop-q-/ });
    if (testUsers.length) {
      await db.collection("users").deleteMany({ _id: { $in: testUsers.map((user) => user._id) } });
      await db
        .collection("profiles")
        .deleteMany({ email: { $in: testUsers.map((user) => user.email) } });
    }
    await db.collection("employer_jobs").deleteMany({ id: { $in: removeJobIds } });
    await seedDemoMongo(resolved, { silent: true });
    return { jobs: removeJobIds.length, testUsers: testUsers.length };
  } finally {
    await client.close();
  }
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  await seedDemo();
}
