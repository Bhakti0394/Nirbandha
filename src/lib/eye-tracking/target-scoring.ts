/**
 * Confidence-aware gaze selection.
 *
 * Snapping to the nearest control is the wrong objective. A gaze estimate is a
 * probability cloud, not a point: what matters is how likely each control is
 * given the measured error. So every visible control is scored with
 *
 *     score = prior × exp(−d² / (2σ²))
 *
 * where d is the distance from the fixation to the control's rectangle (zero
 * inside it) and σ is the measured error sigma from calibration. The prior
 * weights size and visibility, because a large control is a bigger target for
 * the same angular error.
 *
 * Confidence is the top score divided by the sum of all scores. If it is high
 * and the runner-up is clearly behind, the target is confirmed. Otherwise the
 * gaze is ambiguous and must be disambiguated with large chips — never guessed.
 *
 * Pure geometry so the probabilities and the chip fallback are testable.
 */

import { distanceToRect, type SnapCandidate } from "./gaze-snap";

export type Rect = { left: number; top: number; width: number; height: number };

export type ScoredTarget = {
  candidate: SnapCandidate;
  /** Distance from the fixation to the control rectangle, in px. */
  distance: number;
  prior: number;
  score: number;
  /** 0..1 share of the total probability mass. */
  confidence: number;
};

export type ChipTarget = {
  candidate: SnapCandidate;
  left: number;
  top: number;
  width: number;
  height: number;
  label: string;
};

export type SelectionMode = "none" | "confirmed" | "chips";

export type SelectionDecision = {
  mode: SelectionMode;
  confidence: number;
  separated: boolean;
  top: ScoredTarget | null;
  ranked: ScoredTarget[];
  chips: ChipTarget[];
  element: HTMLElement | null;
  label: string | null;
};

export type ScoringOptions = {
  /** Measured 1-sigma gaze error, in px. Never treated as below 20 px. */
  sigmaPx: number;
  viewport: { width: number; height: number };
  /** Reach: controls further than this from the fixation are not candidates. */
  maxDistancePx?: number;
  /** Confidence needed for a direct confirmation. */
  confirmConfidence?: number;
  /** How far ahead of the runner-up the top target must be. */
  separationRatio?: number;
  maxChips?: number;
  /**
   * False when the page must never show a choice panel: the control under the
   * gaze is confirmed directly. Defaults to true for the chip fallback.
   */
  allowChips?: boolean;
};

export const DEFAULT_CONFIRM_CONFIDENCE = 0.7;
export const DEFAULT_SEPARATION_RATIO = 1.6;
export const CHIP_MIN_SIZE_PX = 120;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * 1 when the whole control is on screen, falling to 0 as it leaves. A control
 * half off the bottom of the screen is a much worse target than the same
 * control in the middle, and this is where that is encoded.
 */
export function visibilityFactor(rect: Rect, viewport: { width: number; height: number }): number {
  if (rect.width <= 0 || rect.height <= 0) return 0;
  const visibleW = Math.max(
    0,
    Math.min(rect.left + rect.width, viewport.width) - Math.max(rect.left, 0),
  );
  const visibleH = Math.max(
    0,
    Math.min(rect.top + rect.height, viewport.height) - Math.max(rect.top, 0),
  );
  return clamp((visibleW * visibleH) / (rect.width * rect.height), 0, 1);
}

/**
 * Prior weight: size grows the target, visibility keeps off-screen controls
 * from winning. Bounded so a huge container cannot drown out a small button
 * the gaze is sitting on.
 */
export function targetPrior(rect: Rect, viewport: { width: number; height: number }): number {
  const diagonal = Math.hypot(rect.width, rect.height);
  const size = clamp(0.55 + 0.45 * Math.min(1, diagonal / 260), 0.55, 1);
  const visibility = 0.35 + 0.65 * visibilityFactor(rect, viewport);
  return clamp(size * visibility, 0.2, 1);
}

/** Probability-weighted score for one control. */
export function scoreCandidate(
  x: number,
  y: number,
  candidate: SnapCandidate,
  options: { sigmaPx: number; viewport: { width: number; height: number } },
): ScoredTarget {
  const sigma = Math.max(20, options.sigmaPx);
  const distance = distanceToRect(x, y, candidate);
  const prior = targetPrior(candidate, options.viewport);
  const score = prior * Math.exp(-(distance * distance) / (2 * sigma * sigma));
  return { candidate, distance, prior, score, confidence: 0 };
}

