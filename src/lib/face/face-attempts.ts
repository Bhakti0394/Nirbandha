import { readAttempts, LOCKOUT_MS, type AttemptState } from "./face-capture";
import { getFaceStore, type FaceStore, type FaceTemplate } from "./face-store";

const LEGACY_KEY = "nirbandha:face-attempts";
const empty = (): AttemptState => ({ failures: 0, until: 0 });
type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** Local retry state belongs to a particular enrollment, not every user of a browser. */
export function faceAttemptKey(template: Pick<FaceTemplate, "userId" | "createdAt">) {
  return LEGACY_KEY + ":" + encodeURIComponent(String(template.userId)) + ":" + encodeURIComponent(template.createdAt);
}
export function readDeviceAttempts(storage: StorageLike, template: FaceTemplate, now: number): AttemptState {
  const key = faceAttemptKey(template);
  const scoped = storage.getItem(key);
  if (scoped !== null) return readAttempts(scoped, now);
  const legacy = readAttempts(storage.getItem(LEGACY_KEY), now);
  // A newly enrolled key must not inherit a pause from an older face enrollment.
  const createdAt = Date.parse(template.createdAt);
  const state = legacy.until && createdAt > legacy.until - LOCKOUT_MS ? empty() : legacy;
  storage.setItem(key, JSON.stringify(state));
  storage.removeItem(LEGACY_KEY);
  return state;
}
export function writeDeviceAttempts(storage: StorageLike, template: FaceTemplate, state: AttemptState) {
  storage.setItem(faceAttemptKey(template), JSON.stringify(state));
  storage.removeItem(LEGACY_KEY);
}
export function lockoutMessage(until: number, now: number) {
  const minutes = Math.max(1, Math.ceil((until - now) / 60_000));
  return "Face unlock is temporarily paused. Try again in " + minutes + (minutes === 1 ? " minute" : " minutes") + ", or sign in with email.";
}
/** Called only after a successful server-authenticated password sign-in. Never resets another account's enrollment. */
export async function clearFaceAttemptsForAccount(userId: string | number, store?: FaceStore, storage?: StorageLike) {
  try {
    const template = await (store ?? getFaceStore()).get();
    if (!template || template.userId == null || String(template.userId) !== String(userId)) return false;
    writeDeviceAttempts(storage ?? localStorage, template, empty());
    return true;
  } catch { return false; }
}
