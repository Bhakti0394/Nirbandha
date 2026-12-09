/**
 * Feature-based gaze estimator.
 *
 * The shipped pipeline maps a hand-tuned fusion of iris, blendshape and nose
 * offsets through a bi-quadratic surface. That is a reasonable model, but its
 * feature weights and its features' scales are never measured, so a bad axis
 * gain shows up as "the pointer will not reach the bottom" with no number to
 * argue with.
 *
 * This estimator is the measurable version:
 *
 *   1. Every frame is described by a fixed feature vector: both eyes' iris
 *      position relative to their corners and lids, the four eyeLook*
 *      blendshapes, both blink scores, and head rotation plus translation.
 *   2. Features are standardised (zero mean, unit variance) so no feature can
 *      dominate merely because it is measured in bigger numbers.
 *   3. A ridge regression is fitted per axis (x target and y target).
 *   4. The ridge strength and the model degree (linear vs degree-2) are chosen
 *      by leave-one-out cross-validation, using the exact LOO shortcut from the
 *      hat matrix rather than a single held-out split.
 *   5. The fitted axis output is rescaled by the calibration range, so the
 *      vertical axis can span the full screen even when ridge shrinkage pulls
 *      the predictions toward the mean.
 *   6. The LOO residual spread per axis is stored as sigmaX/sigmaY in pixels,
 *      and the 90th-percentile error is reported in degrees.
 *
 * Pure maths + landmark geometry: no React, no MediaPipe, no DOM.
 */

import type { HeadPose } from "./head-pose";

export type EstimatorLandmark = { x: number; y: number; z?: number };
export type EstimatorBlendshape = { categoryName: string; score: number };

/**
 * Feature order. Changing this invalidates every stored model, so it is
 * versioned in the model object.
 */
export const GAZE_FEATURE_NAMES = [
  "irisLeftX",
  "irisLeftY",
  "irisRightX",
  "irisRightY",
  "lookUp",
  "lookDown",
  "lookIn",
  "lookOut",
  "blink",
  "headYaw",
  "headPitch",
  "headRoll",
  "headTx",
  "headTy",
  "headTz",
] as const;

export const GAZE_FEATURE_COUNT = GAZE_FEATURE_NAMES.length;

/** A calibration frame: what the model saw, and where the target was. */
export type GazeFitSample = {
  features: number[];
  targetX: number;
  targetY: number;
};

/** Ridge strengths tried by cross-validation. */
export const RIDGE_LAMBDAS = [0.01, 0.1, 1, 10, 100] as const;

/** Degree-2 needs enough points to constrain its extra terms. */
export const MIN_SAMPLES_FOR_QUADRATIC = 60;

/** Below this many frames the estimator is not fitted at all. */
export const MIN_SAMPLES_FOR_MODEL = 40;

/**
 * Per-axis affine correction. Ridge shrinkage compresses a prediction range
 * toward the mean, so the predicted extent is mapped onto the extent the
 * calibration targets actually covered. Mapping it to 0..1 instead would
 * stretch a 5%..95% grid to the screen and add a fixed bias to every point.
 */
export type AxisRange = {
  predLo: number;
  predHi: number;
  targetLo: number;
  targetHi: number;
};

export type GazeModel = {
  version: 2;
  featureNames: readonly string[];
  featureCount: number;
  degree: 1 | 2;
  lambda: number;
  mean: number[];
  std: number[];
  /** coeffs[0] is the intercept, then one coefficient per design column. */
  coeffsX: number[];
  coeffsY: number[];
  rangeX: AxisRange;
  rangeY: AxisRange;
  /** LOO residual spread per axis, in screen pixels. */
  sigmaX: number;
  sigmaY: number;
  /** LOO mean and 90th percentile error, in pixels and degrees. */
  cvMeanPx: number;
  cvP90Px: number;
  cvMeanDeg: number;
  cvP90Deg: number;
  samples: number;
  timestamp: number;
};

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1]! + sorted[mid]!) / 2 : sorted[mid]!;
}

