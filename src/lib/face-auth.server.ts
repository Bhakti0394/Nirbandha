/** Face unlock: on-device matching plus single-use device-key proof. */

import { getDatabase } from "./auth.server";
import { setSessionCookie } from "./auth.server";
import { isMongoConfigured, getMongoDb } from "./mongodb.server";
import type { AccountRole, AuthUser } from "./auth.functions";

export const FACE_KEY_TTL_DAYS = 30;
export const FACE_KEY_RATE_WINDOW_MS = 15 * 60 * 1000;
export const FACE_KEY_RATE_MAX = 10;

type SqliteDatabase = import("better-sqlite3").Database;

type FaceUserRow = {
  id: number | string;
  full_name: string;
  email: string;
  role: AccountRole;
  email_verified?: number | boolean;
  company_name?: string;
  employer_status?: string;
  is_face_account?: number | boolean;
};

export type FaceSignInResult = {
  ok: boolean;
  error?: string;
  user?: AuthUser;
  token?: string;
};

let schemaPromise: Promise<SqliteDatabase> | null = null;

async function ensureFaceTables(): Promise<SqliteDatabase> {
  if (!schemaPromise) {
    schemaPromise = (async () => {
      const db = await getDatabase();
      db.exec(`
        CREATE TABLE IF NOT EXISTS face_device_keys (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id TEXT NOT NULL,
          key_hash TEXT NOT NULL UNIQUE,
          created_at TEXT NOT NULL,
          expires_at TEXT NOT NULL,
          revoked_at TEXT,
          last_used_at TEXT
        );

        CREATE TABLE IF NOT EXISTS face_key_rate (
          key_hash TEXT NOT NULL PRIMARY KEY,
          window_start TEXT NOT NULL,
          count INTEGER NOT NULL DEFAULT 0
        );
      `);
      const columns = db.prepare("PRAGMA table_info(face_device_keys)").all() as { name: string }[];
      for (const column of ["public_key", "challenge", "challenge_expires"]) {
        if (!columns.some((entry) => entry.name === column)) db.exec("ALTER TABLE face_device_keys ADD COLUMN " + column + " TEXT");
      }
      return db;
    })().catch((error) => {
      schemaPromise = null;
      throw error;
    });
  }
  return schemaPromise;
}

async function sha256Hex(value: string): Promise<string> {
  const { createHash } = await import("node:crypto");
  return createHash("sha256").update(value).digest("hex");
}

/** Hash a device sign-in key for storage and lookup. */
export async function hashFaceDeviceKey(deviceKey: string): Promise<string> {
  return sha256Hex(deviceKey.trim());
}

export function faceKeyExpiry(now: number = Date.now()): string {
  return new Date(now + FACE_KEY_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString();
}

async function randomKeyHex(): Promise<string> {
  const { randomBytes } = await import("node:crypto");
  return randomBytes(32).toString("hex");
}

function facePublicUser(row: FaceUserRow): AuthUser {
  const faceAccount = Boolean(row.is_face_account);
  return {
    id: row.id,
    fullName: row.full_name,
    // A face-only account has a placeholder email that is never shown.
    email: faceAccount ? "" : row.email,
    role: row.role,
    emailVerified: Boolean(row.email_verified),
    companyName: row.company_name || "",
    employerStatus:
      row.employer_status === "approved" || row.employer_status === "rejected"
        ? row.employer_status
        : "pending",
    faceAccount,
  };
}

async function createFaceSession(userId: string | number, role: AccountRole) {
  const token = await randomKeyHex();
  const expiresAt = new Date(Date.now() + FACE_KEY_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString();
  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      await mongo.collection("sessions").insertOne({
        token,
        userId: String(userId),
        role,
        expiresAt: new Date(expiresAt),
        createdAt: new Date(),
      });
      setSessionCookie(token, true);
      return token;
    } catch (error) { throw error; }
  }
  const db = await ensureFaceTables();
  db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(new Date().toISOString());
  db.prepare("INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)").run(
    token,
    userId,
    expiresAt,
  );
  setSessionCookie(token, true);
  return token;
}

