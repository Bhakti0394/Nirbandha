/**
 * Top and bottom gaze-scrolling bands.
 *
 * Looking into a thin band at the very top or bottom of the viewport scrolls the
 * page, which gives a hands-free way to move down a long list without a dwell
 * selection on every link. The band is deliberately narrow: the middle of the
 * screen is where controls are, so a normal glance at a control never scrolls.
 *
 * Pure geometry so the behaviour can be tested without a camera.
 */

export type ScrollBandOptions = {
  /** Viewport height in px. */
  viewportHeight: number;
  /** Height of each band in px. */
  bandPx: number;
  /** Pixels scrolled per frame inside a band. */
  stepPx: number;
  /** Ignore the bands for this long after the pointer enters one, in ms. */
  enterDelayMs?: number;
  /**
   * Reach of the gaze pointer above and below the viewport, as a fraction of
   * viewport height (0.1 = 10%). Eye tracking commonality overshoots the screen
   * edges slightly; without this the bottom band can be unreachable.
   */
  overshoot?: number;
};

export type ScrollBandDirection = "up" | "down" | null;

/**
 * Extend the band edges outward by the overshoot, so a gaze that lands a little
 * past the bottom of the screen still counts as "at the bottom".
 */
export function bandEdges(
  viewportHeight: number,
  overshoot = 0,
): { topEdge: number; bottomEdge: number } {
  const reach = Math.max(0, overshoot) * Math.max(0, viewportHeight);
  return {
    topEdge: -reach - Math.abs(reach) * 0,
    bottomEdge: viewportHeight + reach,
  };
}

/** Which band a y coordinate is in, and how deep (0 at the edge, 1 at the seam). */
export function scrollBandAt(
  y: number,
  options: { viewportHeight: number; bandPx: number },
): { direction: ScrollBandDirection; depth: number } {
  const height = Math.max(0, options.viewportHeight);
  const band = Math.max(1, options.bandPx);
  if (height <= 0) return { direction: null, depth: 0 };

  if (y <= band) {
    return { direction: "up", depth: Math.max(0, Math.min(1, 1 - Math.max(0, y) / band)) };
  }
  if (y >= height - band) {
    return {
      direction: "down",
      depth: Math.max(0, Math.min(1, 1 - (height - Math.max(0, y)) / band)),
    };
  }
  return { direction: null, depth: 0 };
}

/**
 * Scroll delta for one frame. Speed ramps with how deep into the band the gaze
 * is, so hovering just inside moves slowly and looking at the very edge moves
 * faster. Zero outside both bands.
 */
export function scrollDelta(
  y: number,
  options: { viewportHeight: number; bandPx: number; stepPx: number },
): number {
  const band = scrollBandAt(y, options);
  if (band.direction === null) return 0;
  const speed = 0.35 + 0.65 * band.depth;
  const step = Math.max(1, options.stepPx) * speed;
  return band.direction === "up" ? -step : step;
}

/**
 * Keeps a dwell or blink selection from firing while the gaze is in a band, so
 * scrolling never also presses whatever happens to be under the cursor.
 */
export function isInScrollBand(
  y: number,
  options: { viewportHeight: number; bandPx: number },
): boolean {
  return scrollBandAt(y, options).direction !== null;
}
