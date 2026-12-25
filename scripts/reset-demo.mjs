/**
 * Reset the local demo database.
 *
 * Removes rows created by the test suite (accounts on test-only email domains)
 * and all demo rows, then restores the employer-to-candidate loop seed
 * (Pixelmint Design job, komal account with 5 needs, 3 open questions).
 * Real accounts and their data are kept.
 *
 * Usage: npm run reset-demo
 */
import Database from "better-sqlite3";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { seedDemo, resetDemoMongo, DEMO_JOB_ID } from "./seed-demo.mjs";

const mongoUri =
  process.env["MONGODB_URI"] || process.env["MONGO_URI"] || process.env["MONGODB_URL"];
if (mongoUri) {
  const removed = await resetDemoMongo(mongoUri);
  console.log("Demo reset done (MongoDB).");
  console.log(`Removed: ${removed.jobs} demo jobs, ${removed.testUsers} test users.`);
  console.log("Restored the demo loop: Pixelmint Design job, komal account, 3 open questions.");
  console.log(
    "Sign in with employer@nirbandha.example or komal@nirbandha.example (password demo1234).",
  );
} else {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const dbPath = process.env["ABLEO_AUTH_DB"] ?? path.join(root, "data", "ableo-auth.sqlite");

  const TEST_DOMAINS = ["company.org", "othercompany.org", "jobseeker.in", "example.com"];

  const db = new Database(dbPath);
  db.pragma("journal_mode = WAL");

  function tableExists(table) {
    return Boolean(
      db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(table),
    );
  }

  const tables = new Set(
    db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all()
      .map((row) => String(row.name)),
  );

  const domainList = TEST_DOMAINS.map(() => "?").join(",");
  const testUsers = tables.has("users")
    ? db
        .prepare(
          `SELECT id FROM users WHERE substr(email, instr(email, '@') + 1) IN (${domainList})`,
        )
        .all(...TEST_DOMAINS)
        .map((row) => String(row.id))
    : [];
  const testUserSet = new Set(testUsers);

  const jobRows = tables.has("employer_jobs")
    ? db.prepare("SELECT id, employer_id FROM employer_jobs").all()
    : [];
  const removeJobIds = jobRows
    .filter(
      (row) =>
        String(row.id).startsWith("demo-job-") ||
        row.id === DEMO_JOB_ID ||
        testUserSet.has(String(row.employer_id)),
    )
    .map((row) => row.id);
  const removeJobSet = new Set(removeJobIds);

  function idsWhere(table, predicate) {
    if (!tables.has(table)) return [];
    return db
      .prepare(`SELECT * FROM ${table}`)
      .all()
      .filter(predicate)
      .map((row) => row.id);
  }

  const removeVoteIds = idsWhere(
    "job_access_answer_votes",
    (row) =>
      removeJobSet.has(row.job_id) ||
      String(row.id).startsWith("demo-vote-") ||
      testUserSet.has(String(row.candidate_id)),
  );
  const removeAnswerIds = idsWhere(
    "job_access_answers",
    (row) => removeJobSet.has(row.job_id) || testUserSet.has(String(row.employer_id)),
  );
  const removeReqIds = idsWhere(
    "job_access_requests",
    (row) => removeJobSet.has(row.job_id) || testUserSet.has(String(row.candidate_id)),
  );
  const removeAuditIds = idsWhere("job_access_audits", (row) => removeJobSet.has(row.job_id));
  const removeFbIds = idsWhere(
    "accessibility_feedback",
    (row) =>
      removeJobSet.has(row.job_id) ||
      String(row.id).startsWith("demo-fb-") ||
      testUserSet.has(String(row.candidate_id)),
  );
  const removeAppIds = idsWhere(
    "job_applications",
    (row) =>
      removeJobSet.has(row.job_id) ||
      String(row.id).startsWith("demo-app-") ||
      testUserSet.has(String(row.candidate_id)),
  );

  function removeByIds(table, ids) {
    if (!tables.has(table) || !ids.length) return 0;
    const stmt = db.prepare(`DELETE FROM ${table} WHERE id = ?`);
    const run = db.transaction((list) => {
      let count = 0;
      for (const id of list) count += stmt.run(id).changes;
      return count;
    });
    return run(ids);
  }

  const removed = {
    votes: removeByIds("job_access_answer_votes", removeVoteIds),
    answers: removeByIds("job_access_answers", removeAnswerIds),
    requests: removeByIds("job_access_requests", removeReqIds),
    audits: removeByIds("job_access_audits", removeAuditIds),
    feedback: removeByIds("accessibility_feedback", removeFbIds),
    applications: removeByIds("job_applications", removeAppIds),
    jobs: removeByIds("employer_jobs", removeJobIds),
    testUsers: 0,
  };

  // Loop rows: questions, answers and statements for the demo job and any test job.
  if (tables.has("job_answers")) {
    const stmt = db.prepare("DELETE FROM job_answers WHERE job_id = ?");
    for (const id of removeJobIds) stmt.run(id);
    db.prepare("DELETE FROM job_answers WHERE question_id LIKE 'loop-q-%'").run();
  }
  if (tables.has("job_questions")) {
    const stmt = db.prepare("DELETE FROM job_questions WHERE job_id = ?");
    for (const id of removeJobIds) stmt.run(id);
    db.prepare("DELETE FROM job_questions WHERE id LIKE 'loop-q-%'").run();
  }
  if (tables.has("job_access_statements")) {
    const stmt = db.prepare("DELETE FROM job_access_statements WHERE job_id = ?");
    for (const id of removeJobIds) stmt.run(id);
  }

  if (testUsers.length) {
    const stmt = db.prepare("DELETE FROM users WHERE id = ?");
    const run = db.transaction((ids) => {
      let count = 0;
      for (const id of ids) count += stmt.run(id).changes;
      return count;
    });
    removed.testUsers = run(testUsers);
  }

  db.pragma("wal_checkpoint(TRUNCATE)");
  const remaining = tables.has("employer_jobs")
    ? db.prepare("SELECT COUNT(*) AS c FROM employer_jobs").get().c
    : 0;
  db.close();

  // Restore the demo loop state (idempotent; keeps a fixed set of rows).
  await seedDemo({ silent: true });

  console.log("Demo reset done.");
  console.log(
    `Removed: ${removed.jobs} jobs, ${removed.testUsers} test users, ${removed.applications} applications, ${removed.feedback} feedback rows.`,
  );
  console.log(`${remaining} real job row(s) kept.`);
  console.log("Restored the demo loop: Pixelmint Design job, komal account, 3 open questions.");
  console.log(
    "Open /jobs once to seed the 20 sample listings. Sign in with employer@nirbandha.example or komal@nirbandha.example (password demo1234).",
  );
}
