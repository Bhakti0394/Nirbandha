/**
 * Gaze fixation lock.
 *
 * The raw gaze estimate always jitters by a few pixels, and no smoothing can
 * make a still eye produce a still estimate. So Eye mode does not draw the
 * filtered point directly: a small state machine decides when the eye has come
 * to rest, and while it is at rest the ring is pinned to the median of the
 * samples that produced the fixation. Jitter can then never move the ring.
 *
 * Detection uses speed, not distance: an eye that drifts slowly is moving; an
 * eye that is held still is locked even if the estimate wobbles around a point.
 * Unlocking needs the gaze to stay clearly outside the fixation for ~250 ms, so
 * a stray sample or a micro-saccade cannot break the lock.
 *
 * Pure code, so the whole state machine is testable without a camera.
 */

export type FixationState = "moving" | "locked";

export type FixationLockOptions = {
  /** How long the gaze must stay slow before it counts as fixated. */
  fixationHoldMs?: number;
  /** How long the gaze must stay away before the lock is released. */
  unlockHoldMs?: number;
  /** Speed at or below which the gaze counts as still, in px/s. */
  maxSpeedPxPerSec?: number;
  /** Distance from the locked point that counts as leaving the fixation. */
  breakDistancePx?: number;
  /** Samples kept for the median, in ms. */
  windowMs?: number;
};

export type FixationOutput = {
  state: FixationState;
  /** Where the ring should be drawn: frozen while locked. */
  x: number;
  y: number;
  /** Median of the samples used for the fixation. */
  fixation: { x: number; y: number };
  speedPxPerSec: number;
  /** How long the current lock has been held, in ms. */
  lockedMs: number;
  /** True on the one update that acquired the lock. */
  justLocked: boolean;
  /** True on the one update that released the lock. */
  justUnlocked: boolean;
};

export const DEFAULT_FIXATION_OPTIONS: Required<FixationLockOptions> = {
  fixationHoldMs: 150,
  unlockHoldMs: 250,
  maxSpeedPxPerSec: 140,
  breakDistancePx: 90,
  windowMs: 300,
};

export function medianOf(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1]! + sorted[mid]!) / 2 : sorted[mid]!;
}

export function medianPoint(points: Array<{ x: number; y: number }>): { x: number; y: number } {
  if (points.length === 0) return { x: 0, y: 0 };
  return {
    x: medianOf(points.map((point) => point.x)),
    y: medianOf(points.map((point) => point.y)),
  };
}

type Sample = { x: number; y: number; t: number };

export class FixationLock {
  private samples: Sample[] = [];
  private state: FixationState = "moving";
  private slowSince: number | null = null;
  private lockedAt = 0;
  private anchor: { x: number; y: number } = { x: 0, y: 0 };
  private outsideSince: number | null = null;
  private options: Required<FixationLockOptions>;

  constructor(options: FixationLockOptions = {}) {
    this.options = { ...DEFAULT_FIXATION_OPTIONS, ...options };
  }

  public configure(options: FixationLockOptions): void {
    this.options = { ...this.options, ...options };
  }

  public get fixationState(): FixationState {
    return this.state;
  }

  public reset(): void {
    this.samples = [];
    this.state = "moving";
    this.slowSince = null;
    this.lockedAt = 0;
    this.outsideSince = null;
  }

  public update(x: number, y: number, now: number): FixationOutput {
    const { fixationHoldMs, unlockHoldMs, maxSpeedPxPerSec, breakDistancePx, windowMs } =
      this.options;

    this.samples.push({ x, y, t: now });
    while (this.samples.length > 0 && now - this.samples[0]!.t > windowMs) {
      this.samples.shift();
    }

    // Speed over roughly 90 ms of history: long enough to ignore a single
    // noisy frame, short enough that a real saccade is caught immediately.
    const reference = this.samples.find((sample) => now - sample.t >= 90) ?? this.samples[0]!;
    const dt = now - reference.t;
    const speed = dt > 0 ? (Math.hypot(x - reference.x, y - reference.y) / dt) * 1000 : 0;

    let justLocked = false;
    let justUnlocked = false;

    if (this.state === "moving") {
      if (speed <= maxSpeedPxPerSec) {
        if (this.slowSince === null) this.slowSince = now;
        if (now - this.slowSince >= fixationHoldMs) {
          this.anchor = medianPoint(this.samples);
          this.state = "locked";
          this.lockedAt = now;
          this.outsideSince = null;
          justLocked = true;
        }
      } else {
        this.slowSince = null;
      }
    } else {
      const distance = Math.hypot(x - this.anchor.x, y - this.anchor.y);
      const left = distance > breakDistancePx || speed > maxSpeedPxPerSec * 1.8;
      if (left) {
        if (this.outsideSince === null) this.outsideSince = now;
        if (now - this.outsideSince >= unlockHoldMs) {
          this.state = "moving";
          this.slowSince = null;
          this.outsideSince = null;
          justUnlocked = true;
        }
      } else {
        this.outsideSince = null;
      }
    }

    return {
      state: this.state,
      x: this.state === "locked" ? this.anchor.x : x,
      y: this.state === "locked" ? this.anchor.y : y,
      fixation: { ...this.anchor },
      speedPxPerSec: Math.round(speed),
      lockedMs: this.state === "locked" ? Math.round(now - this.lockedAt) : 0,
      justLocked,
      justUnlocked,
    };
  }
}
