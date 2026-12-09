import type { HandPose, Landmark } from "./types";

/**
 * Pose detection for Hand mode.
 *
 * Only four poses are recognised:
 * - point: index extended, other fingers curled — moves the cursor.
 * - pinch: thumb tip near index tip — optional click.
 * - two_finger: index and middle extended and separated — scrolls.
 * - fist: every finger curled — clutch, pauses control.
 *
 * A single reliability rule matters more than clever heuristics: a finger
 * counts as extended only when its tip is clearly further from the wrist than
 * its middle joint. That survives hands at an angle and different hand sizes.
 */

export const PINCH_DISTANCE_THRESHOLD = 0.06;
export const TWO_FINGER_MIN_GAP = 0.025;
export const TWO_FINGER_MAX_GAP = 0.22;

export function distance2D(a: Landmark, b: Landmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function thumbIndexDistance(landmarks: Landmark[]): number {
  if (!landmarks || landmarks.length < 21) return Number.POSITIVE_INFINITY;
  return distance2D(landmarks[4]!, landmarks[8]!);
}

export function isFingerExtended(
  landmarks: Landmark[],
  tipIdx: number,
  pipIdx: number,
  mcpIdx: number,
): boolean {
  const wrist = landmarks[0];
  const tip = landmarks[tipIdx];
  const pip = landmarks[pipIdx];
  const mcp = landmarks[mcpIdx];
  if (!wrist || !tip || !pip || !mcp) return false;

  const tipToWrist = distance2D(tip, wrist);
  const pipToWrist = distance2D(pip, wrist);
  const tipToMcp = distance2D(tip, mcp);
  const pipToMcp = distance2D(pip, mcp);

  return tipToWrist > pipToWrist * 1.1 && tipToMcp > pipToMcp * 1.15;
}

export type FingerState = {
  thumb: boolean;
  index: boolean;
  middle: boolean;
  ring: boolean;
  pinky: boolean;
};

export function readFingers(landmarks: Landmark[]): FingerState | null {
  if (!landmarks || landmarks.length < 21) return null;
  return {
    thumb: isFingerExtended(landmarks, 4, 2, 1),
    index: isFingerExtended(landmarks, 8, 6, 5),
    middle: isFingerExtended(landmarks, 12, 10, 9),
    ring: isFingerExtended(landmarks, 16, 14, 13),
    pinky: isFingerExtended(landmarks, 20, 18, 17),
  };
}

/**
 * Classifies the frame. `pinchActive` comes from the hysteretic pinch gate so
 * the pose does not flicker between "pinch" and "point" while pinching.
 */
export function classifyHandPose(
  landmarks: Landmark[],
  options: { pinchActive?: boolean } = {},
): HandPose {
  const fingers = readFingers(landmarks);
  if (!fingers) return "none";

  const pinching = options.pinchActive ?? thumbIndexDistance(landmarks) <= PINCH_DISTANCE_THRESHOLD;
  if (pinching) return "pinch";

  const curled = !fingers.index && !fingers.middle && !fingers.ring && !fingers.pinky;
  if (curled) return "fist";

  const indexTip = landmarks[8]!;
  const middleTip = landmarks[12]!;
  const gap = distance2D(indexTip, middleTip);

  if (
    fingers.index &&
    fingers.middle &&
    !fingers.ring &&
    !fingers.pinky &&
    gap >= TWO_FINGER_MIN_GAP &&
    gap <= TWO_FINGER_MAX_GAP
  ) {
    return "two_finger";
  }

  // Pointing stays available while the index is up, even if the thumb drifts
  // out or a lazy ring finger half-opens.
  if (fingers.index && !fingers.middle && !fingers.ring && !fingers.pinky) {
    return "point";
  }

  if (fingers.index) return "point";

  return "none";
}

/** True for the clutch pose that pauses control. */
export function isClutchPose(pose: HandPose): boolean {
  return pose === "fist";
}
