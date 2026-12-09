/**
 * Pinch with hysteresis.
 *
 * The raw thumb-tip to index-tip distance sits right at the threshold while a
 * user pinches, so a single threshold flickers on and off frame by frame. The
 * gate turns the pinch on below the enter distance and only releases it once
 * the fingers are clearly apart again.
 */
export const PINCH_RELEASE_RATIO = 1.45;

export class PinchGate {
  private active = false;

  constructor(public releaseRatio = PINCH_RELEASE_RATIO) {}

  public reset(): void {
    this.active = false;
  }

  public get isActive(): boolean {
    return this.active;
  }

  public update(distance: number, enterThreshold: number): boolean {
    if (!Number.isFinite(distance) || !Number.isFinite(enterThreshold)) {
      this.active = false;
      return false;
    }

    const releaseThreshold = enterThreshold * this.releaseRatio;
    this.active = this.active ? distance < releaseThreshold : distance <= enterThreshold;
    return this.active;
  }
}