async function storeDeviceKey(userId: string | number, deviceKey: string, publicKey: string): Promise<void> {
  const keyHash = await hashFaceDeviceKey(deviceKey);
  const now = new Date().toISOString();
  const expiresAt = faceKeyExpiry();
  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      await mongo.collection("face_device_keys").insertOne({
        userId: String(userId),
        keyHash,
        createdAt: new Date(now),
        expiresAt: new Date(expiresAt),
        revokedAt: null,
        lastUsedAt: null,
        publicKey,
      });
      return;
    } catch (error) { throw error; }
  }
  const db = await ensureFaceTables();
  db.prepare(
    "INSERT INTO face_device_keys (user_id, key_hash, created_at, expires_at, public_key) VALUES (?, ?, ?, ?, ?)",
  ).run(String(userId), keyHash, now, expiresAt, publicKey);
}

/**
 * Count one use of a device key hash inside a 15 minute window.
 * Returns false when the hash is over the limit.
 */
export async function consumeFaceKeyRate(
  keyHash: string,
  now: number = Date.now(),
): Promise<boolean> {
  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      const windowStart = new Date(now - FACE_KEY_RATE_WINDOW_MS);
      const doc = await mongo.collection("face_key_rate").findOne({ keyHash });
      if (!doc || new Date(doc["windowStart"] as Date).getTime() < windowStart.getTime()) {
        await mongo
          .collection("face_key_rate")
          .updateOne(
            { keyHash },
            { $set: { keyHash, windowStart: new Date(now), count: 1 } },
            { upsert: true },
          );
        return true;
      }
      const count = Number(doc["count"] ?? 0);
      if (count >= FACE_KEY_RATE_MAX) return false;
      await mongo.collection("face_key_rate").updateOne({ keyHash }, { $inc: { count: 1 } });
      return true;
    } catch {
      // fall through to SQLite
    }
  }
  const db = await ensureFaceTables();
  const row = db
    .prepare("SELECT window_start, count FROM face_key_rate WHERE key_hash = ?")
    .get(keyHash) as { window_start: string; count: number } | undefined;
  const windowStart = new Date(now - FACE_KEY_RATE_WINDOW_MS).toISOString();
  if (!row || row.window_start < windowStart) {
    db.prepare(
      `INSERT INTO face_key_rate (key_hash, window_start, count) VALUES (?, ?, 1)
       ON CONFLICT(key_hash) DO UPDATE SET window_start = excluded.window_start, count = 1`,
    ).run(keyHash, new Date(now).toISOString());
    return true;
  }
  if (row.count >= FACE_KEY_RATE_MAX) return false;
  db.prepare("UPDATE face_key_rate SET count = count + 1 WHERE key_hash = ?").run(keyHash);
  return true;
}

/** Revoke keys for a user. Called on Turn off and on password change. */
export async function revokeFaceKeysForUser(userId: string | number): Promise<number> {
  let revoked = 0;
  const now = new Date().toISOString();
  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      const res = await mongo
        .collection("face_device_keys")
        .updateMany(
          { userId: String(userId), revokedAt: null },
          { $set: { revokedAt: new Date(now) } },
        );
      return res.modifiedCount;
    } catch (error) { throw error; }
  }
  const db = await ensureFaceTables();
  const res = db
    .prepare("UPDATE face_device_keys SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL")
    .run(now, String(userId));
  return Math.max(revoked, res.changes);
}

/** Revoke one device key by its raw value. Returns the number revoked. */
export async function revokeFaceDeviceKey(deviceKey: string): Promise<number> {
  const keyHash = await hashFaceDeviceKey(deviceKey);
  let revoked = 0;
  const now = new Date().toISOString();
  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      const res = await mongo
        .collection("face_device_keys")
        .updateMany({ keyHash, revokedAt: null }, { $set: { revokedAt: new Date(now) } });
      revoked = Math.max(revoked, res.modifiedCount);
    } catch {
      // ignore
    }
  }
  const db = await ensureFaceTables();
  const res = db
    .prepare("UPDATE face_device_keys SET revoked_at = ? WHERE key_hash = ? AND revoked_at IS NULL")
    .run(now, keyHash);
  return Math.max(revoked, res.changes);
}

