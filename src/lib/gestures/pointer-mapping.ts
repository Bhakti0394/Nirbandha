/**
 * Maps an index fingertip from the camera frame to the screen.
 *
 * Two things are easy to get wrong and both are handled here:
 * - The camera preview is mirrored, but MediaPipe coordinates are not, so x is
 *   flipped. Moving the finger right must move the ring right.
 * - The full frame is far too jittery at the edges, so only a central active
 *   box (about 60% of the frame by default, adjustable) maps to the screen.
 *   Points outside the box clamp to the nearest edge instead of flying off.
 */

export type NormalizedPoint = { x: number; y: number };

export type ActiveBox = {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
};

export type ScreenPoint = {
  x: number;
  y: number;
  /** True when the fingertip is inside the active box (not clamped). */
  insideBox: boolean;
};

export const MIN_ACTIVE_BOX_RATIO = 0.3;
export const MAX_ACTIVE_BOX_RATIO = 1;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Central active box, in mirrored normalized camera coordinates. */
export function activeBoxBounds(ratio: number): ActiveBox {
  const size = clamp(ratio, MIN_ACTIVE_BOX_RATIO, MAX_ACTIVE_BOX_RATIO);
  const half = size / 2;
  return {
    minX: 0.5 - half,
    maxX: 0.5 + half,
    minY: 0.5 - half,
    maxY: 0.5 + half,
  };
}

/** MediaPipe x is unmirrored; the screen is mirrored. */
export function mirrorX(x: number): number {
  return 1 - x;
}

/**
 * Fingertip (normalized camera coordinates) to screen pixels.
 * `x` is mirrored first, then the active box is stretched over the viewport.
 */
export function mapToScreen(
  point: NormalizedPoint,
  options: {
    boxRatio?: number;
    viewport: { width: number; height: number };
  },
): ScreenPoint {
  const { width, height } = options.viewport;
  const box = activeBoxBounds(options.boxRatio ?? 0.6);

  // Landmarks can briefly exceed 0..1 at the frame edge.
  const mirrored = clamp(mirrorX(point.x), 0, 1);
  const ny = clamp(point.y, 0, 1);

  const nx = (mirrored - box.minX) / Math.max(1e-6, box.maxX - box.minX);
  const boxY = (ny - box.minY) / Math.max(1e-6, box.maxY - box.minY);

  const insideBox = nx >= 0 && nx <= 1 && boxY >= 0 && boxY <= 1;

  return {
    x: clamp(nx, 0, 1) * width,
    y: clamp(boxY, 0, 1) * height,
    insideBox,
  };
}

/** Midpoint of two fingertips, used for the two-finger scroll anchor. */
export function midpoint(a: NormalizedPoint, b: NormalizedPoint): NormalizedPoint {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}
