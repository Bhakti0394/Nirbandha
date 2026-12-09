/**
 * Smoothing for the gaze cursor.
 *
 * A One Euro filter keeps the cursor steady while the eye rests on a control
 * and follows quickly during a saccade: the cutoff frequency rises with the
 * estimated speed, so slow tremor is averaged out but a fast look is not
 * smeared across the screen.
 *
 * The fixation deadzone sits after the filter. While the eye holds still, the
 * output is pinned to the fixation anchor so sub-degree tremor cannot make the
 * cursor wander across a button boundary; as soon as the gaze leaves the small
 * radius the anchor is dropped and the cursor follows without added lag.
 */

export type OneEuroOptions = {
  /** Cutoff at rest, in Hz. Lower = steadier but laggier. */
  minCutoff?: number;
  /** How strongly speed raises the cutoff. Higher = less lag on saccades. */
  beta?: number;
  /** Cutoff for the derivative estimate, in Hz. */
  dCutoff?: number;
};

export type OneEuroPoint = { x: number; y: number };

const DEFAULTS: Required<OneEuroOptions> = {
  minCutoff: 1.2,
  beta: 0.05,
  dCutoff: 1,
};

export class OneEuroFilter {
  private minCutoff: number;
  private beta: number;
  private dCutoff: number;

  private xPrev: number | null = null;
  private dxPrev = 0;
  private tPrev: number | null = null;

  constructor(options: OneEuroOptions = {}) {
    this.minCutoff = options.minCutoff ?? DEFAULTS.minCutoff;
    this.beta = options.beta ?? DEFAULTS.beta;
    this.dCutoff = options.dCutoff ?? DEFAULTS.dCutoff;
  }

  public configure(options: OneEuroOptions): void {
    if (options.minCutoff !== undefined) this.minCutoff = options.minCutoff;
    if (options.beta !== undefined) this.beta = options.beta;
    if (options.dCutoff !== undefined) this.dCutoff = options.dCutoff;
  }

  public get value(): number | null {
    return this.xPrev;
  }

  public filter(value: number, timestampMs: number): number {
    if (this.tPrev === null || this.xPrev === null) {
      this.xPrev = value;
      this.tPrev = timestampMs;
      this.dxPrev = 0;
      return value;
    }

    // Timestamps can repeat at 60 Hz or arrive out of order after a tab resume.
    const dt = Math.max(0.001, (timestampMs - this.tPrev) / 1000);
    this.tPrev = Math.max(this.tPrev, timestampMs);

    const dx = (value - this.xPrev) / dt;
    const aD = alpha(this.dCutoff, dt);
    const dxHat = aD * dx + (1 - aD) * this.dxPrev;
    this.dxPrev = dxHat;

    const cutoff = this.minCutoff + this.beta * Math.abs(dxHat);
    const a = alpha(cutoff, dt);
    const filtered = a * value + (1 - a) * this.xPrev;
    this.xPrev = filtered;
    return filtered;
  }

  public reset(value?: number): void {
    this.xPrev = value ?? null;
    this.dxPrev = 0;
    this.tPrev = null;
  }
}

function alpha(cutoff: number, dt: number): number {
  const tau = 1 / (2 * Math.PI * Math.max(0.0001, cutoff));
  return 1 / (1 + tau / dt);
}

/** Two independent One Euro filters, for the x and y of one cursor. */
export class OneEuroPointFilter {
  private fx: OneEuroFilter;
  private fy: OneEuroFilter;

  constructor(options: OneEuroOptions = {}) {
    this.fx = new OneEuroFilter(options);
    this.fy = new OneEuroFilter(options);
  }

  public configure(options: OneEuroOptions): void {
    this.fx.configure(options);
    this.fy.configure(options);
  }

  public filter(x: number, y: number, timestampMs: number): OneEuroPoint {
    return { x: this.fx.filter(x, timestampMs), y: this.fy.filter(y, timestampMs) };
  }

  public reset(position?: OneEuroPoint): void {
    this.fx.reset(position?.x);
    this.fy.reset(position?.y);
  }
}

/**
 * Median pre-filter.
 *
 * A single bad landmark frame produces a spike that a One Euro filter would
 * smear over several frames. Taking the median of the last few samples first
 * removes the spike before the smoothing filter sees it, which is what keeps
 * the ring still during a fixation.
 */
export class MedianPointFilter {
  private buffer: OneEuroPoint[] = [];

  constructor(private size = 5) {}

  public filter(x: number, y: number): OneEuroPoint {
    this.buffer.push({ x, y });
    if (this.buffer.length > this.size) this.buffer.shift();
    const xs = this.buffer.map((point) => point.x).sort((a, b) => a - b);
    const ys = this.buffer.map((point) => point.y).sort((a, b) => a - b);
    const mid = Math.floor(this.buffer.length / 2);
    const median = (values: number[]) =>
      values.length % 2 === 0 ? (values[mid - 1]! + values[mid]!) / 2 : values[mid]!;
    return { x: median(xs), y: median(ys) };
  }

  public reset(): void {
    this.buffer = [];
  }
}

export type FixationResult = OneEuroPoint & {
  /** True while the output is held on the fixation anchor. */
  fixating: boolean;
};

/**
 * Suppresses micro-tremor during a fixation. Movement inside `radiusPx` of the
 * anchor does not move the output; anything outside re-anchors immediately so a
 * real look is never delayed.
 */
export class FixationDeadzone {
  private anchor: OneEuroPoint | null = null;
  private radius: number;

  constructor(radiusPx = 7) {
    this.radius = Math.max(0, radiusPx);
  }

  public setRadius(radiusPx: number): void {
    this.radius = Math.max(0, radiusPx);
  }

  public get radiusPx(): number {
    return this.radius;
  }

  public update(x: number, y: number): FixationResult {
    if (!this.anchor || !Number.isFinite(this.anchor.x) || !Number.isFinite(this.anchor.y)) {
      this.anchor = { x, y };
      return { x, y, fixating: false };
    }

    const distance = Math.hypot(x - this.anchor.x, y - this.anchor.y);
    if (distance <= this.radius) {
      return { x: this.anchor.x, y: this.anchor.y, fixating: true };
    }

    this.anchor = { x, y };
    return { x, y, fixating: false };
  }

  public reset(position?: OneEuroPoint): void {
    this.anchor = position ? { x: position.x, y: position.y } : null;
  }
}