/** All candidates, scored and normalised into a probability distribution. */
export function scoreTargets(
  x: number,
  y: number,
  candidates: SnapCandidate[],
  options: ScoringOptions,
): ScoredTarget[] {
  const maxDistance = options.maxDistancePx ?? Math.max(180, options.sigmaPx * 3.2);
  const scored = candidates
    .map((candidate) => scoreCandidate(x, y, candidate, options))
    .filter((entry) => entry.distance <= maxDistance)
    .sort((a, b) => b.score - a.score);

  const total = scored.reduce((sum, entry) => sum + entry.score, 0);
  if (total <= 0) return scored;
  return scored.map((entry) => ({ ...entry, confidence: entry.score / total }));
}

/**
 * Lays out disambiguation chips near the fixation. Each chip is at least
 * 120 px, and centres are spaced further apart than sigma, so the same noise
 * that caused the ambiguity cannot make two chips overlap.
 */
export function layoutChips(
  x: number,
  y: number,
  ranked: ScoredTarget[],
  viewport: { width: number; height: number },
  options: { sigmaPx: number; maxChips?: number },
): ChipTarget[] {
  const maxChips = options.maxChips ?? 6;
  const chosen = ranked.slice(0, Math.min(6, maxChips));
  if (chosen.length === 0) return [];

  const sigma = Math.max(20, options.sigmaPx);
  const margin = 12;
  const gap = Math.max(16, sigma * 0.25);
  const columns = chosen.length <= 2 ? 1 : 2;
  const rows = Math.ceil(chosen.length / columns);

  const chipWidth = clamp(Math.max(CHIP_MIN_SIZE_PX, sigma * 1.4), CHIP_MIN_SIZE_PX, 320);
  const chipHeight = CHIP_MIN_SIZE_PX;
  const totalWidth = columns * chipWidth + (columns - 1) * gap;
  const totalHeight = rows * chipHeight + (rows - 1) * gap;

  // Anchor below the fixation when it is in the top half, above it otherwise,
  // then keep the whole panel inside the viewport.
  const preferredTop = y < viewport.height / 2 ? y + 80 : y - 80 - totalHeight;
  const left = clamp(
    x - totalWidth / 2,
    margin,
    Math.max(margin, viewport.width - totalWidth - margin),
  );
  const top = clamp(preferredTop, margin, Math.max(margin, viewport.height - totalHeight - margin));

  return chosen.map((entry, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    return {
      candidate: entry.candidate,
      left: left + column * (chipWidth + gap),
      top: top + row * (chipHeight + gap),
      width: chipWidth,
      height: chipHeight,
      label: entry.candidate.label,
    };
  });
}

/** The chip under a gaze point, if any. */
export function chipAt(x: number, y: number, chips: ChipTarget[]): ChipTarget | null {
  for (const chip of chips) {
    if (
      x >= chip.left &&
      x <= chip.left + chip.width &&
      y >= chip.top &&
      y <= chip.top + chip.height
    ) {
      return chip;
    }
  }
  return null;
}

/**
 * One selection decision for a fixation point.
 *
 * - confirmed: confidence ≥ 0.7 and the top target is clearly ahead.
 * - chips: the gaze is ambiguous or weak, so up to six large disambiguation
 *   chips are offered. The user looks at the one they want; nothing activates
 *   on a low-confidence guess.
 * - none: nothing is in reach.
 */
export function decideSelection(
  x: number,
  y: number,
  candidates: SnapCandidate[],
  options: ScoringOptions,
): SelectionDecision {
  const ranked = scoreTargets(x, y, candidates, options);
  const top = ranked[0] ?? null;
  const runnerUp = ranked[1] ?? null;
  const confirmConfidence = options.confirmConfidence ?? DEFAULT_CONFIRM_CONFIDENCE;
  const separationRatio = options.separationRatio ?? DEFAULT_SEPARATION_RATIO;

  const separated =
    !runnerUp ||
    runnerUp.score <= 0 ||
    top!.score / Math.max(1e-9, runnerUp.score) >= separationRatio;
  const confidence = top?.confidence ?? 0;

  if (top && confidence >= confirmConfidence && separated) {
    return {
      mode: "confirmed",
      confidence,
      separated: true,
      top,
      ranked,
      chips: [],
      element: top.candidate.element,
      label: top.candidate.label,
    };
  }

  // No choice panel: activate the control the gaze is on. The ring is drawn on
  // that control, and the dwell fill is the user's confirmation, so there is
  // nothing to choose between. A gaze that is far from every control still
  // does nothing, so a weak estimate never becomes a click.
  if (options.allowChips === false) {
    const reachPx = Math.max(24, Math.min(72, options.sigmaPx));
    if (top && top.distance <= reachPx) {
      return {
        mode: "confirmed",
        confidence,
        separated,
        top,
        ranked,
        chips: [],
        element: top.candidate.element,
        label: top.candidate.label,
      };
    }
    return {
      mode: "none",
      confidence,
      separated,
      top: null,
      ranked,
      chips: [],
      element: null,
      label: null,
    };
  }

  // Ambiguous or weak: offer disambiguation chips instead of guessing. The
  // chips are laid out around the fixation and spaced further apart than sigma,
  // so the same noise that caused the ambiguity cannot make two of them overlap.
  const chips = layoutChips(x, y, ranked, options.viewport, {
    sigmaPx: options.sigmaPx,
    maxChips: options.maxChips ?? 6,
  });
  if (chips.length > 0) {
    const hit = chipAt(x, y, chips);
    return {
      mode: "chips",
      confidence,
      separated,
      top,
      ranked,
      chips,
      element: hit?.candidate.element ?? null,
      label: hit?.label ?? null,
    };
  }

  return {
    mode: "none",
    confidence,
    separated,
    top,
    ranked,
    chips: [],
    element: null,
    label: null,
  };
}

