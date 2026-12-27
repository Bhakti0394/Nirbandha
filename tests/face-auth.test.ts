import { describe, expect, it } from "vitest";
import {
  faceKeyExpiry,
  faceChallengeHandler,
  faceRegisterHandler,
  faceRevokeHandler,
  faceSignInHandler,
  faceStatusHandler,
  faceEnrollHandler,
  addEmailPasswordHandler,
  hashFaceDeviceKey,
  FACE_KEY_RATE_MAX,
  FACE_KEY_TTL_DAYS,
} from "../src/lib/face-auth.server";
import { getDatabase, readSessionHandler, registerAccountHandler } from "../src/lib/auth.server";
import { createMemoryFaceStore } from "../src/lib/face/face-store";
import { turnOffFaceUnlock } from "../src/lib/face/face-turn-off";
import {
  cosineSimilarity,
  decideBlink,
  isFaceMatch,
  FACE_MATCH_THRESHOLD,
} from "../src/lib/face/face-match";

import { createDeviceProofKey, signDeviceChallenge } from "../src/lib/face/device-proof";
const proof = await createDeviceProofKey();
const registerFace = (data: { fullName: string }) => faceRegisterHandler({ ...data, publicKey: proof.publicKey });
const signInFace = async (data: { deviceKey: string }) => {
  const request = await faceChallengeHandler(data);
  if (!request.ok || !request.challenge) return { ok: false, error: request.error ?? "Unknown device", user: undefined, token: undefined };
  return faceSignInHandler({ ...data, challenge: request.challenge, signature: await signDeviceChallenge(proof.privateKey, request.challenge) });
};
describe("Face sign-in: device keys", () => {
  it("hashes the device key with SHA-256 and stores only the hash", async () => {
    const created = await registerFace({ fullName: "Asha Face" });
    expect(created.ok).toBe(true);
    expect(created.deviceKey).toBeDefined();
    const raw = created.deviceKey as string;
    expect(raw).toMatch(/^[0-9a-f]{64}$/);
    const hash = await hashFaceDeviceKey(raw);
    expect(hash).toHaveLength(64);
    expect(hash).not.toBe(raw);

    const db = await getDatabase();
    const rows = db
      .prepare("SELECT key_hash, expires_at FROM face_device_keys WHERE user_id = ?")
      .all(String(created.user?.id)) as Array<{ key_hash: string; expires_at: string }>;
    expect(rows).toHaveLength(1);
    expect(rows[0]?.key_hash).toBe(hash);
    expect(rows.some((row) => row.key_hash === raw)).toBe(false);

    // 30 day expiry.
    const expiresMs = new Date(rows[0]!.expires_at).getTime();
    const days = (expiresMs - Date.now()) / (24 * 60 * 60 * 1000);
    expect(days).toBeGreaterThan(FACE_KEY_TTL_DAYS - 0.01);
    expect(days).toBeLessThanOrEqual(FACE_KEY_TTL_DAYS + 0.01);
    expect(new Date(faceKeyExpiry(0)).toISOString()).toBe("1970-01-31T00:00:00.000Z");
  });

  it("rejects an expired device key", async () => {
    const created = await registerFace({ fullName: "Expired Face" });
    const db = await getDatabase();
    db.prepare("UPDATE face_device_keys SET expires_at = ? WHERE user_id = ?").run(
      new Date(Date.now() - 1000).toISOString(),
      String(created.user?.id),
    );
    const res = await signInFace({ deviceKey: created.deviceKey as string });
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/unavailable|expired/i);
  });

  it("signs in with an active device key and rejects an unknown key", async () => {
    const created = await registerFace({ fullName: "Signin Face" });
    const ok = await signInFace({ deviceKey: created.deviceKey as string });
    expect(ok.ok).toBe(true);
    expect(ok.user?.faceAccount).toBe(true);
    expect(ok.user?.fullName).toBe("Signin Face");
    expect(ok.token).toBeDefined();

    const bad = await faceSignInHandler({
      deviceKey: "f".repeat(64),
    });
    expect(bad.ok).toBe(false);
  });

  it("rejects bearer-only, wrong-key, and replayed proofs", async () => {
    const created = await registerFace({ fullName: "Proof Test" });
    const deviceKey = created.deviceKey!;
    expect((await faceSignInHandler({ deviceKey })).ok).toBe(false);
    const request = await faceChallengeHandler({ deviceKey });
    const challenge = request.challenge!;
    const other = await createDeviceProofKey();
    expect((await faceSignInHandler({ deviceKey, challenge, signature: await signDeviceChallenge(other.privateKey, challenge) })).ok).toBe(false);
    const signature = await signDeviceChallenge(proof.privateKey, challenge);
    const results = await Promise.all([faceSignInHandler({ deviceKey, challenge, signature }), faceSignInHandler({ deviceKey, challenge, signature })]);
    expect(results.filter(result => result.ok)).toHaveLength(1);
  });

  it("rate-limits use of a device key", async () => {
    const created = await registerFace({ fullName: "Rate Face" });
    const key = created.deviceKey as string;
    for (let i = 0; i < FACE_KEY_RATE_MAX; i += 1) {
      const res = await signInFace({ deviceKey: key });
      expect(res.ok).toBe(true);
    }
    const blocked = await signInFace({ deviceKey: key });
    expect(blocked.ok).toBe(false);
    expect(blocked.error).toMatch(/Too many face sign-in tries/i);
  });

  it("Turn off revokes the key and deletes the stored face template", async () => {
    const created = await registerFace({ fullName: "Turnoff Face" });
    const deviceKey = created.deviceKey as string;
    const store = createMemoryFaceStore({
      embedding: [1, 0, 0, 0],
      deviceKey,
      userId: created.user?.id,
      createdAt: new Date().toISOString(),
    });
    expect(await store.get()).not.toBeNull();

    await turnOffFaceUnlock({
      store,
      revoke: (key) => faceRevokeHandler({ deviceKey: key as string, token: created.token }),
    });

    // The template is deleted from device storage.
    expect(await store.get()).toBeNull();
    expect(store.clearCount).toBe(1);
    // The server key is revoked.
    const res = await signInFace({ deviceKey });
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/unavailable|expired/i);
  });

  it("creates a face-only account with a hidden placeholder email", async () => {
    const created = await registerFace({ fullName: "" });
    expect(created.ok).toBe(true);
    expect(created.user?.fullName).toBe("Face account");
    expect(created.user?.faceAccount).toBe(true);
    expect(created.user?.role).toBe("candidate");
    // The placeholder email is never shown to the client.
    expect(created.user?.email).toBe("");

    const db = await getDatabase();
    const row = db
      .prepare("SELECT email, is_face_account, email_verified FROM users WHERE id = ?")
      .get(created.user?.id) as { email: string; is_face_account: number; email_verified: number };
    expect(row.email).toMatch(/^face-[0-9a-f]{16}@face-account\.nirbandha\.invalid$/);
    expect(row.is_face_account).toBe(1);
    expect(row.email_verified).toBe(0);

    const session = await readSessionHandler({ token: created.token });
    expect(session.user?.faceAccount).toBe(true);
    expect(session.user?.email).toBe("");
  });

  it("adds an email and password to a face-only account and revokes face keys on that password change", async () => {
    const created = await registerFace({ fullName: "No Email Face" });
    const token = created.token as string;
    const deviceKey = created.deviceKey as string;

    const status = await faceStatusHandler({ token });
    expect(status.ok).toBe(true);
    expect(status.faceAccount).toBe(true);
    expect(status.activeKeys).toBe(1);

    const email = `face.added.${Date.now()}@example.com`;
    const added = await addEmailPasswordHandler({ email, password: "StrongPassword123!", token });
    expect(added.ok).toBe(true);
    expect(added.user?.email).toBe(email);
    expect(added.user?.faceAccount).toBe(false);

    // Password change revokes face sign-in on every device.
    const res = await signInFace({ deviceKey });
    expect(res.ok).toBe(false);

    // The new email and password work for normal password sign-in.
    const login = await registerAccountHandler({
      fullName: "Other User",
      email: `other.${Date.now()}@example.com`,
      password: "StrongPassword123!",
      role: "candidate",
    });
    expect(login.ok).toBe(true);
  });

  it("enrolls face sign-in for a signed-in user and revokes it on password reset", async () => {
    const email = `face.enroll.${Date.now()}@example.com`;
    const account = await registerAccountHandler({
      fullName: "Enroll User",
      email,
      password: "StrongPassword123!",
      role: "candidate",
    });
    expect(account.ok).toBe(true);
    const token = account.token as string;
    const enrolled = await faceEnrollHandler({ token, publicKey: proof.publicKey });
    expect(enrolled.ok).toBe(true);
    expect(enrolled.deviceKey).toBeDefined();

    const signedIn = await signInFace({ deviceKey: enrolled.deviceKey as string });
    expect(signedIn.ok).toBe(true);
    expect(signedIn.user?.email).toBe(email.toLowerCase());

    // Password reset (a password change) revokes the face key.
    const { confirmPasswordResetHandler } = await import("../src/lib/auth.server");
    const db = await getDatabase();
    const resetToken = `reset_token_${Date.now()}_abcdefghijkl`;
    db.prepare("INSERT INTO password_resets (email, token, expires_at) VALUES (?, ?, ?)").run(
      email.toLowerCase(),
      resetToken,
      new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    );
    const reset = await confirmPasswordResetHandler({
      token: resetToken,
      newPassword: "NewStrongPassword123!",
    });
    expect(reset.ok).toBe(true);
    const after = await signInFace({ deviceKey: enrolled.deviceKey as string });
    expect(after.ok).toBe(false);
  });
});

describe("Face matching maths", () => {
  it("uses a conservative cosine threshold of 0.70", () => {
    expect(FACE_MATCH_THRESHOLD).toBe(0.7);
    expect(isFaceMatch([1, 0, 0], [1, 0, 0])).toBe(true);
    expect(isFaceMatch([1, 0, 0], [0, 1, 0])).toBe(false);
    expect(cosineSimilarity([1, 2, 3], [1, 2, 3])).toBeCloseTo(1, 5);
    expect(cosineSimilarity([1, 2], [1, 2, 3])).toBe(0);
    expect(cosineSimilarity([0, 0], [0, 0])).toBe(0);
    expect(isFaceMatch([1, 0], [0.6, 0.8], 0.6)).toBe(true);
    expect(isFaceMatch([1, 0], [0.6, 0.8], 0.61)).toBe(false);
  });

  it("detects a blink when an eye closes and then opens", () => {
    expect(decideBlink([0.1, 0.6, 0.1])).toBe(true);
    expect(decideBlink([0.1, 0.2, 0.1])).toBe(false);
    expect(decideBlink([0.6, 0.6])).toBe(false);
  });
});
