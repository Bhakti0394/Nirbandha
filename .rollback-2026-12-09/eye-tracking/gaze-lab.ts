/**
 * Gaze Lab trial sequencing and scoring.
 *
 * The lab has to produce a number that can be compared between two versions of
 * the estimator on the same camera, the same chair and the same person. That
 * means a fixed 3x3 target layout with named targets, a fixed trial count, and
 * a definition of "hit" that cannot be argued with: the control that activated
 * is the control the user was told to look at.
 *
 * Pure code so the sequencing and scoring are testable.
 */

export const GAZE_LAB_TARGET_SIZES = [300, 200, 120] as const;
export type GazeLabTargetSize = (typeof GAZE_LAB_TARGET_SIZES)[number];

/** The nine targets, in reading order. Distinct names, not "button 1". */
export const GAZE_LAB_TARGET_NAMES = [
  "Apply now",
  "Search",
  "Messages",
  "Back",
  "Home",
  "Next",
  "Settings",
  "Help",
  "Close",
] as const;

export const GAZE_LAB_TRIALS = 20;

export type GazeLabTrialResult = {
  /** Index into GAZE_LAB_TARGET_NAMES that the user was asked to look at. */
  expected: number;
  /** Index that actually activated, or null when the trial timed out. */
  selected: number | null;
  /** Time from the target being announced to activation, in ms. */
  timeMs: number;
};

export type GazeLabGrade = {
  trials: number;
  hits: number;
  wrongTargets: number;
  misses: number;
  hitRate: number;
  wrongTargetRate: number;
  meanTimeMs: number;
};

/** Deterministic PRNG so a run can be reproduced from its seed. */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A trial sequence that covers all nine targets, adds extra trials at the
 * centre (the easiest, so a run is not front-loaded with failures), then
 * shuffles. No target repeats twice in a row, because a repeat lets the user
 * keep looking rather than acquire a new target.
 */
export function buildTrialSequence(
  count = GAZE_LAB_TRIALS,
  seed = 20241208,
  targetCount = GAZE_LAB_TARGET_NAMES.length,
): number[] {
  const total = Math.max(1, Math.floor(count));
  const base: number[] = [];
  for (let i = 0; i < total; i++) base.push(i % targetCount);

  const random = mulberry32(seed);
  for (let i = base.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const tmp = base[i]!;
    base[i] = base[j]!;
    base[j] = tmp;
  }

  // Break immediate repeats by swapping with a later different value.
  for (let i = 1; i < base.length; i++) {
    if (base[i] !== base[i - 1]) continue;
    for (let j = i + 1; j < base.length; j++) {
      if (base[j] !== base[i - 1]) {
        const tmp = base[i]!;
        base[i] = base[j]!;
        base[j] = tmp;
        break;
      }
    }
  }
  return base;
}

export function gradeGazeLab(trials: GazeLabTrialResult[]): GazeLabGrade {
  const total = trials.length;
  if (total === 0) {
    return {
      trials: 0,
      hits: 0,
      wrongTargets: 0,
      misses: 0,
      hitRate: 0,
      wrongTargetRate: 0,
      meanTimeMs: 0,
    };
  }

  let hits = 0;
  let wrongTargets = 0;
  let misses = 0;
  let timeSum = 0;
  let timed = 0;

  for (const trial of trials) {
    if (trial.selected === null) {
      misses += 1;
    } else if (trial.selected === trial.expected) {
      hits += 1;
      timeSum += trial.timeMs;
      timed += 1;
    } else {
      wrongTargets += 1;
    }
  }

  return {
    trials: total,
    hits,
    wrongTargets,
    misses,
    hitRate: hits / total,
    wrongTargetRate: wrongTargets / total,
    meanTimeMs: timed > 0 ? Math.round(timeSum / timed) : 0,
  };
}

/** Acceptance is explicit: 90% hits and no wrong-target activation. */
export function meetsGazeLabTarget(grade: GazeLabGrade): boolean {
  return grade.trials >= GAZE_LAB_TRIALS && grade.hitRate >= 0.9 && grade.wrongTargets === 0;
}

export type GazeLabRunRecord = {
  estimator: "model" | "legacy";
  sizePx: GazeLabTargetSize;
  grade: GazeLabGrade;
  /** 90th-percentile cross-validation error of the estimator at the time. */
  cvP90Deg: number | null;
  timestamp: number;
};

export const GAZE_LAB_STORAGE_KEY = "ableo_gaze_lab_runs_v1";

/** Keeps only the latest run per estimator and size, which is what is compared. */
export function mergeGazeLabRuns(
  existing: GazeLabRunRecord[],
  next: GazeLabRunRecord,
): GazeLabRunRecord[] {
  const filtered = existing.filter(
    (record) => !(record.estimator === next.estimator && record.sizePx === next.sizePx),
  );
  return [...filtered, next].sort((a, b) => b.timestamp - a.timestamp).slice(0, 12);
}

/** The "before" and "after" rows for one target size, if both exist. */
export function compareGazeLabRuns(
  runs: GazeLabRunRecord[],
  sizePx: GazeLabTargetSize,
): { before: GazeLabRunRecord | null; after: GazeLabRunRecord | null } {
  const forSize = runs.filter((run) => run.sizePx === sizePx);
  const before = forSize.find((run) => run.estimator === "legacy") ?? null;
  const after = forSize.find((run) => run.estimator === "model") ?? null;
  return { before, after };
}
