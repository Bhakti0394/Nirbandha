/**
 * Deliberate-blink detection for Eye mode.
 *
 * A blink is only accepted when BOTH eyes close. A single-eye wink leaves one
 * eyelid open, so `min(left, right)` stays low and nothing fires.
 *
 * Looking down narrows the visible eyelid aperture and raises the face model's
 * blink score on its own. That used to read as a blink and freeze the pointer
 * whenever the user looked at the bottom of the screen. The score is corrected
 * for the downward look before it is judged, and a downward look alone can
 * never report a closure.
 *
 * The threshold is relative to a per-user baseline of this user's open-eye
 * score, learnt slowly while the eyes are open, so a face that rests at 0.15 or
 * at 0.02 is treated the same.
 *
 * Pure code, testable without a camera.
 */

export type EyelidInput = {
  blinkLeft: number;
  blinkRight: number;
  lookDownLeft?: number;
  lookDownRight?: number;
};

export type EyelidUpdate = {
  /** Both eyes are closed, by hysteresis, after downward compensation. */
  closed: boolean;
  /** 0..1 closure strength, used by BlinkGate. */
  strength: number;
  /** 1 = wide open, 0 = fully closed. */
  openness: number;
  /** True when the eyes are aimed down, so a narrow aperture is expected. */
  lookingDown: boolean;
  /** Per-eye corrected scores, for the debug overlay. */
  left: number;
  right: number;
  /** This user's resting open-eye score. */
  baseline: number;
};

export const BLINK_ENTER_THRESHOLD = 0.55;
export const BLINK_RELEASE_THRESHOLD = 0.32;
/** How much of the downward look's blink-score rise is eyelid narrowing. */
export const LOOK_DOWN_COMPENSATION = 0.34;
/** Above this downward look the aperture is narrow enough to matter. */
export const LOOK_DOWN_THRESHOLD = 0.45;
/** A downward look must still show a genuinely closed eye to count as a blink. */
const LOOK_DOWN_MIN_STRENGTH = 0.6;

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

export class EyelidClosureDetector {
  private baseline = 0.08;
  private baselineReady = false;
  private closed = false;

  public get isClosed(): boolean {
    return this.closed;
  }

  public reset(): void {
    this.closed = false;
  }

  public resetBaseline(): void {
    this.baseline = 0.08;
    this.baselineReady = false;
    this.closed = false;
  }

  public update(input: EyelidInput): EyelidUpdate {
    const downAmount = clamp01(((input.lookDownLeft ?? 0) + (input.lookDownRight ?? 0)) / 2);
    const lookingDown = downAmount >= LOOK_DOWN_THRESHOLD;
    const compensation = LOOK_DOWN_COMPENSATION * downAmount;

    const left = clamp01((input.blinkLeft - compensation) / 1);
    const right = clamp01((input.blinkRight - compensation) / 1);
    // Both eyes, not the average: a wink must not read as a blink.
    const raw = Math.min(left, right);

    if (!this.baselineReady) {
      this.baseline = raw;
      this.baselineReady = true;
    } else if (!this.closed) {
      // Slow adaptation, and only toward a low value, so a held blink cannot
      // teach the detector that closed eyes are the neutral state.
      const target = Math.min(raw, this.baseline + 0.05);
      this.baseline = clamp01(this.baseline * 0.985 + target * 0.015);
    }
    this.baseline = Math.min(0.3, this.baseline);

    const span = Math.max(0.2, 1 - this.baseline);
    const strength = clamp01((raw - this.baseline) / span);

    if (!this.closed) {
      if (strength >= BLINK_ENTER_THRESHOLD) this.closed = true;
    } else if (strength <= BLINK_RELEASE_THRESHOLD) {
      this.closed = false;
    }

    // Looking down narrows the aperture; without a clearly stronger closure it
    // must not count as a blink or freeze the ring.
    const confirmed = this.closed && (strength >= LOOK_DOWN_MIN_STRENGTH || !lookingDown);

    return {
      closed: confirmed,
      strength,
      openness: 1 - strength,
      lookingDown,
      left,
      right,
      baseline: this.baseline,
    };
  }
}

/** Effective eyelid openness used by the debug overlay and pointer freeze. */
export function blinkIsDownwardOnly(update: EyelidUpdate): boolean {
  return update.lookingDown && update.strength < LOOK_DOWN_MIN_STRENGTH;
}
