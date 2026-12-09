/**
 * MAGIC-style pointing: gaze chooses the region, head movement refines it.
 *
 * A webcam gaze estimate that is still several degrees off cannot point at a
 * 120 px button, but it can reliably choose which quarter of the screen the
 * user is looking at. Within that region the head's rotation since a baseline
 * is a much finer signal, so it moves the ring the last few centimetres.
 *
 * The same confirmation rules apply: a fixated, high-confidence target is
 * required before anything activates, so head drift can never press a control
 * on its own.
 */

import { headPointingOffset } from "./head-pointing";
import type { HeadPose } from "./head-pose";

export type MagicPointingOptions = {
  /** Radius of the gaze-chosen region, in px. */
  regionRadiusPx?: number;
  /** Pixels per degree of head rotation. */
  pxPerDeg: number;
  /** Extra gain on the head fine adjustment. */
  gain?: number;
};

export type MagicPointingResult = {
  x: number;
  y: number;
  /** How far the head moved the point from the coarse gaze position. */
  fineDx: number;
  fineDy: number;
  regionRadiusPx: number;
};

export const DEFAULT_MAGIC_REGION_PX = 140;

/**
 * Coarse gaze point plus a head offset clamped to a circle around it. Clamping
 * is what keeps the coarse signal in charge: a large head turn can only move
 * the ring within the region, never across the screen.
 */
export function magicPointing(
  coarse: { x: number; y: number },
  headPose: HeadPose | null,
  reference: HeadPose | null,
  options: MagicPointingOptions,
): MagicPointingResult {
  const radius = Math.max(40, options.regionRadiusPx ?? DEFAULT_MAGIC_REGION_PX);
  if (!headPose || !reference) {
    return { x: coarse.x, y: coarse.y, fineDx: 0, fineDy: 0, regionRadiusPx: radius };
  }

  const offset = headPointingOffset(headPose, reference, {
    pxPerDeg: options.pxPerDeg,
    gain: options.gain ?? 1,
  });

  const magnitude = Math.hypot(offset.dx, offset.dy);
  const scale = magnitude > radius ? radius / magnitude : 1;
  const fineDx = offset.dx * scale;
  const fineDy = offset.dy * scale;

  return {
    x: coarse.x + fineDx,
    y: coarse.y + fineDy,
    fineDx,
    fineDy,
    regionRadiusPx: radius,
  };
}

/** The region the head may move within, for drawing the guide ring. */
export function magicRegion(
  coarse: { x: number; y: number },
  radiusPx: number,
): { x: number; y: number; radius: number } {
  return { x: coarse.x, y: coarse.y, radius: Math.max(40, radiusPx) };
}