type FaceKeyRow = {
  id: number;
  user_id: string;
  key_hash: string;
  expires_at: string;
  revoked_at: string | null;
  public_key?: string | null;
};

async function findActiveFaceKey(keyHash: string): Promise<FaceKeyRow | null> {
  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      const doc = await mongo.collection("face_device_keys").findOne({ keyHash });
      if (doc) {
        const row: FaceKeyRow = {
          id: Number(doc["_id"]) || 0,
          user_id: String(doc["userId"]),
          key_hash: keyHash,
          public_key: typeof doc["publicKey"] === "string" ? doc["publicKey"] : null,
          expires_at: new Date(doc["expiresAt"] as Date).toISOString(),
          revoked_at: doc["revokedAt"] ? new Date(doc["revokedAt"] as Date).toISOString() : null,
        };
        if (row.revoked_at || row.expires_at <= new Date().toISOString()) return null;
        return row;
      }
      return null;
    } catch (error) { throw error; }
  }
  const db = await ensureFaceTables();
  const row = db
    .prepare(
      "SELECT id, user_id, key_hash, expires_at, revoked_at, public_key FROM face_device_keys WHERE key_hash = ?",
    )
    .get(keyHash) as FaceKeyRow | undefined;
  if (!row) return null;
  if (row.revoked_at) return null;
  if (row.expires_at <= new Date().toISOString()) return null;
  return row;
}

async function findFaceUser(userId: string): Promise<FaceUserRow | null> {
  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      let doc = null;
      const { ObjectId } = await import("mongodb");
      try {
        doc = await mongo.collection("users").findOne({ _id: new ObjectId(userId) });
      } catch {
        doc = await mongo.collection("users").findOne({ id: userId });
      }
      if (doc) {
        return {
          id: String(doc["_id"]),
          full_name: String(doc["fullName"] || doc["full_name"] || ""),
          email: String(doc["email"] || ""),
          role: (doc["role"] as AccountRole) || "candidate",
          email_verified: (doc["emailVerified"] ?? doc["email_verified"]) ? 1 : 0,
          company_name: String(doc["companyName"] || doc["company_name"] || ""),
          employer_status: String(doc["employerStatus"] ?? doc["employer_status"] ?? "pending"),
          is_face_account: (doc["faceAccount"] ?? doc["is_face_account"]) ? 1 : 0,
        };
      }
      return null;
    } catch (error) { throw error; }
  }
  const db = await ensureFaceTables();
  const row = db.prepare("SELECT * FROM users WHERE CAST(id AS TEXT) = ?").get(userId) as
    FaceUserRow | undefined;
  return row ?? null;
}

async function touchFaceKey(keyHash: string): Promise<void> {
  const now = new Date().toISOString();
  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      await mongo
        .collection("face_device_keys")
        .updateOne({ keyHash }, { $set: { lastUsedAt: new Date(now) } });
      return;
    } catch (error) { throw error; }
  }
  const db = await ensureFaceTables();
  db.prepare("UPDATE face_device_keys SET last_used_at = ? WHERE key_hash = ?").run(now, keyHash);
}

