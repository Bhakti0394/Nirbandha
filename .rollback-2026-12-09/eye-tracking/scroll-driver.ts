/**
 * Eased gaze scrolling for the top and bottom bands.
 *
 * The raw band delta jumps from zero to a fixed speed at the band edge, which
 * reads as a lurch. This driver eases the applied speed in over ~300 ms and out
 * over ~200 ms, and is identical for the up and down bands. Speed still scales
 * with how deep into the band the gaze is, because the target delta passed in
 * already does.
 *
 * Pure timing, so it can be tested without a camera or a DOM.
 */

export const SCROLL_EASE_IN_MS = 300;
export const SCROLL_EASE_OUT_MS = 200;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export class ScrollBandDriver {
  private current = 0;
  private lastAt: number | null = null;

  constructor(
    private easeInMs = SCROLL_EASE_IN_MS,
    private easeOutMs = SCROLL_EASE_OUT_MS,
  ) {}

  public get speed(): number {
    return this.current;
  }

  public get isActive(): boolean {
    return Math.abs(this.current) > 0.01;
  }

  public reset(): void {
    this.current = 0;
    this.lastAt = null;
  }

  /**
   * `targetPerFrame` is the scroll delta the band asks for this frame (signed,
   * px). Returns the eased delta to actually apply.
   */
  public update(targetPerFrame: number, now: number): number {
    const dt = this.lastAt === null ? 16 : clamp(now - this.lastAt, 1, 64);
    this.lastAt = now;

    const speedingUp = Math.abs(targetPerFrame) >= Math.abs(this.current);
    // Reaching ~95% of a step takes the configured time.
    const tau = Math.max(1, (speedingUp ? this.easeInMs : this.easeOutMs) / 3);
    const alpha = 1 - Math.exp(-dt / tau);

    this.current += (targetPerFrame - this.current) * alpha;
    if (Math.abs(targetPerFrame) < 0.01 && Math.abs(this.current) < 0.5) {
      this.current = 0;
    }
    if (Math.abs(targetPerFrame - this.current) < 0.05) {
      this.current = targetPerFrame;
    }
    return this.current;
  }
}