export type SelectionState = {
  decision: SelectionDecision;
  /** The element currently confirmed, held through brief noise. */
  held: ScoredTarget | null;
  mode: SelectionMode;
  label: string | null;
  chips: ChipTarget[];
  chip: ChipTarget | null;
};

/**
 * Adds hysteresis on top of the per-frame decision.
 *
 * A confirmed target is kept while it is still a candidate and the gaze is
 * inside its expanded bounds, even if a neighbouring control momentarily scores
 * higher. It is released only after the gaze leaves for `releaseMs`, or when
 * its own probability collapses — so the highlight cannot flicker between two
 * adjacent buttons, and it cannot silently jump to a different one.
 */
export class SelectionController {
  private held: ScoredTarget | null = null;
  private outsideSince: number | null = null;

  constructor(
    private holdRadiusPx = 90,
    private releaseMs = 250,
    private collapseConfidence = 0.4,
    /** False turns off the choice panel: the gaze target is used directly. */
    private allowChips = true,
  ) {}

  public reset(): void {
    this.held = null;
    this.outsideSince = null;
  }

  public get heldLabel(): string | null {
    return this.held?.candidate.label ?? null;
  }

  public update(
    x: number,
    y: number,
    candidates: SnapCandidate[],
    now: number,
    options: ScoringOptions,
  ): SelectionState {
    const decision = decideSelection(x, y, candidates, {
      ...options,
      allowChips: this.allowChips,
    });

    if (this.held) {
      const stillThere = candidates.find(
        (candidate) => candidate.element === this.held!.candidate.element,
      );
      // Confidence must be the normalised share, not the raw score, or the
      // hold test compares a 0..1 prior against the collapse threshold.
      const refreshed = decision.ranked.find(
        (entry) => entry.candidate.element === this.held!.candidate.element,
      );
      if (stillThere && refreshed) {
        const distance = distanceToRect(x, y, stillThere);
        if (distance <= this.holdRadiusPx && refreshed.confidence >= this.collapseConfidence) {
          this.held = refreshed;
          this.outsideSince = null;
          return {
            decision: {
              mode: "confirmed",
              confidence: refreshed.confidence,
              separated: true,
              top: refreshed,
              ranked: decision.ranked,
              chips: [],
              element: stillThere.element,
              label: stillThere.label,
            },
            held: refreshed,
            mode: "confirmed",
            label: stillThere.label,
            chips: [],
            chip: null,
          };
        }
        if (this.outsideSince === null) this.outsideSince = now;
        if (now - this.outsideSince < this.releaseMs) {
          return {
            decision: {
              mode: "confirmed",
              confidence: refreshed.confidence,
              separated: true,
              top: refreshed,
              ranked: decision.ranked,
              chips: [],
              element: stillThere.element,
              label: stillThere.label,
            },
            held: refreshed,
            mode: "confirmed",
            label: stillThere.label,
            chips: [],
            chip: null,
          };
        }
      }
      this.held = null;
      this.outsideSince = null;
    }

    if (decision.mode === "confirmed" && decision.top) {
      this.held = decision.top;
      return {
        decision,
        held: decision.top,
        mode: "confirmed",
        label: decision.label,
        chips: [],
        chip: null,
      };
    }

    if (decision.mode === "chips") {
      const chip = chipAt(x, y, decision.chips);
      return {
        decision,
        held: null,
        mode: "chips",
        label: chip?.label ?? null,
        chips: decision.chips,
        chip,
      };
    }

    return {
      decision,
      held: null,
      mode: "none",
      label: null,
      chips: [],
      chip: null,
    };
  }
}
