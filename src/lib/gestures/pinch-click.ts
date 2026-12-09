import { PinchGate } from "./pinch-gate";

/**
 * Optional pinch click.
 *
 * The pinch is hysteretic (a firm pinched pose cannot flicker), and the cursor
 * is frozen the moment the pinch starts. Releasing pinches less than
 * `MIN_PINCH_MS` later is treated as noise; a real pinch clicks at the frozen
 * point, never at wherever the finger has drifted to. No depth-based click
 * exists: webcam depth is far too noisy to be a button.
 */

export const MIN_PINCH_MS = 120;
export const PINCH_CLICK_COOLDOWN_MS = 650;

export type PinchClickUpdate = {
  /** Fingers are pinched right now. */
  active: boolean;
  /** Pinch just started: freeze the cursor here. */
  started: boolean;
  /** Pinch was released and counts as a click at `point`. */
  clicked: boolean;
  /** Thumb-tip to index-tip distance, normalized. */
  distance: number;
  /** Where the click happened, when `clicked`. */
  point: { x: number; y: number } | null;
  /** Held time so far, in ms. */
  heldMs: number;
};

export class PinchClickDetector {
  private gate: PinchGate;
  private frozen: { x: number; y: number } | null = null;
  private startedAt = 0;
  private lastClickAt = Number.NEGATIVE_INFINITY;

  constructor(releaseRatio?: number) {
    this.gate = new PinchGate(releaseRatio);
  }

  public reset(): void {
    this.gate.reset();
    this.frozen = null;
    this.startedAt = 0;
  }

  /**
   * `cursor` is the current smoothed pointer position, used as the frozen
   * click point when the pinch begins.
   */
  public update(
    distance: number,
    now: number,
    options: {
      enterThreshold: number;
      cursor: { x: number; y: number };
      cooldownMs?: number;
    },
  ): PinchClickUpdate {
    const wasActive = this.gate.isActive;
    const active = this.gate.update(distance, options.enterThreshold);
    const cooldownMs = options.cooldownMs ?? PINCH_CLICK_COOLDOWN_MS;

    if (active && !wasActive) {
      this.frozen = { x: options.cursor.x, y: options.cursor.y };
      this.startedAt = now;
      return {
        active: true,
        started: true,
        clicked: false,
        distance,
        point: null,
        heldMs: 0,
      };
    }

    if (!active && wasActive) {
      const held = now - this.startedAt;
      const point = this.frozen;
      this.frozen = null;
      this.startedAt = 0;
      const clicked =
        Boolean(point) && held >= MIN_PINCH_MS && now - this.lastClickAt >= cooldownMs;
      if (clicked) this.lastClickAt = now;
      return {
        active: false,
        started: false,
        clicked,
        distance,
        point: clicked ? point : null,
        heldMs: held,
      };
    }

    return {
      active,
      started: false,
      clicked: false,
      distance,
      point: null,
      heldMs: active ? now - this.startedAt : 0,
    };
  }

  public get isActive(): boolean {
    return this.gate.isActive;
  }

  public get frozenPoint(): { x: number; y: number } | null {
    return this.frozen ? { ...this.frozen } : null;
  }
}
