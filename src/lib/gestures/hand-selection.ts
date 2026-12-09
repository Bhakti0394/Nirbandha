import type { PreferredHand } from "./types";

/**
 * MediaPipe reports handedness assuming a mirrored (selfie) image. The raw
 * camera frames we feed it are not flipped — only the preview is — so the
 * reported label is the opposite of the user's physical hand.
 */
export function userHandFromMediaPipe(label: string | null | undefined): PreferredHand | null {
  const normalized = (label ?? "").trim().toLowerCase();
  if (normalized === "left") return "right";
  if (normalized === "right") return "left";
  return null;
}

/**
 * Returns the index of the detected hand that matches `preferred`.
 *
 * When only one hand is in frame it is used regardless of the preference, so a
 * one-handed user is never locked out by the left/right setting.
 */
export function pickHandIndex(
  handednessLabels: Array<string | null | undefined>,
  preferred: PreferredHand,
): number {
  if (handednessLabels.length === 0) return -1;

  const index = handednessLabels.findIndex((label) => userHandFromMediaPipe(label) === preferred);
  if (index !== -1) return index;

  return handednessLabels.length === 1 ? 0 : -1;
}
