/**
 * The scroll rail: two large gaze targets at the right edge of the screen.
 *
 * The old design scrolled from thin top and bottom bands, which fails for the
 * same reason the pointer failed to reach the bottom: the extreme rows are the
 * least accurate part of a webcam gaze estimate. A rail put at 30% and 70% of
 * the viewport height is inside the well-calibrated middle, each button is at
 * least a quarter of the screen tall, and up and down are exactly symmetric.
 *
 * Pure geometry so the layout and the hit test are testable.
 */

export type RailButtonId = "up" | "down";

export type RailButton = {
  id: RailButtonId;
  label: string;
  left: number;
  top: number;
  width: number;
  height: number;
};

export type ScrollRail = {
  buttons: [RailButton, RailButton];
};

export type RailOptions = {
  /** Width of the rail, at least 56 px of hit area plus padding. */
  widthPx?: number;
  /** Each button is at least this fraction of the viewport height. */
  minHeightFraction?: number;
  /** Gap from the viewport edge. */
  marginPx?: number;
};

export const RAIL_DEFAULT_WIDTH_PX = 120;
export const RAIL_MIN_HEIGHT_FRACTION = 0.25;

/**
 * Buttons are centred at 30% and 70% of the viewport height, so neither depends
 * on reaching an edge. If the viewport is short, the minimum height wins and
 * the buttons stay inside it.
 */
export function scrollRailLayout(
  viewport: { width: number; height: number },
  options: RailOptions = {},
): ScrollRail {
  const width = Math.max(56, options.widthPx ?? RAIL_DEFAULT_WIDTH_PX);
  const margin = Math.max(0, options.marginPx ?? 8);
  const height = Math.max(
    120,
    viewport.height * (options.minHeightFraction ?? RAIL_MIN_HEIGHT_FRACTION),
  );

  const centered = (fraction: number) => {
    const top = viewport.height * fraction - height / 2;
    return Math.max(margin, Math.min(viewport.height - height - margin, top));
  };

  const left = Math.max(margin, viewport.width - width - margin);

  return {
    buttons: [
      {
        id: "up",
        label: "Scroll up",
        left,
        top: centered(0.3),
        width,
        height,
      },
      {
        id: "down",
        label: "Scroll down",
        left,
        top: centered(0.7),
        width,
        height,
      },
    ],
  };
}

/** Which rail button a point is inside, or null. */
export function railButtonAt(x: number, y: number, rail: ScrollRail): RailButtonId | null {
  for (const button of rail.buttons) {
    if (
      x >= button.left &&
      x <= button.left + button.width &&
      y >= button.top &&
      y <= button.top + button.height
    ) {
      return button.id;
    }
  }
  return null;
}

/** Signed scroll delta per frame for a rail button at full speed. */
export function railScrollDelta(id: RailButtonId, stepPx: number): number {
  const step = Math.max(1, stepPx);
  return id === "up" ? -step : step;
}
