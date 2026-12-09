/**
 * Gaze snapping.
 *
 * A webcam gaze estimate is accurate to a few centimetres, so it regularly
 * lands a little beside a button. Instead of clicking whatever happens to be
 * exactly under the cursor, we pick the best interactive control near it,
 * scored by how close the gaze is and how large the control is. The chosen
 * control is ringed on screen before any blink can activate it.
 *
 * Pure geometry except for `collectSnapCandidates`, which reads the DOM.
 */

import {
  GAZE_IGNORE_ATTRIBUTE,
  GAZE_INTERACTIVE_SELECTOR,
  labelForGazeTarget,
  type GazeTarget,
} from "./gaze-selection";

export type SnapRect = {
  left: number;
  top: number;
  width: number;
  height: number;
};

export type SnapCandidate = SnapRect & {
  element: HTMLElement;
  label: string;
};

export type SnapResult = {
  target: GazeTarget;
  candidate: SnapCandidate;
  /** Distance from the gaze point to the nearest edge of the control, in px. */
  distance: number;
  score: number;
  centerX: number;
  centerY: number;
};

/** Distance from a point to the nearest edge of a rectangle, 0 when inside. */
export function distanceToRect(x: number, y: number, rect: SnapRect): number {
  const dx = Math.max(rect.left - x, 0, x - (rect.left + rect.width));
  const dy = Math.max(rect.top - y, 0, y - (rect.top + rect.height));
  return Math.hypot(dx, dy);
}

/**
 * Score in roughly 0..1, or null when the control is out of reach.
 * Nearer and larger controls win; a control the gaze is already inside beats
 * every control outside it.
 */
export function scoreSnapCandidate(
  x: number,
  y: number,
  candidate: SnapRect,
  radiusPx: number,
): number | null {
  if (radiusPx <= 0) return null;
  const distance = distanceToRect(x, y, candidate);
  if (distance > radiusPx) return null;

  const proximity = distance === 0 ? 1 : 1 - distance / radiusPx;
  const diagonal = Math.hypot(candidate.width, candidate.height);
  // Bigger controls are easier to hit, but large containers must not beat a
  // small control the gaze is sitting on (nesting is removed before this).
  const sizeScore = Math.min(1, diagonal / 240);
  const area = candidate.width * candidate.height;
  // With two candidates containing the point, prefer the tighter one.
  const containmentPenalty = distance === 0 ? Math.min(0.08, area / 4_000_000) : 0;

  return proximity * 0.72 + sizeScore * 0.28 - containmentPenalty;
}

export function pickBestSnap(
  x: number,
  y: number,
  candidates: SnapCandidate[],
  radiusPx: number,
): SnapCandidate | null {
  let best: SnapCandidate | null = null;
  let bestScore = Number.NEGATIVE_INFINITY;
  let bestDistance = Number.POSITIVE_INFINITY;

  for (const candidate of candidates) {
    const score = scoreSnapCandidate(x, y, candidate, radiusPx);
    if (score === null) continue;
    const distance = distanceToRect(x, y, candidate);
    if (
      score > bestScore + 1e-9 ||
      (Math.abs(score - bestScore) <= 1e-9 && distance < bestDistance)
    ) {
      best = candidate;
      bestScore = score;
      bestDistance = distance;
    }
  }

  return best;
}

function isUsable(element: HTMLElement): boolean {
  if (element.closest(`[${GAZE_IGNORE_ATTRIBUTE}]`)) return false;
  if (element.getAttribute("aria-disabled") === "true") return false;
  if (element.hasAttribute("disabled")) return false;
  if (element.hidden) return false;
  return true;
}

/**
 * Every visible, enabled control currently in the viewport. Nested candidates
 * are reduced to the innermost one, so a card never outranks the button inside
 * it.
 */
export function collectSnapCandidates(
  root: ParentNode | null = typeof document !== "undefined" ? document : null,
  viewport?: { width: number; height: number },
): SnapCandidate[] {
  // Gaze Lab is a full-screen measurement surface: while it is open, only its
  // own targets are candidates, so page controls hidden underneath cannot win.
  if (typeof document !== "undefined" && document.documentElement.dataset["gazeLab"] === "true") {
    root = document.querySelector("[data-gaze-lab-root]") ?? root;
  }
  if (!root?.querySelectorAll) return [];
  const width = viewport?.width ?? (typeof window !== "undefined" ? window.innerWidth : 0);
  const height = viewport?.height ?? (typeof window !== "undefined" ? window.innerHeight : 0);
  if (width <= 0 || height <= 0) return [];

  const nodes = Array.from(root.querySelectorAll(GAZE_INTERACTIVE_SELECTOR));
  const candidates: SnapCandidate[] = [];

  for (const node of nodes) {
    const element = node as HTMLElement;
    if (!element || typeof element.getBoundingClientRect !== "function") continue;
    if (!isUsable(element)) continue;

    const rect = element.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) continue;
    if (rect.bottom <= 0 || rect.right <= 0 || rect.top >= height || rect.left >= width) {
      continue;
    }

    candidates.push({
      element,
      label: labelForGazeTarget(element),
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height,
    });
  }

  return candidates.filter(
    (candidate) =>
      !candidates.some((other) => other !== candidate && candidate.element.contains(other.element)),
  );
}

/**
 * Caches the candidate list for a short while. The DOM scan is the expensive
 * part; scoring cached rectangles is cheap enough to run every frame.
 */
export class GazeSnapResolver {
  private candidates: SnapCandidate[] = [];
  private lastScan = Number.NEGATIVE_INFINITY;

  constructor(private rescanMs = 200) {}

  public invalidate(): void {
    this.lastScan = Number.NEGATIVE_INFINITY;
    this.candidates = [];
  }

  public refresh(now: number): void {
    this.candidates = collectSnapCandidates();
    this.lastScan = now;
  }

  /** The cached candidates, rescanned when the cache is stale. */
  public candidatesAt(now: number): SnapCandidate[] {
    if (now - this.lastScan >= this.rescanMs) {
      this.refresh(now);
    }
    return this.candidates;
  }

  public find(x: number, y: number, now: number, radiusPx: number): SnapResult | null {
    if (now - this.lastScan >= this.rescanMs) {
      this.refresh(now);
    }

    const candidate = pickBestSnap(x, y, this.candidates, radiusPx);
    if (!candidate) return null;

    const centerX = candidate.left + candidate.width / 2;
    const centerY = candidate.top + candidate.height / 2;
    return {
      target: { element: candidate.element, label: candidate.label },
      candidate,
      distance: distanceToRect(x, y, candidate),
      score: scoreSnapCandidate(x, y, candidate, radiusPx) ?? 0,
      centerX,
      centerY,
    };
  }
}