/**
 * The 90th percentile, linearly interpolated. Used instead of the max so one
 * stray frame cannot turn the reported accuracy into noise.
 */
export function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const position = clamp(p, 0, 1) * (sorted.length - 1);
  const low = Math.floor(position);
  const high = Math.ceil(position);
  if (low === high) return sorted[low]!;
  const fraction = position - low;
  return sorted[low]! * (1 - fraction) + sorted[high]! * fraction;
}

// ---------------------------------------------------------------------------
// Landmark features
// ---------------------------------------------------------------------------

function eyeGeometry(
  landmarks: EstimatorLandmark[],
  irisIndex: number,
  outerIndex: number,
  innerIndex: number,
  upperIndex: number,
  lowerIndex: number,
): { x: number; y: number } | null {
  const iris = landmarks[irisIndex];
  const outer = landmarks[outerIndex];
  const inner = landmarks[innerIndex];
  const upper = landmarks[upperIndex];
  const lower = landmarks[lowerIndex];
  if (!iris || !outer || !inner || !upper || !lower) return null;

  const midX = (outer.x + inner.x) / 2;
  const midY = (outer.y + inner.y) / 2;
  const eyeWidth = Math.max(0.004, Math.hypot(inner.x - outer.x, inner.y - outer.y));
  const eyeHeight = Math.max(0.002, Math.hypot(upper.x - lower.x, upper.y - lower.y));
  return { x: (iris.x - midX) / eyeWidth, y: (iris.y - midY) / eyeHeight };
}

/**
 * The fixed feature vector for one frame, or null when the landmarks are not
 * available in a usable form. Missing head pose contributes zeros, and a
 * missing blendshape contributes zero, so the vector always has the same shape.
 */
export function extractGazeFeatures(
  landmarks: EstimatorLandmark[] | null | undefined,
  blendshapes: EstimatorBlendshape[] = [],
  headPose: HeadPose | null = null,
): number[] | null {
  if (!landmarks || landmarks.length === 0) return null;

  // Iris features need the 478-point model; the rest still works without it.
  const left = landmarks.length >= 478 ? eyeGeometry(landmarks, 468, 33, 133, 159, 145) : null;
  const right = landmarks.length >= 478 ? eyeGeometry(landmarks, 473, 362, 263, 386, 374) : null;

  const scores: Record<string, number> = {};
  for (const item of blendshapes) scores[item.categoryName] = item.score;

  const avg = (a?: number, b?: number) => ((a ?? 0) + (b ?? 0)) / 2;

  const features = [
    left?.x ?? 0,
    left?.y ?? 0,
    right?.x ?? 0,
    right?.y ?? 0,
    avg(scores["eyeLookUpLeft"], scores["eyeLookUpRight"]),
    avg(scores["eyeLookDownLeft"], scores["eyeLookDownRight"]),
    avg(scores["eyeLookInLeft"], scores["eyeLookInRight"]),
    avg(scores["eyeLookOutLeft"], scores["eyeLookOutRight"]),
    avg(scores["eyeBlinkLeft"], scores["eyeBlinkRight"]),
    headPose?.yaw ?? 0,
    headPose?.pitch ?? 0,
    headPose?.roll ?? 0,
    headPose?.tx ?? 0,
    headPose?.ty ?? 0,
    headPose?.tz ?? 0,
  ];

  if (features.some((value) => !Number.isFinite(value))) return null;
  return features;
}

// ---------------------------------------------------------------------------
// Linear algebra
// ---------------------------------------------------------------------------

