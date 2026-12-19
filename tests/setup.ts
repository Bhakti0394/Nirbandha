import os from "node:os";
import path from "node:path";

/**
 * Tests must never write to the dev database. Each test file gets its own
 * throw-away SQLite file in the system temp folder.
 */
process.env["ABLEO_AUTH_DB"] = path.join(
  os.tmpdir(),
  `nirbandha-test-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.sqlite`,
);
