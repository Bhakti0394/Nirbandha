/**
 * Sticky gaze snapping.
 *
 * A fixation that lands near a control locks onto it. Once locked, the control
 * is kept while the gaze is anywhere inside its expanded bounds (the control's
 * rectangle grown by `holdRadiusPx`). A neighbouring control cannot steal the
 * lock no matter how well it scores: that is the hysteresis that stops the
 * highlight flickering between adjacent buttons.
 *
 * The lock is only released after the gaze has been clearly outside those
 * bounds for `releaseMs`, so a brief glance away does not cancel the target
 * mid-dwell.
 *
 * Pure geometry except for the candidate rectangles, which the caller refreshes
 * from the DOM every frame.
 */

import {
  distanceToRect,
  pickBestSnap,
  scoreSnapCandidate,
  type SnapCandidate,
  type SnapResult,
} from "./gaze-snap";

export type StickySnapOptions = {
  /** A fixation within this distance of a control may lock onto it. */
  acquireRadiusPx: number;
  /** Expanded bounds: the lock survives this far outside the control. */
  holdRadiusPx?: number;
  /** How long the gaze must stay outside the expanded bounds to unlock. */
  releaseMs?: number;
};

export const DEFAULT_STICKY_SNAP: Required<StickySnapOptions> = {
  acquireRadiusPx: 100,
  holdRadiusPx: 90,
  releaseMs: 250,
};

function toResult(candidate: SnapCandidate, x: number, y: number, radiusPx: number): SnapResult {
  return {
    target: { element: candidate.element, label: candidate.label },
    candidate,
    distance: distanceToRect(x, y, candidate),
    score: scoreSnapCandidate(x, y, candidate, radiusPx) ?? 0,
    centerX: candidate.left + candidate.width / 2,
    centerY: candidate.top + candidate.height / 2,
  };
}

export class StickySnapLock {
  private held: SnapCandidate | null = null;
  private outsideSince: number | null = null;

  public get element(): HTMLElement | null {
    return this.held?.element ?? null;
  }

  public get label(): string | null {
    return this.held?.label ?? null;
  }

  public reset(): void {
    this.held = null;
    this.outsideSince = null;
  }

  public update(
    x: number,
    y: number,
    now: number,
    candidates: SnapCandidate[],
    options: StickySnapOptions,
  ): SnapResult | null {
    const acquireRadiusPx = options.acquireRadiusPx;
    const holdRadiusPx = options.holdRadiusPx ?? DEFAULT_STICKY_SNAP.holdRadiusPx;
    const releaseMs = options.releaseMs ?? DEFAULT_STICKY_SNAP.releaseMs;

    if (this.held) {
      const current = candidates.find((candidate) => candidate.element === this.held!.element);
      if (current) {
        this.held = current;
        const distance = distanceToRect(x, y, current);
        if (distance <= holdRadiusPx) {
          this.outsideSince = null;
          return toResult(current, x, y, acquireRadiusPx);
        }
        if (this.outsideSince === null) this.outsideSince = now;
        if (now - this.outsideSince < releaseMs) {
          // Still inside the release window: hold the control, so a glance at
          // the gap between two buttons cannot retarget mid-selection.
          return toResult(current, x, y, acquireRadiusPx);
        }
      }
      // The control vanished (scrolled away, re-rendered) or the gaze really
      // left it. Drop the lock and look for a new target below.
      this.held = null;
      this.outsideSince = null;
    }

    const best = pickBestSnap(x, y, candidates, acquireRadiusPx);
    if (!best) return null;
    this.held = best;
    return toResult(best, x, y, acquireRadiusPx);
  }
}