/** Public-key proof is independent of untrusted client face scores. */
export async function validFacePublicKey(encoded: string | undefined): Promise<boolean> {
  if (!encoded || !/^[0-9a-f]+$/i.test(encoded) || encoded.length > 512 || encoded.length % 2) return false;
  try {
    const { createPublicKey } = await import("node:crypto");
    const key = createPublicKey({ key: Buffer.from(encoded, "hex"), format: "der", type: "spki" });
    return key.asymmetricKeyType === "ec" && key.asymmetricKeyDetails?.namedCurve === "prime256v1";
  } catch { return false; }
}
export async function verifyFaceProof(publicKey: string, challenge: string, signature: string): Promise<boolean> {
  if (!/^[0-9a-f]{64}$/.test(challenge) || !/^[0-9a-f]{128}$/i.test(signature)) return false;
  try {
    const { createPublicKey, verify } = await import("node:crypto");
    const key = createPublicKey({ key: Buffer.from(publicKey, "hex"), format: "der", type: "spki" });
    return verify("sha256", Buffer.from("nirbandha-face-v2:" + challenge), { key, dsaEncoding: "ieee-p1363" }, Buffer.from(signature, "hex"));
  } catch { return false; }
}
export async function faceChallengeHandler(data: { deviceKey: string }): Promise<{ ok: boolean; challenge?: string; error?: string }> {
  const keyHash = await hashFaceDeviceKey(data.deviceKey);
  const key = await findActiveFaceKey(keyHash);
  if (!key?.public_key) return { ok: false, error: "Face unlock is unavailable. Sign in with email and re-enroll." };
  if (!(await consumeFaceKeyRate(keyHash))) return { ok: false, error: "Too many face sign-in tries. Wait 15 minutes or use email." };
  const challenge = await randomKeyHex();
  const expires = new Date(Date.now() + 60_000);
  if (isMongoConfigured()) {
    const mongo = await getMongoDb();
    const result = await mongo.collection("face_device_keys").updateOne(
      { keyHash, publicKey: key.public_key, revokedAt: null, expiresAt: { $gt: new Date() } },
      { $set: { challenge, challengeExpires: expires } });
    if (!result.matchedCount) return { ok: false };
  } else {
    const db = await ensureFaceTables();
    if (!db.prepare("UPDATE face_device_keys SET challenge = ?, challenge_expires = ? WHERE key_hash = ? AND revoked_at IS NULL AND expires_at > ? AND public_key = ?").run(challenge, expires.toISOString(), keyHash, new Date().toISOString(), key.public_key).changes) return { ok: false };
  }
  return { ok: true, challenge };
}
async function consumeChallenge(keyHash: string, publicKey: string, challenge: string): Promise<boolean> {
  if (isMongoConfigured()) {
    const mongo = await getMongoDb();
    const result = await mongo.collection("face_device_keys").updateOne(
      { keyHash, publicKey, challenge, challengeExpires: { $gt: new Date() }, revokedAt: null, expiresAt: { $gt: new Date() } },
      { $unset: { challenge: "", challengeExpires: "" } });
    return result.modifiedCount === 1;
  }
  const db = await ensureFaceTables();
  const now = new Date().toISOString();
  return db.prepare("UPDATE face_device_keys SET challenge = NULL, challenge_expires = NULL WHERE key_hash = ? AND public_key = ? AND challenge = ? AND challenge_expires > ? AND revoked_at IS NULL AND expires_at > ?").run(keyHash, publicKey, challenge, now, now).changes === 1;
}

/** Sign in only after verifying and atomically consuming a fresh proof. */
export async function faceSignInHandler(data: { deviceKey: string; challenge?: string; signature?: string }): Promise<FaceSignInResult> {
  const deviceKey = data.deviceKey.trim();
  if (deviceKey.length < 32) {
    return { ok: false, error: "Face sign-in is not set up on this device." };
  }
  const keyHash = await hashFaceDeviceKey(deviceKey);
  const key = await findActiveFaceKey(keyHash);
  if (!key) {
    return {
      ok: false,
      error:
        "Face sign-in is off or expired on this device. Use your email and password below, then turn on face sign-in in your profile.",
    };
  }
  if (!key.public_key || !data.challenge || !data.signature ||
      !(await verifyFaceProof(key.public_key, data.challenge, data.signature)) ||
      !(await consumeChallenge(keyHash, key.public_key, data.challenge))) {
    return { ok: false, error: "Device verification failed. Try again or use email." };
  }
  const user = await findFaceUser(key.user_id);
  if (!user) {
    return { ok: false, error: "Face sign-in is not set up for this account any more." };
  }
  await touchFaceKey(keyHash);
  const role = user.role === "employer" ? "employer" : "candidate";
  try {
    const token = await createFaceSession(user.id, role);
    return { ok: true, user: facePublicUser(user), token };
  } catch {
    return { ok: false, error: "We could not sign you in with your face. Try again." };
  }
}

