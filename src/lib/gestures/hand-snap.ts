/**
 * Magnetic snapping for Hand mode.
 *
 * The fingertip estimate is never pixel-exact, so instead of clicking whatever
 * happens to sit under the cursor, the nearest interactive control within a
 * radius is chosen, scored by distance and size. The chosen control is ringed
 * before any click can land. The geometry is shared with gaze snapping; only
 * the visual marker differs.
 */

import {
  GazeSnapResolver,
  collectSnapCandidates,
  distanceToRect,
  pickBestSnap,
  type SnapCandidate,
  type SnapResult,
} from "@/lib/eye-tracking/gaze-snap";

export type HandSnapResult = SnapResult;

/** Marks the control Hand mode ringed. */
export const HAND_SNAP_ATTRIBUTE = "data-hand-snap";
/** Marks Hand mode's own UI so it is never snapped to. */
export const HAND_IGNORE_ATTRIBUTE = "data-hand-ignore";

export const DEFAULT_HAND_SNAP_RADIUS_PX = 70;

export {
  GazeSnapResolver as HandSnapResolver,
  collectSnapCandidates,
  pickBestSnap,
  distanceToRect,
};
export type { SnapCandidate };

/** Applies the visible ring to one element and removes it from the previous. */
export function setSnappedElement(
  element: HTMLElement | null,
  previous: HTMLElement | null,
): HTMLElement | null {
  if (previous && previous !== element) {
    previous.removeAttribute(HAND_SNAP_ATTRIBUTE);
  }
  if (element && !element.hasAttribute(HAND_SNAP_ATTRIBUTE)) {
    element.setAttribute(HAND_SNAP_ATTRIBUTE, "true");
  }
  return element;
}

export function clearSnappedElement(element: HTMLElement | null): void {
  element?.removeAttribute(HAND_SNAP_ATTRIBUTE);
}