/** Solves M x = b by Gaussian elimination with partial pivoting. */
export function solveLinearSystem(M: number[][], b: number[]): number[] | null {
  const n = b.length;
  const A = M.map((row) => [...row]);
  const x = [...b];

  for (let i = 0; i < n; i++) {
    let pivotRow = i;
    let pivotValue = Math.abs(A[i]![i]!);
    for (let row = i + 1; row < n; row++) {
      const value = Math.abs(A[row]![i]!);
      if (value > pivotValue) {
        pivotValue = value;
        pivotRow = row;
      }
    }
    if (pivotValue < 1e-12) return null;

    if (pivotRow !== i) {
      const tmpRow = A[i]!;
      A[i] = A[pivotRow]!;
      A[pivotRow] = tmpRow;
      const tmpB = x[i]!;
      x[i] = x[pivotRow]!;
      x[pivotRow] = tmpB;
    }

    const pivot = A[i]![i]!;
    for (let row = i + 1; row < n; row++) {
      const factor = A[row]![i]! / pivot;
      for (let col = i; col < n; col++) {
        A[row]![col]! -= factor * A[i]![col]!;
      }
      x[row]! -= factor * x[i]!;
    }
  }

  const result = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = x[i]!;
    for (let col = i + 1; col < n; col++) sum -= A[i]![col]! * result[col]!;
    result[i] = sum / A[i]![i]!;
  }
  return result;
}

/** Gauss-Jordan inverse, or null for a singular matrix. */
export function invertMatrix(M: number[][]): number[][] | null {
  const n = M.length;
  const A = M.map((row, index) => [
    ...row,
    ...Array.from({ length: n }, (_, col) => (col === index ? 1 : 0)),
  ]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let pivotValue = Math.abs(A[col]![col]!);
    for (let row = col + 1; row < n; row++) {
      const value = Math.abs(A[row]![col]!);
      if (value > pivotValue) {
        pivotValue = value;
        pivotRow = row;
      }
    }
    if (pivotValue < 1e-12) return null;

    if (pivotRow !== col) {
      const tmp = A[col]!;
      A[col] = A[pivotRow]!;
      A[pivotRow] = tmp;
    }

    const pivot = A[col]![col]!;
    for (let index = 0; index < 2 * n; index++) A[col]![index]! /= pivot;

    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = A[row]![col]!;
      if (factor === 0) continue;
      for (let index = 0; index < 2 * n; index++) {
        A[row]![index]! -= factor * A[col]![index]!;
      }
    }
  }

  return A.map((row) => row.slice(n));
}

function dot(a: number[], b: number[]): number {
  let sum = 0;
  const length = Math.min(a.length, b.length);
  for (let i = 0; i < length; i++) sum += a[i]! * b[i]!;
  return sum;
}

function matrixVector(M: number[][], v: number[]): number[] {
  return M.map((row) => dot(row, v));
}

// ---------------------------------------------------------------------------
// Standardisation and design matrix
// ---------------------------------------------------------------------------

export function featureStats(rows: number[][]): { mean: number[]; std: number[] } {
  const count = rows.length;
  const width = rows[0]?.length ?? 0;
  const mean = new Array<number>(width).fill(0);
  const std = new Array<number>(width).fill(0);
  if (count === 0) return { mean, std };

  for (const row of rows) {
    for (let col = 0; col < width; col++) mean[col]! += row[col]! / count;
  }
  for (const row of rows) {
    for (let col = 0; col < width; col++) {
      const delta = row[col]! - mean[col]!;
      std[col]! += (delta * delta) / count;
    }
  }
  for (let col = 0; col < width; col++) {
    // A constant feature carries no information; keep its standardised value 0
    // instead of dividing by zero.
    const sd = Math.sqrt(std[col]!);
    std[col] = sd < 1e-6 ? 1 : sd;
  }
  return { mean, std };
}

export function standardise(features: number[], mean: number[], std: number[]): number[] {
  return features.map((value, index) => (value - mean[index]!) / std[index]!);
}

/** Intercept, standardised features, and (degree 2) their squares. */
export function designRow(z: number[], degree: 1 | 2): number[] {
  const row = [1, ...z];
  if (degree === 2) for (const value of z) row.push(value * value);
  return row;
}

function designMatrix(
  features: number[][],
  stats: { mean: number[]; std: number[] },
  degree: 1 | 2,
) {
  return features.map((featuresRow) =>
    designRow(standardise(featuresRow, stats.mean, stats.std), degree),
  );
}

