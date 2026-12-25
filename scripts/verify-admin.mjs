#!/usr/bin/env node
/**
 * Local helper to mark an existing admin account's email as verified before
 * applying F5's verified-email requirement for admin privileges.
 *
 * Usage:
 *   npm run verify-admin -- admin@example.com
 */
import path from "node:path";
import Database from "better-sqlite3";

const email = (process.argv[2] || "").toLowerCase().trim();
if (!email || !email.includes("@")) {
  console.error("Usage: npm run verify-admin -- <admin-email>");
  process.exit(1);
}

const mongoUri = process.env["MONGODB_URI"]?.trim();
if (mongoUri) {
  const { MongoClient } = await import("mongodb");
  const client = new MongoClient(mongoUri);
  try {
    await client.connect();
    const dbName = process.env["MONGODB_DB"] || "ableo";
    const res = await client
      .db(dbName)
      .collection("users")
      .updateOne({ email }, { $set: { emailVerified: true, email_verified: 1 } });
    if (res.matchedCount === 0) {
      console.error(`No user found in MongoDB with email: ${email}`);
      process.exit(1);
    }
    console.log(`Verified email in MongoDB for ${email}`);
  } finally {
    await client.close();
  }
} else {
  const dbPath =
    process.env["ABLEO_AUTH_DB"] || path.join(process.cwd(), "data", "ableo-auth.sqlite");
  const db = new Database(dbPath);
  const res = db
    .prepare("UPDATE users SET email_verified = 1 WHERE lower(trim(email)) = ?")
    .run(email);
  if (res.changes === 0) {
    console.error(`No user found in SQLite (${dbPath}) with email: ${email}`);
    process.exit(1);
  }
  console.log(`Verified email in SQLite for ${email}`);
}
