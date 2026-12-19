/**
 * Reset the local demo database.
 *
 * Removes rows created by the test suite (accounts on test-only email domains)
 * and all demo rows. The next /jobs request seeds the 20 sample listings.
 * Real accounts and their data are kept.
 *
 * Usage: npm run reset-demo
 */
import Database from "better-sqlite3";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dbPath = process.env["ABLEO_AUTH_DB"] ?? path.join(root, "data", "ableo-auth.sqlite");

const TEST_DOMAINS = ["company.org", "othercompany.org", "jobseeker.in", "example.com"];

const db = new Database(dbPath);
db.pragma("journal_mode = WAL");

const domainList = TEST_DOMAINS.map(() => "?").join(",");
const testUsers = db
  .prepare(`SELECT id FROM users WHERE substr(email, instr(email, '@') + 1) IN (${domainList})`)
  .all(...TEST_DOMAINS)
  .map((row) => String(row.id));
const testUserSet = new Set(testUsers);

const jobRows = db.prepare("SELECT id, employer_id FROM employer_jobs").all();
const removeJobIds = jobRows
  .filter((row) => row.id.startsWith("demo-job-") || testUserSet.has(String(row.employer_id)))
  .map((row) => row.id);
const removeJobSet = new Set(removeJobIds);

function idsWhere(table, predicate) {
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
  if (!ids.length) return 0;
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
const remaining = db.prepare("SELECT COUNT(*) AS c FROM employer_jobs").get().c;
db.close();

console.log("Demo reset done.");
console.log(
  `Removed: ${removed.jobs} jobs, ${removed.testUsers} test users, ${removed.applications} applications, ${removed.feedback} feedback rows.`,
);
console.log(`${remaining} real job row(s) kept. Open /jobs once to seed the 20 sample listings.`);