function columnCount(featureCount: number, degree: 1 | 2): number {
  return degree === 1 ? featureCount + 1 : featureCount * 2 + 1;
}

// ---------------------------------------------------------------------------
// Ridge fit + exact leave-one-out
// ---------------------------------------------------------------------------

export type RidgeDiagnostics = {
  lambda: number;
  degree: 1 | 2;
  coeffsX: number[];
  coeffsY: number[];
  cvMeanPx: number;
  cvP90Px: number;
  /** Leave-one-out residual per sample, in pixels. */
  errorsPx: number[];
  sigmaX: number;
  sigmaY: number;
};

/**
 * Fits one axis by ridge regression and returns the coefficients. The
 * intercept is not penalised; penalising it would bias every prediction toward
 * the screen centre, which is exactly the vertical reach problem.
 */
export function ridgeSolve(X: number[][], y: number[], lambda: number): number[] | null {
  const n = X[0]?.length ?? 0;
  if (n === 0 || X.length === 0) return null;

  const XtX: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const Xty = new Array<number>(n).fill(0);

  for (let row = 0; row < X.length; row++) {
    const design = X[row]!;
    for (let i = 0; i < n; i++) {
      Xty[i]! += design[i]! * y[row]!;
      for (let j = 0; j < n; j++) XtX[i]![j]! += design[i]! * design[j]!;
    }
  }
  for (let i = 1; i < n; i++) XtX[i]![i]! += lambda;

  // A tiny jitter on the intercept keeps an all-zero design invertible.
  XtX[0]![0]! += 1e-9;
  return solveLinearSystem(XtX, Xty);
}

/**
 * Exact LOO residuals for a ridge fit, using
 *   e_i = (y_i - yhat_i) / (1 - h_ii)
 * where h_ii is the leverage from the hat matrix. This needs one inverse for
 * the whole fit instead of refitting once per sample, and it is exact (unlike
 * "leave out a random 20%", which is what most quick calibrations do).
 */
export function leaveOneOutResiduals(
  X: number[][],
  y: number[],
  coeffs: number[],
  lambda: number,
): number[] | null {
  const n = X[0]?.length ?? 0;
  if (n === 0) return null;

  const XtX: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  for (const design of X) {
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) XtX[i]![j]! += design[i]! * design[j]!;
    }
  }
  for (let i = 1; i < n; i++) XtX[i]![i]! += lambda;
  XtX[0]![0]! += 1e-9;

  const inverse = invertMatrix(XtX);
  if (!inverse) return null;

  return X.map((design, row) => {
    const fitted = dot(design, coeffs);
    const leverage = dot(design, matrixVector(inverse, design));
    const denominator = 1 - leverage;
    // A leverage at or above 1 means the point determines the fit; its own
    // residual is not evidence, so do not let it explode.
    if (Math.abs(denominator) < 1e-4) return 0;
    return (y[row]! - fitted) / denominator;
  });
}

function goodEnough(rows: number[][]): boolean {
  return rows.length > 0 && rows.every((row) => row.every((value) => Number.isFinite(value)));
}

function fitFor(
  features: number[][],
  targetsX: number[],
  targetsY: number[],
  degree: 1 | 2,
  lambda: number,
  width: number,
  height: number,
): RidgeDiagnostics | null {
  if (!goodEnough(features)) return null;
  const stats = featureStats(features);
  const X = designMatrix(features, stats, degree);
  const coeffsX = ridgeSolve(X, targetsX, lambda);
  const coeffsY = ridgeSolve(X, targetsY, lambda);
  if (!coeffsX || !coeffsY) return null;

  const resX = leaveOneOutResiduals(X, targetsX, coeffsX, lambda);
  const resY = leaveOneOutResiduals(X, targetsY, coeffsY, lambda);
  if (!resX || !resY) return null;

  const errorsPx = resX.map((residual, index) =>
    Math.hypot(residual * width, resY[index]! * height),
  );
  const meanPx = errorsPx.reduce((sum, value) => sum + value, 0) / errorsPx.length;

  const sigmaX = Math.sqrt(
    resX.reduce((sum, value) => sum + (value * width) ** 2, 0) / resX.length,
  );
  const sigmaY = Math.sqrt(
    resY.reduce((sum, value) => sum + (value * height) ** 2, 0) / resY.length,
  );

  return {
    lambda,
    degree,
    coeffsX,
    coeffsY,
    cvMeanPx: meanPx,
    cvP90Px: percentile(errorsPx, 0.9),
    errorsPx,
    sigmaX,
    sigmaY,
  };
}

