/**
 * Dwell timing for Hand mode.
 *
 * Holding the pointer still on one target fills a ring; when the ring is full
 * the target is clicked once. Moving to another target, moving beyond a small
 * radius, or losing the target resets the timer. A short cooldown after every
 * click stops the next dwell from firing immediately.
 */

export type DwellUpdate = {
  progress: number;
  activate: boolean;
  /** Whether the pointer still counts as resting on the target. */
  resting: boolean;
};

export const DEFAULT_DWELL_COOLDOWN_MS = 700;
/** Small hand tremor inside this radius does not reset the timer. */
export const DEFAULT_DWELL_RADIUS_PX = 18;

export class DwellClicker {
  private key: string | null = null;
  private anchorX = 0;
  private anchorY = 0;
  private startedAt = 0;
  private lastActivation = Number.NEGATIVE_INFINITY;

  constructor(
    private options: {
      dwellMs?: number;
      radiusPx?: number;
      cooldownMs?: number;
    } = {},
  ) {}

  public configure(options: { dwellMs?: number; radiusPx?: number; cooldownMs?: number }): void {
    this.options = { ...this.options, ...options };
  }

  public reset(): void {
    this.key = null;
    this.startedAt = 0;
  }

  public update(
    key: string | null,
    x: number,
    y: number,
    now: number,
    overrides: { dwellMs?: number; radiusPx?: number; cooldownMs?: number } = {},
  ): DwellUpdate {
    const dwellMs = Math.max(150, overrides.dwellMs ?? this.options.dwellMs ?? 800);
    const radiusPx = overrides.radiusPx ?? this.options.radiusPx ?? DEFAULT_DWELL_RADIUS_PX;
    const cooldownMs = overrides.cooldownMs ?? this.options.cooldownMs ?? DEFAULT_DWELL_COOLDOWN_MS;

    if (!key) {
      this.reset();
      return { progress: 0, activate: false, resting: false };
    }

    if (now - this.lastActivation < cooldownMs) {
      this.key = key;
      this.anchorX = x;
      this.anchorY = y;
      this.startedAt = now;
      return { progress: 0, activate: false, resting: false };
    }

    if (this.key !== key) {
      this.key = key;
      this.anchorX = x;
      this.anchorY = y;
      this.startedAt = now;
      return { progress: 0, activate: false, resting: true };
    }

    const drift = Math.hypot(x - this.anchorX, y - this.anchorY);
    if (drift > radiusPx) {
      this.anchorX = x;
      this.anchorY = y;
      this.startedAt = now;
      return { progress: 0, activate: false, resting: true };
    }

    const elapsed = now - this.startedAt;
    if (elapsed >= dwellMs) {
      this.lastActivation = now;
      this.key = null;
      this.startedAt = 0;
      return { progress: 1, activate: true, resting: false };
    }

    return { progress: Math.min(1, elapsed / dwellMs), activate: false, resting: true };
  }
}