/** Enroll the current signed-in user on this device. */
export async function faceEnrollHandler(data: { token?: string | undefined; publicKey?: string | undefined } = {}): Promise<{
  ok: boolean;
  error?: string;
  deviceKey?: string;
  userId?: number | string;
}> {
  const { readSessionHandler } = await import("./auth.server");
  const session = await readSessionHandler({ token: data.token });
  if (!session.user) {
    return { ok: false, error: "Sign in before you turn on face sign-in on this device." };
  }
  if (!(await validFacePublicKey(data.publicKey))) return { ok: false, error: "A secure device key is required." };
  const deviceKey = await randomKeyHex();
  await storeDeviceKey(String(session.user.id), deviceKey, data.publicKey!);
  return { ok: true, deviceKey, userId: session.user.id };
}

/** Create a face-only account on this device and sign in. */
export async function faceRegisterHandler(data: { fullName?: string | undefined; publicKey?: string | undefined }): Promise<{
  ok: boolean;
  error?: string;
  user?: AuthUser;
  deviceKey?: string;
  token?: string;
}> {
  if (!(await validFacePublicKey(data.publicKey))) return { ok: false, error: "A secure device key is required." };
  const fullName = (data.fullName ?? "").trim().slice(0, 100) || "Face account";
  const { randomBytes, randomUUID, scryptSync } = await import("node:crypto");
  const placeholderEmail = `face-${randomBytes(8).toString("hex")}@face-account.nirbandha.invalid`;
  const salt = randomBytes(16).toString("hex");
  const password = scryptSync(randomUUID(), salt, 64).toString("hex");
  const deviceKey = await randomKeyHex();

  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      const insert = await mongo.collection("users").insertOne({
        fullName,
        full_name: fullName,
        email: placeholderEmail,
        role: "candidate",
        isAdmin: false,
        is_admin: 0,
        passwordHash: password,
        password_hash: password,
        passwordSalt: salt,
        password_salt: salt,
        emailVerified: false,
        email_verified: 0,
        companyName: "",
        company_name: "",
        employerStatus: "pending",
        employer_status: "pending",
        faceAccount: true,
        is_face_account: 1,
        createdAt: new Date(),
      });
      const userId = insert.insertedId.toString();
      await storeDeviceKey(userId, deviceKey, data.publicKey!);
      const token = await createFaceSession(userId, "candidate");
      return {
        ok: true,
        deviceKey,
        token,
        user: {
          id: userId,
          fullName,
          email: "",
          role: "candidate",
          emailVerified: false,
          faceAccount: true,
          companyName: "",
          employerStatus: "pending",
        },
      };
    } catch {
      return { ok: false, error: "Could not create account. Try again." };
    }
  }

  const db = await ensureFaceTables();
  const result = db
    .prepare(
      `INSERT INTO users (full_name, email, role, password_hash, password_salt, email_verified, company_name, employer_status, is_face_account)
       VALUES (?, ?, 'candidate', ?, ?, 0, '', 'pending', 1)`,
    )
    .run(fullName, placeholderEmail, password, salt);
  const userId = Number(result.lastInsertRowid);
  await storeDeviceKey(userId, deviceKey, data.publicKey!);
  const token = await createFaceSession(userId, "candidate");
  const row = db.prepare("SELECT * FROM users WHERE id = ?").get(userId) as FaceUserRow;
  return { ok: true, deviceKey, token, user: facePublicUser(row) };
}

/** Turn off face sign-in: revoke this device key, or all keys for the signed-in user. */
export async function faceRevokeHandler(data: {
  deviceKey?: string | undefined;
  token?: string | undefined;
}): Promise<{
  ok: boolean;
  revoked: number;
  error?: string;
}> {
  const { readSessionHandler } = await import("./auth.server");
  const session = await readSessionHandler({ token: data.token });
  if (!session.user) return { ok: false, revoked: 0, error: "Sign in before turning off Face unlock." };
  const revoked = await revokeFaceKeysForUser(String(session.user.id));
  return { ok: true, revoked };
}