/** Predicts in normalised (0..1) screen coordinates, before range rescaling. */
export function predictNormalised(
  model: Pick<GazeModel, "mean" | "std" | "degree" | "coeffsX" | "coeffsY" | "featureCount">,
  features: number[],
): { x: number; y: number } | null {
  if (features.length !== model.featureCount) return null;
  const z = standardise(features, model.mean, model.std);
  const design = designRow(z, model.degree);
  return { x: dot(design, model.coeffsX), y: dot(design, model.coeffsY) };
}

/**
 * Maps a predicted axis value onto the screen fraction the targets covered.
 * With an unshrunk fit this is the identity; with shrinkage it restores the
 * gain without moving the axis off the calibration's real extent.
 */
export function rescaleToRange(value: number, range: AxisRange): number {
  const predSpan = range.predHi - range.predLo;
  const targetSpan = range.targetHi - range.targetLo;
  if (!Number.isFinite(predSpan) || Math.abs(predSpan) < 1e-6) {
    return range.targetLo + (value - range.predLo);
  }
  return range.targetLo + ((value - range.predLo) * targetSpan) / predSpan;
}

export type FitOptions = {
  width: number;
  height: number;
  pxPerDegree: number;
  /** Skip cross-validation to keep a caller-supplied ridge strength. */
  forcedDegree?: 1 | 2;
  forcedLambda?: number;
};

/**
 * Fits the gaze model and selects the configuration by LOO cross-validation.
 * Returns null when there are too few samples or the design is degenerate.
 */
export function fitGazeModel(samples: GazeFitSample[], options: FitOptions): GazeModel | null {
  const { width, height, pxPerDegree } = options;
  if (width <= 0 || height <= 0) return null;
  if (samples.length < MIN_SAMPLES_FOR_MODEL || pxPerDegree <= 0) return null;

  const features = samples.map((sample) => sample.features);
  if (features.some((row) => row.length !== GAZE_FEATURE_COUNT)) return null;
  if (!goodEnough(features)) return null;

  const targetsX = samples.map((sample) => sample.targetX / width);
  const targetsY = samples.map((sample) => sample.targetY / height);

  const degrees: Array<1 | 2> =
    options.forcedDegree !== undefined
      ? [options.forcedDegree]
      : samples.length >= MIN_SAMPLES_FOR_QUADRATIC
        ? [1, 2]
        : [1];
  const lambdas = options.forcedLambda !== undefined ? [options.forcedLambda] : [...RIDGE_LAMBDAS];

  let best: RidgeDiagnostics | null = null;
  for (const degree of degrees) {
    for (const lambda of lambdas) {
      const candidate = fitFor(features, targetsX, targetsY, degree, lambda, width, height);
      if (!candidate) continue;
      if (!best || candidate.cvMeanPx < best.cvMeanPx) best = candidate;
    }
  }
  if (!best) return null;

  const stats = featureStats(features);
  const X = designMatrix(features, stats, best.degree);
  const predictedX = X.map((row) => dot(row, best.coeffsX));
  const predictedY = X.map((row) => dot(row, best.coeffsY));

  const targetLoX = Math.min(...targetsX);
  const targetHiX = Math.max(...targetsX);
  const targetLoY = Math.min(...targetsY);
  const targetHiY = Math.max(...targetsY);
  const loX = Math.min(...predictedX);
  const hiX = Math.max(...predictedX);
  const loY = Math.min(...predictedY);
  const hiY = Math.max(...predictedY);

  const axisRange = (
    predLo: number,
    predHi: number,
    targetLo: number,
    targetHi: number,
  ): AxisRange => {
    if (Math.abs(predHi - predLo) < 1e-6 || Math.abs(targetHi - targetLo) < 1e-6) {
      return { predLo: targetLo, predHi: targetHi, targetLo, targetHi };
    }
    return { predLo, predHi, targetLo, targetHi };
  };

  return {
    version: 2,
    featureNames: GAZE_FEATURE_NAMES,
    featureCount: GAZE_FEATURE_COUNT,
    degree: best.degree,
    lambda: best.lambda,
    mean: stats.mean,
    std: stats.std,
    coeffsX: best.coeffsX,
    coeffsY: best.coeffsY,
    rangeX: axisRange(loX, hiX, targetLoX, targetHiX),
    rangeY: axisRange(loY, hiY, targetLoY, targetHiY),
    sigmaX: Math.max(1, best.sigmaX),
    sigmaY: Math.max(1, best.sigmaY),
    cvMeanPx: best.cvMeanPx,
    cvP90Px: best.cvP90Px,
    cvMeanDeg: best.cvMeanPx / pxPerDegree,
    cvP90Deg: best.cvP90Px / pxPerDegree,
    samples: samples.length,
    timestamp: Date.now(),
  };
}

