/**
 * Optional head pointing.
 *
 * Some users cannot hold their eyes still, but can turn their head. When head
 * pointing is enabled the pointer is driven by the head pose instead of the
 * iris, using the same degrees-of-rotation to pixels conversion as gaze
 * compensation.
 *
 * Only the *change* in pose since the last recenter is used, so a user does not
 * need to sit in a particular posture. Like the degree read-out elsewhere, the
 * conversion assumes a typical screen and viewing distance; it is a pointing
 * gain, not a measurement of how far the head actually moved.
 */

export type HeadPointingPose = { yaw: number; pitch: number };

export type HeadPointingOptions = {
  /** Pixels per degree of head rotation at gain 1. */
  pxPerDeg: number;
  /** Multiplies the head movement so a small nod covers more of the screen. */
  gain?: number;
  /** Rotation beyond this many degrees is deliberately ignored. */
  maxDeg?: number;
};

export type HeadPointingOffset = { dx: number; dy: number };

export const DEFAULT_HEAD_POINTING_GAIN = 2.4;
export const MAX_HEAD_POINTING_DEG = 28;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Offset in pixels from the recenter position for a head pose. Returns a zero
 * offset when either pose is missing or not finite, so a bad matrix can never
 * throw the pointer across the screen.
 */
export function headPointingOffset(
  pose: HeadPointingPose | null,
  reference: HeadPointingPose | null,
  options: HeadPointingOptions,
): HeadPointingOffset {
  if (!pose || !reference) return { dx: 0, dy: 0 };
  if (
    !Number.isFinite(pose.yaw + pose.pitch + reference.yaw + reference.pitch) ||
    !Number.isFinite(options.pxPerDeg)
  ) {
    return { dx: 0, dy: 0 };
  }

  const gain = options.gain ?? DEFAULT_HEAD_POINTING_GAIN;
  const maxDeg = options.maxDeg ?? MAX_HEAD_POINTING_DEG;
  const yaw = clamp(pose.yaw - reference.yaw, -maxDeg, maxDeg);
  const pitch = clamp(pose.pitch - reference.pitch, -maxDeg, maxDeg);

  return {
    dx: yaw * options.pxPerDeg * gain,
    dy: pitch * options.pxPerDeg * gain,
  };
}

/** Short status line for the debug overlay. */
export function headPointingLabel(
  pose: HeadPointingPose | null,
  reference: HeadPointingPose | null,
): string {
  if (!pose) return "head pointing: no pose";
  if (!reference) return "head pointing: recenter to set neutral";
  return `head pointing: yaw ${Math.round(pose.yaw - reference.yaw)}° pitch ${Math.round(
    pose.pitch - reference.pitch,
  )}°`;
}