/** Status for the settings panel. */
export async function faceStatusHandler(data: { token?: string | undefined } = {}): Promise<{
  ok: boolean;
  error?: string;
  signedIn: boolean;
  faceAccount: boolean;
  activeKeys: number;
  emailMissing?: boolean;
}> {
  let user: AuthUser | null = null;
  try {
    const { readSessionHandler } = await import("./auth.server");
    const session = await readSessionHandler({ token: data.token });
    user = session.user;
  } catch {
    user = null;
  }
  if (!user) {
    return {
      ok: false,
      error: "Not signed in.",
      signedIn: false,
      faceAccount: false,
      activeKeys: 0,
    };
  }
  let activeKeys = 0;
  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      activeKeys = await mongo.collection("face_device_keys").countDocuments({
        userId: String(user.id),
        revokedAt: null,
        expiresAt: { $gt: new Date() },
      });
    } catch {
      // fall through
    }
  }
  const db = await ensureFaceTables();
  const row = db
    .prepare(
      "SELECT COUNT(*) AS c FROM face_device_keys WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ?",
    )
    .get(String(user.id), new Date().toISOString()) as { c: number };
  activeKeys = Math.max(activeKeys, row.c);
  return {
    ok: true,
    signedIn: true,
    faceAccount: Boolean(user.faceAccount),
    activeKeys,
  };
}

/**
 * Add an email and password to a face-only account.
 * This is a password change, so every face device key for the user is revoked.
 */
export async function addEmailPasswordHandler(data: {
  email: string;
  password: string;
  token?: string | undefined;
}): Promise<{ ok: boolean; error?: string; user?: AuthUser }> {
  const email = data.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: "Enter a valid email address." };
  }
  if (data.password.length < 8) {
    return { ok: false, error: "Use a password with at least 8 characters." };
  }
  const { readSessionHandler } = await import("./auth.server");
  const session = await readSessionHandler({ token: data.token });
  if (!session.user) return { ok: false, error: "Your session has expired. Sign in again." };
  const userId = String(session.user.id);

  const { randomBytes, scryptSync } = await import("node:crypto");
  const salt = randomBytes(16).toString("hex");
  const hashed = scryptSync(data.password, salt, 64).toString("hex");

  const db = await ensureFaceTables();
  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      const existing = await mongo.collection("users").findOne({ email });
      if (existing && String(existing["_id"]) !== userId) {
        return { ok: false, error: "An account already exists for this email address." };
      }
      const { ObjectId } = await import("mongodb");
      let objectId: InstanceType<typeof ObjectId> | undefined;
      try {
        objectId = new ObjectId(userId);
      } catch {
        objectId = undefined;
      }
      const doc = objectId
        ? await mongo.collection("users").findOne({ _id: objectId })
        : await mongo.collection("users").findOne({ id: userId });
      if (doc) {
        await mongo.collection("users").updateOne(
          { _id: doc["_id"] },
          {
            $set: {
              email,
              passwordHash: hashed,
              password_hash: hashed,
              passwordSalt: salt,
              password_salt: salt,
              emailVerified: false,
              email_verified: 0,
              faceAccount: false,
              is_face_account: 0,
            },
          },
        );
        await revokeFaceKeysForUser(userId);
        return {
          ok: true,
          user: { ...session.user, email, emailVerified: false, faceAccount: false },
        };
      }
    } catch {
      // fall through to SQLite
    }
  }

  const taken = db
    .prepare("SELECT id FROM users WHERE email = ? AND CAST(id AS TEXT) != ?")
    .get(email, userId) as { id: number } | undefined;
  if (taken) {
    return { ok: false, error: "An account already exists for this email address." };
  }
  const result = db
    .prepare(
      "UPDATE users SET email = ?, password_hash = ?, password_salt = ?, email_verified = 0, is_face_account = 0 WHERE CAST(id AS TEXT) = ?",
    )
    .run(email, hashed, salt, userId);
  if (result.changes === 0) return { ok: false, error: "Account not found." };
  await revokeFaceKeysForUser(userId);
  const row = db.prepare("SELECT * FROM users WHERE CAST(id AS TEXT) = ?").get(userId) as
    FaceUserRow | undefined;
  return {
    ok: true,
    user: row ? facePublicUser(row) : { ...session.user, email, faceAccount: false },
  };
}

/** Delete every key for a user id. Exported for tests and password change. */
export async function deleteFaceKeysForUserForTest(userId: string | number): Promise<number> {
  return revokeFaceKeysForUser(userId);
}
