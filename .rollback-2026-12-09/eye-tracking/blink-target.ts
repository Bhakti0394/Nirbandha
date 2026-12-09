/**
 * The control a deliberate blink will activate.
 *
 * A blink is a click on the control that was locked when the eyelids began to
 * close. Nothing that happens during the blink can retarget it: the gaze is
 * frozen while the eyes are shut, and a blink that began on blank space must
 * not click whatever the cursor drifted over. The captured target is dropped as
 * soon as the eyes open, so the next blink captures afresh.
 *
 * Pure code so the rule can be unit tested.
 */

export class BlinkTargetCapture {
  private captured: HTMLElement | null = null;
  private wasClosed = false;

  public get target(): HTMLElement | null {
    return this.captured;
  }

  /**
   * `lockedElement` is the control that is locked at this instant, or null when
   * the eyes are not locked on a control.
   */
  public update(closed: boolean, lockedElement: HTMLElement | null): void {
    if (closed && !this.wasClosed) {
      this.captured = lockedElement;
    }
    if (!closed) {
      this.captured = null;
    }
    this.wasClosed = closed;
  }

  public reset(): void {
    this.captured = null;
    this.wasClosed = false;
  }
}
