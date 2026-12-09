/**
 * Fixed calibration and validation plan for Eye mode.
 *
 * Calibration always uses a 3x3 grid (9 targets) because that is the smallest
 * set that can fit the bi-quadratic gaze surface. The outer row and column sit
 * about 5% from the screen edges: the previous 12% margin left the bottom edge
 * uncalibrated, so the pointer had to extrapolate to reach it.
 *
 * Validation always uses separate targets that are not calibration targets, so
 * the error it reports is genuine held-out pointing error rather than fit
 * residual. A bottom-edge point is included because the bottom of the screen is
 * where extrapolation problems show up first.
 *
 * Kept free of React and MediaPipe so the plan can be unit tested.
 */

export type CalibrationTarget = {
  /** X position as a fraction of the viewport width. */
  fx: number;
  /** Y position as a fraction of the viewport height. */
  fy: number;
  label: string;
};

/** Screen margin for the outer calibration targets, as a fraction. */
export const CALIBRATION_EDGE_MARGIN = 0.05;

/** 3x3 grid: the minimum for a full bi-quadratic surface fit. */
export const CALIBRATION_POINTS: readonly CalibrationTarget[] = [
  { fx: 0.05, fy: 0.05, label: "Top-left" },
  { fx: 0.5, fy: 0.05, label: "Top-centre" },
  { fx: 0.95, fy: 0.05, label: "Top-right" },
  { fx: 0.05, fy: 0.5, label: "Middle-left" },
  { fx: 0.5, fy: 0.5, label: "Screen centre" },
  { fx: 0.95, fy: 0.5, label: "Middle-right" },
  { fx: 0.05, fy: 0.95, label: "Bottom-left" },
  { fx: 0.5, fy: 0.95, label: "Bottom-centre" },
  { fx: 0.95, fy: 0.95, label: "Bottom-right" },
] as const;

/**
 * Held-out validation targets. None of these is a calibration target, so the
 * measured error is real pointing error. The bottom-edge point is the one that
 * reveals an unreachable bottom band.
 */
export const VALIDATION_POINTS: readonly CalibrationTarget[] = [
  { fx: 0.3, fy: 0.3, label: "Upper-left test" },
  { fx: 0.7, fy: 0.3, label: "Upper-right test" },
  { fx: 0.3, fy: 0.7, label: "Lower-left test" },
  { fx: 0.7, fy: 0.7, label: "Lower-right test" },
  { fx: 0.5, fy: 0.66, label: "Lower-centre test" },
  { fx: 0.25, fy: 0.95, label: "Bottom-edge test" },
] as const;

export const CALIBRATION_POINT_COUNT = CALIBRATION_POINTS.length;
export const VALIDATION_POINT_COUNT = VALIDATION_POINTS.length;

/**
 * The continuous follow-the-dot stage.
 *
 * Nine discrete dots cannot describe the whole screen, and they produce nine
 * samples — far too few to fit a 15-feature estimator or to measure its error.
 * After the grid, a dot travels a Lissajous path over the full viewport for
 * ~24 s. At camera rate that is 600+ frames; after discarding blinks and
 * saccades the estimator needs at least 300. The path deliberately reaches the
 * extreme top and bottom rows, which is where a compressed vertical gain shows
 * up.
 */
export const FOLLOW_STAGE_MS = 24_000;

export type FollowPathPoint = { fx: number; fy: number; x: number; y: number };

/**
 * Position of the follow dot at `progress` in 0..1. Two frequencies that do not
 * divide each other keep the path from repeating and make it cover the corners
 * as well as the edges.
 */
export function followPathPoint(
  progress: number,
  viewport: { width: number; height: number },
  edgeMargin = CALIBRATION_EDGE_MARGIN,
): FollowPathPoint {
  const t = Math.max(0, Math.min(1, progress));
  const halfX = 0.5 - edgeMargin;
  const halfY = 0.5 - edgeMargin;
  const fx = 0.5 + halfX * Math.sin(2 * Math.PI * (2 * t) + Math.PI / 5);
  const fy = 0.5 + halfY * Math.sin(2 * Math.PI * (3 * t));
  return {
    fx: Math.max(edgeMargin, Math.min(1 - edgeMargin, fx)),
    fy: Math.max(edgeMargin, Math.min(1 - edgeMargin, fy)),
    x: fx * viewport.width,
    y: fy * viewport.height,
  };
}

/**
 * A frame is usable only if the eyes were open and the gaze did not jump. The
 * threshold is a speed, not a distance, so a slow drift across the screen is
 * kept while a saccade back to the dot is rejected.
 */
export function isCleanCalibrationFrame(input: {
  blinking: boolean;
  openness: number;
  previous: { x: number; y: number; at: number } | null;
  current: { x: number; y: number; at: number };
  maxSpeedPxPerSec?: number;
}): boolean {
  if (input.blinking) return false;
  if (input.openness < 0.45) return false;
  if (!input.previous) return true;
  const dt = Math.max(1, input.current.at - input.previous.at);
  const speed =
    (Math.hypot(input.current.x - input.previous.x, input.current.y - input.previous.y) / dt) *
    1000;
  return speed <= (input.maxSpeedPxPerSec ?? 1400);
}

/** The one calibration mode Eye mode offers. */
export const EYE_CALIBRATION_MODE = "9-point" as const;

/** Below this many clean frames the estimator is not fitted. */
export const MIN_FOLLOW_SAMPLES = 300;

/** True when two targets are effectively the same screen position. */
export function sameTarget(a: CalibrationTarget, b: CalibrationTarget, tolerance = 0.001): boolean {
  return Math.abs(a.fx - b.fx) <= tolerance && Math.abs(a.fy - b.fy) <= tolerance;
}