/** Screen point for a feature vector, clamped to a slight overshoot. */
export function predictGazePoint(
  model: GazeModel,
  features: number[],
  width: number,
  height: number,
  overshoot = 0.08,
): { x: number; y: number } | null {
  const normalised = predictNormalised(model, features);
  if (!normalised) return null;
  const nx = rescaleToRange(normalised.x, model.rangeX);
  const ny = rescaleToRange(normalised.y, model.rangeY);
  return {
    x: clamp(nx, -overshoot, 1 + overshoot) * width,
    y: clamp(ny, -overshoot, 1 + overshoot) * height,
  };
}

/** Isotropic selection sigma: the average axis spread, never below 20 px. */
export function modelSigmaPx(model: GazeModel): number {
  return Math.max(20, Math.sqrt((model.sigmaX ** 2 + model.sigmaY ** 2) / 2));
}

/**
 * A human-readable verdict for the calibration screen. The 4-degree threshold
 * is the point at which a gaze pointer is no longer better than a keyboard,
 * and above it the app must offer the disambiguation chips and the MAGIC
 * fallback instead of pretending the pointing is accurate.
 */
export function modelVerdict(
  model: GazeModel,
  thresholdDeg = 4,
): {
  reliable: boolean;
  message: string;
} {
  if (model.cvP90Deg <= thresholdDeg) {
    return {
      reliable: true,
      message: `90% of calibration frames were within ${model.cvP90Deg.toFixed(1)}° (target ≤ ${thresholdDeg}°).`,
    };
  }
  return {
    reliable: false,
    message: `90th-percentile error is ${model.cvP90Deg.toFixed(1)}°, above the ${thresholdDeg}° target. Chips and MAGIC pointing are recommended.`,
  };
}

/** Sanity check used when loading a stored model. */
export function isGazeModel(value: unknown): value is GazeModel {
  if (!value || typeof value !== "object") return false;
  const model = value as Partial<GazeModel>;
  return (
    model.version === 2 &&
    model.featureCount === GAZE_FEATURE_COUNT &&
    Array.isArray(model.coeffsX) &&
    Array.isArray(model.coeffsY) &&
    model.coeffsX.length === model.coeffsY.length &&
    model.coeffsX.length ===
      (model.degree === 2 ? GAZE_FEATURE_COUNT * 2 + 1 : GAZE_FEATURE_COUNT + 1) &&
    Array.isArray(model.mean) &&
    Array.isArray(model.std) &&
    !!model.rangeX &&
    !!model.rangeY
  );
}

/** Median absolute deviation, exposed for tests and diagnostics. */
export function axisSpread(values: number[]): number {
  if (values.length === 0) return 0;
  const med = median(values);
  return median(values.map((value) => Math.abs(value - med))) * 1.4826;
}
