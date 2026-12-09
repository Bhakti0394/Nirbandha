import type {
  GazePoint,
  GazeSensitivity,
  CalibrationSample,
  CalibrationMetrics,
  CalibrationMode,
  CalibrationValidation,
  CalibrationRow,
  CalibrationRowError,
} from "./types";
import { CALIBRATION_MAX_ERROR_DEG, SENSITIVITY_SCALES } from "./types";
import { FixationDeadzone, MedianPointFilter, OneEuroPointFilter } from "./one-euro-filter";
import { EyelidClosureDetector, type EyelidUpdate } from "./eyelid-closure";
import type { HeadPose } from "./head-pose";
import { headPointingOffset } from "./head-pointing";
import { magicPointing } from "./magic-pointing";
import {
  extractGazeFeatures,
  fitGazeModel,
  isGazeModel,
  modelSigmaPx,
  predictGazePoint,
  type GazeFitSample,
  type GazeModel,
} from "./gaze-estimator";

export type LandmarkPoint = { x: number; y: number; z?: number };
export type BlendshapeItem = { categoryName: string; score: number };

/** Bumped for the per-axis surface; an older surface would map y incorrectly. */
const STORAGE_KEY = "ableo_eye_calibration_v4";
/** How far past the screen edge the fitted point may extrapolate before clamping. */
const EXTRAPOLATION_FRACTION = 0.06;

/** Head pose is only trusted up to this much movement away from calibration. */
const MAX_HEAD_COMPENSATION_DEG = 30;
/** Drift correction never moves the cursor more than this from calibration. */
const MAX_DRIFT_PX = 60;
/** A confirmed click nudges the calibration by this fraction of its error. */
const DRIFT_LEARN_RATE = 0.12;
/** A single click can only teach us this much, so one bad click is harmless. */
const MAX_DRIFT_STEP_PX = 10;
/** Clicks further than this from the control are not drift information. */
const MAX_DRIFT_SIGNAL_PX = 140;

/**
 * Rough pixels per degree of visual angle. A 1920 px desktop monitor seen from
 * about 60 cm is near 38 px/degree; the viewport width is a decent stand-in and
 * keeps the degree read-out usable on other screens. Absolute degrees are an
 * estimate, which is why calibration success is also measured against a fixed
 * threshold rather than promises of sub-degree accuracy.
 */
export function pixelsPerDegree(viewportWidth?: number): number {
  const width = viewportWidth ?? (typeof window !== "undefined" ? window.innerWidth : 1200);
  return Math.max(12, width / 50);
}

/**
 * Solves a linear system M * x = b using Gaussian elimination with partial pivoting.
 */
function solveLinearSystem(M: number[][], b: number[]): number[] | null {
  const n = b.length;
  const A = M.map((row) => [...row]);
  const x = [...b];

  for (let i = 0; i < n; i++) {
    let maxRow = i;
    let maxVal = Math.abs(A[i]![i]!);
    for (let r = i + 1; r < n; r++) {
      const val = Math.abs(A[r]![i]!);
      if (val > maxVal) {
        maxVal = val;
        maxRow = r;
      }
    }

    if (maxVal < 1e-9) return null;

    if (maxRow !== i) {
      const tmpRow = A[i]!;
      A[i] = A[maxRow]!;
      A[maxRow] = tmpRow;
      const tmpB = x[i]!;
      x[i] = x[maxRow]!;
      x[maxRow] = tmpB;
    }

    const pivot = A[i]![i]!;
    for (let r = i + 1; r < n; r++) {
      const factor = A[r]![i]! / pivot;
      for (let c = i; c < n; c++) {
        A[r]![c]! -= factor * A[i]![c]!;
      }
      x[r]! -= factor * x[i]!;
    }
  }

  const result = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = x[i]!;
    for (let c = i + 1; c < n; c++) {
      sum -= A[i]![c]! * result[c]!;
    }
    result[i] = sum / A[i]![i]!;
  }

  return result;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1]! + sorted[mid]!) / 2 : sorted[mid]!;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

type PolynomialFit = {
  coeffsX: number[];
  coeffsY: number[];
  rmse: number;
  inliers: CalibrationSample[];
};

/** A calibration frame: estimator features plus the raw legacy estimate. */
export type CalibrationFrame = GazeFitSample & { measuredX: number; measuredY: number };

/**
 * High-Precision Gaze Engine with:
 * - A measured feature model (ridge regression, LOO cross-validation) when the
 *   continuous calibration provides enough clean frames, otherwise the legacy
 *   bi-quadratic polynomial surface
 * - One Euro smoothing plus a fixation deadzone
 * - Head-pose compensation after calibration
 * - Drift correction from confirmed selections
 * - Held-out validation error in pixels and degrees, per row and column
 */
export class GazeEngine {
  private filter = new OneEuroPointFilter();
  private median = new MedianPointFilter(5);
  private deadzone = new FixationDeadzone(7);
  private eyelid = new EyelidClosureDetector();
  private lastEyelid: EyelidUpdate = {
    closed: false,
    strength: 0,
    openness: 1,
    lookingDown: false,
    left: 0,
    right: 0,
    baseline: 0.08,
  };
  private smoothedClientX: number = typeof window !== "undefined" ? window.innerWidth / 2 : 500;
  private smoothedClientY: number = typeof window !== "undefined" ? window.innerHeight / 2 : 400;
  private sensitivity: GazeSensitivity = "medium";

  // --- Resting baselines (null = uninitialised → first-frame capture) ---
  private restingPitch: number | null = null;
  private restingYaw: number | null = null;
  private restingIrisX: number | null = null;
  private restingIrisY: number | null = null;
  private restingBlendX: number | null = null;
  private restingBlendY: number | null = null;

  // Post-calibration translation applied after a recenter, so the posture the
  // user is in when they press "Recenter" maps to the middle of the screen.
  private offsetX = 0;
  private offsetY = 0;
  private recenterPending = false;

  // Slow drift correction learned from confirmed blink clicks.
  private driftX = 0;
  private driftY = 0;

  // Head pose at calibration time. Head movement after that is compensated.
  private referenceYaw: number | null = null;
  private referencePitch: number | null = null;
  private lastHeadPose: HeadPose | null = null;
  /**
   * Mean head pose over the calibration grid. Using the pose at the end of the
   * grid (the old behaviour) meant a slight head tilt while looking at the last
   * bottom dot became the neutral pose, and head compensation then shifted the
   * whole cursor upward afterwards.
   */
  private calibrationPose = { yawSum: 0, pitchSum: 0, count: 0 };

  // Last uncorrected screen estimate, for the debug overlay and validation.
  private lastUncorrectedX = 0;
  private lastUncorrectedY = 0;

  /**
   * Calibration held while a new one is being measured, so cancelling the
   * calibration dialog returns the user to the working surface instead of
   * silently leaving them uncalibrated.
   */
  private suspendedCalibration: {
    coeffsX: number[];
    coeffsY: number[];
    model: GazeModel | null;
    metrics: CalibrationMetrics | null;
    referenceYaw: number | null;
    referencePitch: number | null;
  } | null = null;

  /**
   * Optional head pointing. When on, rotation of the head since the reference
   * pose moves the pointer, and the eye estimate is mostly ignored. The
   * reference pose is (re)captured at calibration time and on Recenter.
   */
  private headPointing = false;
  private headPointingReference: HeadPose | null = null;
  private headPointingGain = 2.4;

  private framesSinceReset = 0;
  private static readonly FAST_FRAMES = 40;
  private static readonly FAST_ALPHA = 0.15;
  // After the fast warm-up the neutral pose is almost frozen. The old value
  // (0.003/frame) drifted the cursor back toward the middle within ~10 s of
  // steady looking, which read as "inaccurate".
  private static readonly SLOW_ALPHA = 0.0004;

  // --- Calibration: 2D bi-quadratic polynomial coefficients ---
  // Model: target = c0 + c1*u + c2*v + c3*u^2 + c4*v^2 + c5*u*v
  private polyCoeffsX: number[] | null = null;
  private polyCoeffsY: number[] | null = null;
  private calibrationMetrics: CalibrationMetrics | null = null;
  private _isCalibrated = false;

  /** Fitted feature model, when the continuous calibration produced one. */
  private model: GazeModel | null = null;
  private estimatorPreference: "auto" | "legacy" | "model" = "auto";
  /** Features for the current frame, reused by calibration collection. */
  private lastFeatures: number[] | null = null;
  private magicPointing = false;
  private magicReference: HeadPose | null = null;

  public get isCalibrated(): boolean {
    return this._isCalibrated;
  }

  public get metrics(): CalibrationMetrics | null {
    return this.calibrationMetrics;
  }

  /** The estimator actually in use right now. */
  public get estimatorKind(): "model" | "legacy" | "none" {
    if (this.model) return "model";
    return this._isCalibrated ? "legacy" : "none";
  }

  public get sigmaPx(): number {
    if (this.model) return modelSigmaPx(this.model);
    const metrics = this.calibrationMetrics;
    if (metrics?.sigmaX && metrics?.sigmaY) {
      return Math.max(20, Math.sqrt((metrics.sigmaX ** 2 + metrics.sigmaY ** 2) / 2));
    }
    // No measurement yet: assume a conservative webcam error rather than
    // making selection look more certain than it is.
    return 70;
  }

  public setEstimatorPreference(preference: "auto" | "legacy" | "model"): void {
    this.estimatorPreference = preference;
  }

  /** MAGIC fallback: gaze picks the region, head movement refines it. */
  public setMagicPointing(enabled: boolean): void {
    if (enabled === this.magicPointing) return;
    this.magicPointing = enabled;
    this.magicReference = enabled ? this.lastHeadPose : null;
  }

  public get isMagicPointing(): boolean {
    return this.magicPointing;
  }

  public get featuresForFrame(): number[] | null {
    return this.lastFeatures;
  }

  public get driftOffset(): { x: number; y: number } {
    return { x: this.driftX, y: this.driftY };
  }

  constructor(smoothing: number = 0.25, sensitivity: GazeSensitivity = "medium") {
    this.filter = new OneEuroPointFilter();
    this.applySmoothing(smoothing);
    this.sensitivity = sensitivity;
    this.loadCalibrationFromStorage();
  }

  private applySmoothing(smoothing: number): void {
    // smoothingFactor (0.1 to 0.5): lower = steadier, higher = snappier
    const minCutoff = Math.max(0.4, 1.4 - smoothing * 2.2);
    this.filter.configure({ minCutoff, beta: 0.05, dCutoff: 1 });
  }

  public updateConfig(smoothing: number, sensitivity: GazeSensitivity): void {
    this.applySmoothing(smoothing);
    this.sensitivity = sensitivity;
  }

  /**
   * Turn head pointing on or off. Turning it off restores eye pointing on the
   * next frame; turning it on uses the current posture as the neutral pose.
   */
  public setHeadPointing(enabled: boolean): void {
    if (enabled === this.headPointing) return;
    this.headPointing = enabled;
    this.headPointingReference = enabled ? this.lastHeadPose : null;
    this.clearFixation();
  }

  public get isHeadPointing(): boolean {
    return this.headPointing;
  }

  /** True once a neutral head pose exists, so head pointing can produce a point. */
  public get hasHeadPointingReference(): boolean {
    return this.headPointingReference !== null;
  }

  private clearFixation(): void {
    const width = typeof window !== "undefined" ? window.innerWidth : 1200;
    const height = typeof window !== "undefined" ? window.innerHeight : 800;
    this.median.reset();
    this.eyelid.reset();
    this.filter.reset({ x: this.smoothedClientX, y: this.smoothedClientY });
    this.deadzone.reset({
      x: Math.max(0, Math.min(width, this.smoothedClientX)),
      y: Math.max(0, Math.min(height, this.smoothedClientY)),
    });
  }

  private resetTrackingState(): void {
    this.restingPitch = null;
    this.restingYaw = null;
    this.restingIrisX = null;
    this.restingIrisY = null;
    this.restingBlendX = null;
    this.restingBlendY = null;
    this.framesSinceReset = 0;
    this.eyelid.reset();
  }

  /**
   * Recenter: whatever posture the user is in right now becomes the neutral
   * pose, and the cursor is placed at the middle of the screen. This is the
   * lightweight alternative to a full calibration when the user has shifted in
   * their chair.
   */
  public recenter(): void {
    const width = typeof window !== "undefined" ? window.innerWidth : 1200;
    const height = typeof window !== "undefined" ? window.innerHeight : 800;

    this.magicReference = this.lastHeadPose;
    this.resetTrackingState();
    this.driftX = 0;
    this.driftY = 0;

    this.smoothedClientX = width / 2;
    this.smoothedClientY = height / 2;
    this.median.reset();
    this.eyelid.resetBaseline();
    this.filter.reset({ x: width / 2, y: height / 2 });
    this.deadzone.reset({ x: width / 2, y: height / 2 });

    // With a calibration surface the neutral pose no longer maps to the middle
    // on its own, so correct the residual on the next frame.
    this.recenterPending = this._isCalibrated;
    this.headPointingReference = this.lastHeadPose;
    if (!this._isCalibrated) {
      this.offsetX = 0;
      this.offsetY = 0;
    }
  }

  public resetCalibration(): void {
    this.suspendedCalibration = null;
    this.calibrationPose = { yawSum: 0, pitchSum: 0, count: 0 };
    this.offsetX = 0;
    this.offsetY = 0;
    this.driftX = 0;
    this.driftY = 0;
    this.referenceYaw = null;
    this.referencePitch = null;
    this.headPointingReference = null;
    this.recenterPending = false;
    this.resetTrackingState();
    this.clearCalibrationCorrection();
    if (typeof window !== "undefined") {
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {
        // ignore
      }
    }
  }

  public clearCalibrationCorrection(): void {
    this.suspendedCalibration = null;
    this.polyCoeffsX = null;
    this.polyCoeffsY = null;
    this.model = null;
    this.calibrationMetrics = null;
    this._isCalibrated = false;
  }

  /**
   * Hold the current surface while the calibration dialog collects raw
   * samples, so a cancel can put it back. Does nothing when there is no
   * calibration to hold.
   */
  public suspendCalibration(): void {
    if (!this._isCalibrated || !this.polyCoeffsX || !this.polyCoeffsY) {
      this.suspendedCalibration = null;
      this.suspendCalibrationState();
      return;
    }
    this.suspendedCalibration = {
      coeffsX: [...this.polyCoeffsX],
      coeffsY: [...this.polyCoeffsY],
      model: this.model,
      metrics: this.calibrationMetrics ? { ...this.calibrationMetrics } : null,
      referenceYaw: this.referenceYaw,
      referencePitch: this.referencePitch,
    };
    this.suspendCalibrationState();
  }

  /**
   * Samples collected during calibration must be raw, so the fit is removed
   * for the duration of the dialog. Tracking state is reset too: the eyes
   * move around the screen while calibrating, so the old neutral pose would
   * be meaningless afterwards.
   */
  private suspendCalibrationState(): void {
    this.polyCoeffsX = null;
    this.polyCoeffsY = null;
    this.model = null;
    this.calibrationMetrics = null;
    this._isCalibrated = false;
    this.offsetX = 0;
    this.offsetY = 0;
    this.driftX = 0;
    this.driftY = 0;
    this.recenterPending = false;
    this.calibrationPose = { yawSum: 0, pitchSum: 0, count: 0 };
    this.resetTrackingState();
  }

  /**
   * Put back the surface that was suspended when calibration started. Returns
   * true when a previous calibration was restored.
   */
  public resumeCalibration(): boolean {
    const held = this.suspendedCalibration;
    if (!held) return false;
    this.suspendedCalibration = null;
    this.polyCoeffsX = held.coeffsX;
    this.polyCoeffsY = held.coeffsY;
    this.model = held.model;
    this.calibrationMetrics = held.metrics;
    this.referenceYaw = held.referenceYaw;
    this.referencePitch = held.referencePitch;
    this._isCalibrated = true;
    this.resetFiltersToCenter();
    return true;
  }

  /**
   * The horizontal surface is fitted from horizontal terms (u, u², uv) and the
   * vertical surface from vertical terms (v, v², uv). Each axis therefore has
   * its own gain and its own curvature; a strong vertical response can no
   * longer be flattened by a weak horizontal one. Both still see the cross term
   * so a rolled eye is corrected on both axes.
   */
  private predict(
    coeffsX: number[],
    coeffsY: number[],
    measuredX: number,
    measuredY: number,
    halfW: number,
    halfH: number,
  ): { x: number; y: number } {
    const u = (measuredX - halfW) / halfW;
    const v = (measuredY - halfH) / halfH;
    const predU =
      coeffsX[0]! + coeffsX[1]! * u + coeffsX[2]! * v + coeffsX[3]! * u * u + coeffsX[5]! * u * v;
    const predV =
      coeffsY[0]! + coeffsY[1]! * u + coeffsY[2]! * v + coeffsY[4]! * v * v + coeffsY[5]! * u * v;
    return { x: predU * halfW + halfW, y: predV * halfH + halfH };
  }

  /**
   * Applies the fitted polynomial to a raw (uncorrected) screen estimate. Used
   * for validation and by the debug overlay.
   */
  public mapUncorrected(x: number, y: number): { x: number; y: number } | null {
    if (!this.polyCoeffsX || !this.polyCoeffsY) return null;
    const width = typeof window !== "undefined" ? window.innerWidth : 1200;
    const height = typeof window !== "undefined" ? window.innerHeight : 800;
    return this.predict(this.polyCoeffsX, this.polyCoeffsY, x, y, width / 2, height / 2);
  }

  private fitPolynomial(
    samples: CalibrationSample[],
    halfW: number,
    halfH: number,
  ): PolynomialFit | null {
    if (samples.length < 5) return null;

    // 9+ points support the full quadratic surface. A smaller set falls back
    // to an affine cross, which is all those points can constrain.
    const useFullPoly = samples.length >= 9;
    const targetU: number[] = [];
    const targetV: number[] = [];

    for (const s of samples) {
      targetU.push((s.targetX - halfW) / halfW);
      targetV.push((s.targetY - halfH) / halfH);
    }

    // Separate, axis-specific bases: the horizontal surface is driven by the
    // horizontal terms and the vertical surface by the vertical terms, each
    // with its own gain and curvature. Coefficient slots are the shared 6-slot
    // layout used by `predict`.
    const xSlots = useFullPoly ? [0, 1, 2, 3, 5] : [0, 1, 2, 5];
    const ySlots = useFullPoly ? [0, 1, 2, 4, 5] : [0, 1, 2, 5];

    const solveAxis = (slots: number[], targets: number[], horizontal: boolean) => {
      const n = slots.length;
      const ATA: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
      const ATT: number[] = new Array<number>(n).fill(0);

      for (let r = 0; r < samples.length; r++) {
        const s = samples[r]!;
        const u = (s.measuredX - halfW) / halfW;
        const v = (s.measuredY - halfH) / halfH;
        const row = !useFullPoly
          ? [1, u, v, u * v]
          : horizontal
            ? [1, u, v, u * u, u * v]
            : [1, u, v, v * v, u * v];
        for (let i = 0; i < n; i++) {
          ATT[i]! += row[i]! * targets[r]!;
          for (let j = 0; j < n; j++) {
            ATA[i]![j]! += row[i]! * row[j]!;
          }
        }
      }

      const lambda = 0.005;
      for (let i = 0; i < n; i++) {
        ATA[i]![i]! += lambda;
      }

      const solution = solveLinearSystem(ATA, ATT);
      if (!solution) return null;
      const coeffs = new Array<number>(6).fill(0);
      slots.forEach((slot, i) => {
        coeffs[slot] = solution[i]!;
      });
      return coeffs;
    };

    const coeffsX = solveAxis(xSlots, targetU, true);
    const coeffsY = solveAxis(ySlots, targetV, false);
    if (!coeffsX || !coeffsY) return null;

    let sumSqErr = 0;
    for (const s of samples) {
      const predicted = this.predict(coeffsX, coeffsY, s.measuredX, s.measuredY, halfW, halfH);
      sumSqErr += Math.hypot(predicted.x - s.targetX, predicted.y - s.targetY) ** 2;
    }

    return {
      coeffsX,
      coeffsY,
      rmse: Math.sqrt(sumSqErr / samples.length),
      inliers: samples,
    };
  }

  /**
   * Leave-one-out outlier rejection.
   *
   * Each point is predicted from a surface fitted without it. A point that was
   * sampled during a glance or a blink is badly predicted by the other points,
   * while a genuine point is predicted well, and this does not depend on the
   * outlier having already pulled the fit.
   */
  private fitWithOutlierRejection(
    samples: CalibrationSample[],
    halfW: number,
    halfH: number,
  ): PolynomialFit | null {
    const firstPass = this.fitPolynomial(samples, halfW, halfH);
    if (!firstPass || samples.length <= 5) return firstPass;

    const looErrors: number[] = [];
    for (let i = 0; i < samples.length; i++) {
      const subset = samples.filter((_, index) => index !== i);
      const subsetFit = this.fitPolynomial(subset, halfW, halfH);
      if (!subsetFit) {
        looErrors.push(0);
        continue;
      }
      const sample = samples[i]!;
      const predicted = this.predict(
        subsetFit.coeffsX,
        subsetFit.coeffsY,
        sample.measuredX,
        sample.measuredY,
        halfW,
        halfH,
      );
      looErrors.push(Math.hypot(predicted.x - sample.targetX, predicted.y - sample.targetY));
    }

    const limit = Math.max(80, median(looErrors) * 4);
    const kept = samples.filter((_, index) => looErrors[index]! <= limit);
    if (kept.length === samples.length || kept.length < 5) return firstPass;

    return this.fitPolynomial(kept, halfW, halfH) ?? firstPass;
  }

  /**
   * Distance of each sample from the fitted surface, in pixels.
   */
  public residuals(samples: CalibrationSample[]): number[] {
    const width = typeof window !== "undefined" ? window.innerWidth : 1200;
    const height = typeof window !== "undefined" ? window.innerHeight : 800;

    // With a fitted model, validation must go through the model: scoring the
    // legacy surface would report an error the user never experiences.
    if (this.model) {
      const errors: number[] = [];
      for (const sample of samples) {
        if (!sample.features) return [];
        const predicted = predictGazePoint(this.model, sample.features, width, height);
        if (!predicted) return [];
        errors.push(Math.hypot(predicted.x - sample.targetX, predicted.y - sample.targetY));
      }
      return errors;
    }

    if (!this.polyCoeffsX || !this.polyCoeffsY) return [];
    return samples.map((s) => {
      const predicted = this.predict(
        this.polyCoeffsX!,
        this.polyCoeffsY!,
        s.measuredX,
        s.measuredY,
        width / 2,
        height / 2,
      );
      return Math.hypot(predicted.x - s.targetX, predicted.y - s.targetY);
    });
  }

  /**
   * Fits the calibration surface. Samples that clearly do not belong to the
   * fitted surface (an accidental glance, a blink sampled as a look) are
   * dropped and the surface is fitted again.
   */
  public applyCalibrationData(
    samples: CalibrationSample[],
    mode: CalibrationMode = "9-point",
  ): CalibrationMetrics {
    if (samples.length < 5) {
      throw new Error("Insufficient calibration points (at least 5 required)");
    }

    const w = typeof window !== "undefined" ? window.innerWidth : 1200;
    const h = typeof window !== "undefined" ? window.innerHeight : 800;
    const halfW = w / 2;
    const halfH = h / 2;

    const fit = this.fitWithOutlierRejection(samples, halfW, halfH);
    if (!fit) {
      console.warn("Polynomial calibration matrix singular, keeping previous correction");
      this.clearCalibrationCorrection();
      return { rmse: 999, qualityScore: 50, mode, timestamp: Date.now() };
    }

    this.polyCoeffsX = fit.coeffsX;
    this.polyCoeffsY = fit.coeffsY;
    // A grid-only calibration uses the legacy surface, not a stale feature model.
    this.model = null;

    const rmse = Math.round(fit.rmse);
    // Fit quality, from residual error only. No floor: a bad fit must be able to
    // report a low score instead of being rounded up to a flattering number.
    const qualityScore = Math.max(0, Math.min(99, Math.round(100 * Math.exp(-rmse / 420))));

    this.calibrationMetrics = {
      rmse,
      qualityScore,
      mode,
      timestamp: Date.now(),
      samplesUsed: fit.inliers.length,
      // Slope of each axis at the centre of the screen: a quick check that the
      // vertical gain is not far below the horizontal one.
      gainX: Math.round(fit.coeffsX[1]! * 100) / 100,
      gainY: Math.round(fit.coeffsY[2]! * 100) / 100,
    };
    this.suspendedCalibration = null;
    this._isCalibrated = true;
    this.offsetX = 0;
    this.offsetY = 0;
    this.driftX = 0;
    this.driftY = 0;
    this.recenterPending = false;

    // The head pose the user calibrated in becomes the reference orientation.
    // Use the mean over the whole grid, not the pose at the last (bottom) dot.
    const poseCount = this.calibrationPose.count;
    this.referenceYaw =
      poseCount > 0 ? this.calibrationPose.yawSum / poseCount : (this.lastHeadPose?.yaw ?? null);
    this.referencePitch =
      poseCount > 0
        ? this.calibrationPose.pitchSum / poseCount
        : (this.lastHeadPose?.pitch ?? null);
    this.headPointingReference = this.lastHeadPose;
    this.calibrationPose = { yawSum: 0, pitchSum: 0, count: 0 };

    this.saveCalibrationToStorage();
    this.resetFiltersToCenter();

    return this.calibrationMetrics;
  }

  /**
   * Fits the feature model from the continuous calibration and compares it
   * head-to-head with the legacy surface on frames neither was fitted on.
   *
   * Both are fitted on every other frame and scored on the rest, so the
   * comparison is on the same data, in the same posture, on the same camera.
   * Whichever has the lower mean pointing error is kept. If there are too few
   * clean frames, the nine-point surface is kept and the metrics say so.
   */
  public applyFullCalibration(
    frames: CalibrationFrame[],
    gridSamples: CalibrationSample[],
    mode: CalibrationMode = "9-point",
  ): CalibrationMetrics {
    const width = typeof window !== "undefined" ? window.innerWidth : 1200;
    const height = typeof window !== "undefined" ? window.innerHeight : 800;

    const usableFrames = frames.filter(
      (frame) => frame.features.length > 0 && Number.isFinite(frame.targetX),
    );
    let modelError = Number.POSITIVE_INFINITY;
    let legacyError = Number.POSITIVE_INFINITY;
    let fittedModel: GazeModel | null = null;

    if (usableFrames.length >= 40) {
      const evenFrames = usableFrames.filter((_, index) => index % 2 === 0);
      const oddFrames = usableFrames.filter((_, index) => index % 2 === 1);

      fittedModel = fitGazeModel(evenFrames, {
        width,
        height,
        pxPerDegree: pixelsPerDegree(width),
      });
      if (fittedModel && oddFrames.length > 0) {
        let sum = 0;
        let count = 0;
        for (const frame of oddFrames) {
          const predicted = predictGazePoint(fittedModel, frame.features, width, height);
          if (!predicted) continue;
          sum += Math.hypot(predicted.x - frame.targetX, predicted.y - frame.targetY);
          count += 1;
        }
        if (count > 0) modelError = sum / count;
      }

      const evenLegacySamples = evenFrames.map((frame) => ({
        targetX: frame.targetX,
        targetY: frame.targetY,
        measuredX: frame.measuredX,
        measuredY: frame.measuredY,
      }));
      const legacyFit = this.fitWithOutlierRejection(evenLegacySamples, width / 2, height / 2);
      if (legacyFit && oddFrames.length > 0) {
        let sum = 0;
        for (const frame of oddFrames) {
          const predicted = this.predict(
            legacyFit.coeffsX,
            legacyFit.coeffsY,
            frame.measuredX,
            frame.measuredY,
            width / 2,
            height / 2,
          );
          sum += Math.hypot(predicted.x - frame.targetX, predicted.y - frame.targetY);
        }
        legacyError = sum / oddFrames.length;
      }
    }

    const preferModel = this.estimatorPreference !== "legacy";
    const keepModel =
      !!fittedModel &&
      preferModel &&
      (modelError <= legacyError || this.estimatorPreference === "model");

    if (!keepModel || !fittedModel) {
      // Fall back to the grid-only surface. It needs at least five points.
      const samples = gridSamples.length >= 5 ? gridSamples : [];
      if (samples.length >= 5) {
        const metrics = this.applyCalibrationData(samples, mode);
        this.calibrationMetrics = {
          ...metrics,
          estimator: "legacy",
          modelErrorPx: Number.isFinite(modelError) ? Math.round(modelError) : undefined,
          legacyErrorPx: Number.isFinite(legacyError) ? Math.round(legacyError) : undefined,
        };
        this.saveCalibrationToStorage();
        return this.calibrationMetrics!;
      }
      throw new Error("Calibration produced neither a model nor enough grid points");
    }

    // The comparison used an even/odd split; the installed model is refitted on
    // every clean frame, which can only improve it.
    const finalModel =
      fitGazeModel(usableFrames, {
        width,
        height,
        pxPerDegree: pixelsPerDegree(width),
      }) ?? fittedModel;

    this.polyCoeffsX = null;
    this.polyCoeffsY = null;
    this.model = finalModel;
    this._isCalibrated = true;
    this.offsetX = 0;
    this.offsetY = 0;
    this.driftX = 0;
    this.driftY = 0;
    this.recenterPending = false;
    this.suspendedCalibration = null;

    const poseCount = this.calibrationPose.count;
    this.referenceYaw =
      poseCount > 0 ? this.calibrationPose.yawSum / poseCount : (this.lastHeadPose?.yaw ?? null);
    this.referencePitch =
      poseCount > 0
        ? this.calibrationPose.pitchSum / poseCount
        : (this.lastHeadPose?.pitch ?? null);
    this.headPointingReference = this.lastHeadPose;
    this.magicReference = this.lastHeadPose;
    this.calibrationPose = { yawSum: 0, pitchSum: 0, count: 0 };

    this.calibrationMetrics = {
      rmse: Math.round(finalModel.cvMeanPx),
      qualityScore: Math.max(
        0,
        Math.min(99, Math.round(100 * Math.exp(-finalModel.cvMeanPx / 420))),
      ),
      mode,
      timestamp: Date.now(),
      samplesUsed: finalModel.samples,
      estimator: "model",
      cvErrorPx: Math.round(finalModel.cvMeanPx),
      cvP90ErrorPx: Math.round(finalModel.cvP90Px),
      cvP90ErrorDeg: Math.round(finalModel.cvP90Deg * 10) / 10,
      cvDegree: finalModel.degree,
      cvLambda: finalModel.lambda,
      sigmaX: Math.round(finalModel.sigmaX),
      sigmaY: Math.round(finalModel.sigmaY),
      modelErrorPx: Number.isFinite(modelError) ? Math.round(modelError) : undefined,
      legacyErrorPx: Number.isFinite(legacyError) ? Math.round(legacyError) : undefined,
    };

    this.saveCalibrationToStorage();
    this.resetFiltersToCenter();
    return this.calibrationMetrics!;
  }

  /** Drift learned from confirmed selections, without a recalibration. */
  public resetDrift(): void {
    this.driftX = 0;
    this.driftY = 0;
  }

  private resetFiltersToCenter(): void {
    if (typeof window === "undefined") return;
    const halfW = window.innerWidth / 2;
    const halfH = window.innerHeight / 2;
    this.smoothedClientX = halfW;
    this.smoothedClientY = halfH;
    this.median.reset();
    this.filter.reset({ x: halfW, y: halfH });
    this.deadzone.reset({ x: halfW, y: halfH });
  }

  /**
   * Error of the current calibration on held-out validation targets. These
   * samples never took part in the fit, so they measure real pointing error.
   */
  public validateCalibration(samples: CalibrationSample[]): CalibrationValidation | null {
    if (!this._isCalibrated) return null;
    // The feature model has no polynomial coefficients; requiring them here was
    // why a model calibration would have validated as "nothing measured".
    if (!this.model && (!this.polyCoeffsX || !this.polyCoeffsY)) return null;
    if (samples.length === 0) return null;

    const pxPerDeg = pixelsPerDegree();
    const errors = this.residuals(samples);
    if (errors.length === 0) return null;
    const meanErrorPx = errors.reduce((sum, e) => sum + e, 0) / errors.length;
    const maxErrorPx = Math.max(...errors);
    const meanErrorDeg = meanErrorPx / pxPerDeg;
    const maxErrorDeg = maxErrorPx / pxPerDeg;
    const sorted = [...errors].sort((a, b) => a - b);
    const p90Index = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.9));
    const p90ErrorPx = sorted[p90Index]!;

    return {
      meanErrorPx: Math.round(meanErrorPx),
      maxErrorPx: Math.round(maxErrorPx),
      meanErrorDeg: Math.round(meanErrorDeg * 10) / 10,
      maxErrorDeg: Math.round(maxErrorDeg * 10) / 10,
      p90ErrorPx: Math.round(p90ErrorPx),
      p90ErrorDeg: Math.round((p90ErrorPx / pxPerDeg) * 10) / 10,
      thresholdDeg: CALIBRATION_MAX_ERROR_DEG,
      points: samples.length,
      passed: meanErrorDeg <= CALIBRATION_MAX_ERROR_DEG,
      rows: this.rowErrors(samples, errors, pxPerDeg),
      columns: this.columnErrors(samples, errors, pxPerDeg),
    };
  }

  /**
   * Validation error split by the vertical third of the screen the target sat
   * in, so a calibration that is fine on top but cannot reach the bottom is
   * visible instead of hidden inside one average.
   */
  private rowErrors(
    samples: CalibrationSample[],
    errors: number[],
    pxPerDeg: number,
  ): CalibrationRowError[] {
    const height = typeof window !== "undefined" ? window.innerHeight : 800;
    const groups: Record<CalibrationRow, number[]> = { top: [], middle: [], bottom: [] };

    samples.forEach((sample, index) => {
      const row: CalibrationRow =
        sample.targetY < height / 3
          ? "top"
          : sample.targetY < (height * 2) / 3
            ? "middle"
            : "bottom";
      groups[row].push(errors[index] ?? 0);
    });

    return (["top", "middle", "bottom"] as const).map((row) => {
      const values = groups[row];
      const mean =
        values.length > 0 ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
      const sorted = [...values].sort((a, b) => a - b);
      const p90 =
        sorted.length > 0
          ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.9))]!
          : 0;
      return {
        row,
        meanErrorPx: Math.round(mean),
        maxErrorPx: Math.round(values.length > 0 ? Math.max(...values) : 0),
        meanErrorDeg: Math.round((mean / pxPerDeg) * 10) / 10,
        p90ErrorPx: Math.round(p90),
        p90ErrorDeg: Math.round((p90 / pxPerDeg) * 10) / 10,
        points: values.length,
      };
    });
  }

  /** The same split for screen columns, so a horizontal squeeze is visible. */
  private columnErrors(
    samples: CalibrationSample[],
    errors: number[],
    pxPerDeg: number,
  ): CalibrationRowError[] {
    const width = typeof window !== "undefined" ? window.innerWidth : 1200;
    const groups: Record<CalibrationRow, number[]> = { top: [], middle: [], bottom: [] };

    samples.forEach((sample, index) => {
      const column: CalibrationRow =
        sample.targetX < width / 3 ? "top" : sample.targetX < (width * 2) / 3 ? "middle" : "bottom";
      groups[column].push(errors[index] ?? 0);
    });

    return (["top", "middle", "bottom"] as const).map((column) => {
      const values = groups[column];
      const mean =
        values.length > 0 ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
      const sorted = [...values].sort((a, b) => a - b);
      const p90 =
        sorted.length > 0
          ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.9))]!
          : 0;
      return {
        row: column,
        meanErrorPx: Math.round(mean),
        maxErrorPx: Math.round(values.length > 0 ? Math.max(...values) : 0),
        meanErrorDeg: Math.round((mean / pxPerDeg) * 10) / 10,
        p90ErrorPx: Math.round(p90),
        p90ErrorDeg: Math.round((p90 / pxPerDeg) * 10) / 10,
        points: values.length,
      };
    });
  }

  /** Store validation results with the calibration, for the status badge. */
  public recordValidation(validation: CalibrationValidation): void {
    if (!this.calibrationMetrics) return;
    // The held-out validation points are a better estimate of the spread the
    // user will actually point with than the fit residuals, so sigma is taken
    // from them when they exist (p90 / 1.645 is the normal-consistent sigma).
    if (this.model) {
      const sigma = Math.max(20, validation.p90ErrorPx / 1.645);
      this.model = { ...this.model, sigmaX: sigma, sigmaY: sigma };
    }
    this.calibrationMetrics = {
      ...this.calibrationMetrics,
      validationErrorPx: validation.meanErrorPx,
      validationErrorDeg: validation.meanErrorDeg,
      passed: validation.passed,
      validationRows: validation.rows,
      validationColumns: validation.columns,
      sigmaX: this.model ? Math.round(this.model.sigmaX) : this.calibrationMetrics.sigmaX,
      sigmaY: this.model ? Math.round(this.model.sigmaY) : this.calibrationMetrics.sigmaY,
    };
    this.saveCalibrationToStorage();
  }

  /**
   * Gentle drift correction. A deliberate blink on a control confirms that the
   * user meant to look there, so the difference between the gaze point and the
   * control centre is a measurement of the current offset. A small fraction of
   * it is folded in so the correction converges over several clicks and a
   * single bad click cannot move the cursor.
   */
  public applyConfirmedClick(
    gazeX: number,
    gazeY: number,
    targetCenterX: number,
    targetCenterY: number,
  ): void {
    if (!this._isCalibrated) return;
    const dx = targetCenterX - gazeX;
    const dy = targetCenterY - gazeY;
    if (Math.hypot(dx, dy) > MAX_DRIFT_SIGNAL_PX) return;

    const stepX = clamp(dx * DRIFT_LEARN_RATE, -MAX_DRIFT_STEP_PX, MAX_DRIFT_STEP_PX);
    const stepY = clamp(dy * DRIFT_LEARN_RATE, -MAX_DRIFT_STEP_PX, MAX_DRIFT_STEP_PX);
    this.driftX = clamp(this.driftX + stepX, -MAX_DRIFT_PX, MAX_DRIFT_PX);
    this.driftY = clamp(this.driftY + stepY, -MAX_DRIFT_PX, MAX_DRIFT_PX);
  }

  private saveCalibrationToStorage(): void {
    if (typeof window === "undefined") return;
    try {
      const data = {
        polyCoeffsX: this.polyCoeffsX,
        polyCoeffsY: this.polyCoeffsY,
        model: this.model,
        metrics: this.calibrationMetrics,
        referenceYaw: this.referenceYaw,
        referencePitch: this.referencePitch,
        screenW: window.innerWidth,
        screenH: window.innerHeight,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // localStorage may fail in private mode
    }
  }

  public loadCalibrationFromStorage(): boolean {
    if (typeof window === "undefined") return false;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return false;
      const data = JSON.parse(raw);
      // A model calibration from the reverted estimator cannot drive the old
      // surface; without polynomial coefficients it would point at raw pixels.
      if (data?.metrics?.estimator === "model") {
        localStorage.removeItem(STORAGE_KEY);
        return false;
      }
      if (
        data &&
        Array.isArray(data.polyCoeffsX) &&
        data.polyCoeffsX.length === 6 &&
        Array.isArray(data.polyCoeffsY) &&
        data.polyCoeffsY.length === 6
      ) {
        this.polyCoeffsX = data.polyCoeffsX;
        this.polyCoeffsY = data.polyCoeffsY;
        this.model = isGazeModel(data.model) ? data.model : null;
        // A stored calibration without metrics must not claim a quality score it
        // never measured, and without a recorded validation it never passed one.
        this.calibrationMetrics = data.metrics ?? {
          rmse: 0,
          qualityScore: 0,
          mode: "9-point",
          timestamp: Date.now(),
        };
        this.referenceYaw = typeof data.referenceYaw === "number" ? data.referenceYaw : null;
        this.referencePitch = typeof data.referencePitch === "number" ? data.referencePitch : null;
        this._isCalibrated = true;
        return true;
      }
    } catch {
      // ignore
    }
    return false;
  }

  private baselineAlpha(): number {
    return this.framesSinceReset < GazeEngine.FAST_FRAMES
      ? GazeEngine.FAST_ALPHA
      : GazeEngine.SLOW_ALPHA;
  }

  private adaptBaseline(current: number, baseline: number | null): number {
    if (baseline === null) return current;
    const a = this.baselineAlpha();
    return baseline * (1 - a) + current * a;
  }

  /**
   * Estimates the screen gaze point from face landmarks, blendshapes and head
   * pose.
   */
  public estimateGaze(
    landmarks: LandmarkPoint[],
    blendshapes: BlendshapeItem[] = [],
    headPose: HeadPose | null = null,
  ): GazePoint {
    const now = performance.now();
    const width = typeof window !== "undefined" ? window.innerWidth : 1200;
    const height = typeof window !== "undefined" ? window.innerHeight : 800;
    const halfW = width / 2;
    const halfH = height / 2;

    this.framesSinceReset++;
    if (headPose) {
      this.lastHeadPose = headPose;
      // Calibration frames only: collect a neutral pose across the whole grid.
      if (!this._isCalibrated) {
        this.calibrationPose.yawSum += headPose.yaw;
        this.calibrationPose.pitchSum += headPose.pitch;
        this.calibrationPose.count += 1;
      }
    }

    const blendMap: Record<string, number> = {};
    for (const b of blendshapes) {
      blendMap[b.categoryName] = b.score;
    }

    const blinkLeft = blendMap["eyeBlinkLeft"] ?? 0;
    const blinkRight = blendMap["eyeBlinkRight"] ?? 0;
    const lookDownLeft = blendMap["eyeLookDownLeft"] ?? 0;
    const lookDownRight = blendMap["eyeLookDownRight"] ?? 0;

    // Both eyes must be closed; the threshold is relative to this user's open
    // baseline, and the narrower aperture of a downward look is compensated so
    // looking down can never be mistaken for a blink (or freeze the pointer).
    const eyelid = this.eyelid.update({ blinkLeft, blinkRight, lookDownLeft, lookDownRight });
    this.lastEyelid = eyelid;
    const isBlinking = eyelid.closed;
    const avgBlink = eyelid.strength;

    // While the eyes are closed the iris is hidden, so the raw estimate is
    // meaningless. Hold the last good position instead of letting the cursor
    // shoot off (and possibly onto the wrong control) mid-blink.
    if (isBlinking) {
      return this.buildPoint(
        this.smoothedClientX,
        this.smoothedClientY,
        now,
        0.6,
        true,
        avgBlink,
        true,
        headPose,
        width,
        height,
      );
    }

    const lookOutLeft = blendMap["eyeLookOutLeft"] ?? 0;
    const lookInLeft = blendMap["eyeLookInLeft"] ?? 0;
    const lookOutRight = blendMap["eyeLookOutRight"] ?? 0;
    const lookInRight = blendMap["eyeLookInRight"] ?? 0;
    const lookUpLeft = blendMap["eyeLookUpLeft"] ?? 0;
    const lookUpRight = blendMap["eyeLookUpRight"] ?? 0;

    const avgLookUp = (lookUpLeft + lookUpRight) / 2;
    const avgLookDown = (lookDownLeft + lookDownRight) / 2;

    // Horizontal: mirrored webcam convention
    const rawBlendX = (lookOutRight - lookInRight + (lookInLeft - lookOutLeft)) / 2;
    // Vertical: scale up naturally-attenuated upward scores
    const rawBlendY = avgLookDown * 1.0 - avgLookUp * 2.2;

    this.restingBlendX = this.adaptBaseline(rawBlendX, this.restingBlendX);
    this.restingBlendY = this.adaptBaseline(rawBlendY, this.restingBlendY);
    const blendGazeX = rawBlendX - this.restingBlendX;
    const blendGazeY = rawBlendY - this.restingBlendY;

    // 2. Pupil-to-Canthus Ratio (PCR) with head roll compensation
    let irisDeltaX = 0;
    let irisDeltaY = 0;
    let hasIris = false;

    if (landmarks.length >= 478) {
      const leftIris = landmarks[468]!;
      const rightIris = landmarks[473]!;
      const leftOuter = landmarks[33]!;
      const leftInner = landmarks[133]!;
      const rightInner = landmarks[362]!;
      const rightOuter = landmarks[263]!;
      const leftUpper = landmarks[159]!;
      const leftLower = landmarks[145]!;
      const rightUpper = landmarks[386]!;
      const rightLower = landmarks[374]!;

      const leftMidX = (leftOuter.x + leftInner.x) / 2;
      const leftMidY = (leftOuter.y + leftInner.y) / 2;
      const leftEyeWidth = Math.max(
        0.005,
        Math.hypot(leftInner.x - leftOuter.x, leftInner.y - leftOuter.y),
      );
      const leftEyeHeight = Math.max(
        0.003,
        Math.hypot(leftUpper.x - leftLower.x, leftUpper.y - leftLower.y),
      );

      const rightMidX = (rightOuter.x + rightInner.x) / 2;
      const rightMidY = (rightOuter.y + rightInner.y) / 2;
      const rightEyeWidth = Math.max(
        0.005,
        Math.hypot(rightOuter.x - rightInner.x, rightOuter.y - rightInner.y),
      );
      const rightEyeHeight = Math.max(
        0.003,
        Math.hypot(rightUpper.x - rightLower.x, rightUpper.y - rightLower.y),
      );

      const rollAngle = Math.atan2(rightOuter.y - leftOuter.y, rightOuter.x - leftOuter.x);
      const cosRoll = Math.cos(-rollAngle);
      const sinRoll = Math.sin(-rollAngle);

      const lDx = (leftIris.x - leftMidX) / leftEyeWidth;
      const lDy = (leftIris.y - leftMidY) / leftEyeHeight;
      const lRotX = lDx * cosRoll - lDy * sinRoll;
      const lRotY = lDx * sinRoll + lDy * cosRoll;

      const rDx = (rightIris.x - rightMidX) / rightEyeWidth;
      const rDy = (rightIris.y - rightMidY) / rightEyeHeight;
      const rRotX = rDx * cosRoll - rDy * sinRoll;
      const rRotY = rDx * sinRoll + rDy * cosRoll;

      const avgIrisXOffset = (lRotX + rRotX) / 2;
      const avgIrisYOffset = (lRotY + rRotY) / 2;

      this.restingIrisX = this.adaptBaseline(avgIrisXOffset, this.restingIrisX);
      this.restingIrisY = this.adaptBaseline(avgIrisYOffset, this.restingIrisY);

      irisDeltaX = -(avgIrisXOffset - this.restingIrisX) * 3.8;
      const rawIrisY = (avgIrisYOffset - this.restingIrisY) * 3.6;
      irisDeltaY = rawIrisY < 0 ? rawIrisY * 1.5 : rawIrisY;
      hasIris = true;
    }

    // 3. Head rotation. When the model supplies a pose, rotation is applied in
    // degrees after calibration (below) rather than through the old nose-offset
    // heuristic, so the two cannot double count.
    let deltaPitch = 0;
    let deltaYaw = 0;

    if (!headPose && landmarks.length > 168) {
      const noseTip = landmarks[1]!;
      const headCenter = landmarks[168]!;

      const currentPitch = noseTip.y - headCenter.y;
      const currentYaw = noseTip.x - headCenter.x;

      this.restingPitch = this.adaptBaseline(currentPitch, this.restingPitch);
      this.restingYaw = this.adaptBaseline(currentYaw, this.restingYaw);

      const rawPitch = (currentPitch - this.restingPitch) * 4.0;
      deltaPitch = rawPitch < 0 ? rawPitch * 1.4 : rawPitch;
      deltaYaw = -(currentYaw - this.restingYaw) * 3.5;
    }

    // 4. Multi-modal sensor fusion
    const scales = SENSITIVITY_SCALES[this.sensitivity];
    let netDeltaX: number;
    let netDeltaY: number;

    if (hasIris) {
      netDeltaX = blendGazeX * 0.38 + irisDeltaX * 0.38 + deltaYaw * 0.24;
      netDeltaY = blendGazeY * 0.38 + irisDeltaY * 0.38 + deltaPitch * 0.24;
    } else {
      netDeltaX = blendGazeX * 0.65 + deltaYaw * 0.35;
      netDeltaY = blendGazeY * 0.65 + deltaPitch * 0.35;
    }

    if (netDeltaY < 0) {
      netDeltaY *= 1.42;
    }

    // 5. Map to uncorrected screen coordinates
    let rawClientX = halfW + netDeltaX * (width * 0.48) * scales.multiplierX;
    let rawClientY = halfH + netDeltaY * (height * 0.48) * scales.multiplierY;

    this.lastUncorrectedX = rawClientX;
    this.lastUncorrectedY = rawClientY;

    // 5b. Measured feature model. When calibration produced one and it won the
    // head-to-head comparison, it replaces the hand-tuned fusion entirely: the
    // features are already standardised and the regression was fitted to the
    // user's own targets, so re-applying gain multipliers on top would be
    // double correction.
    const frameFeatures = extractGazeFeatures(landmarks, blendshapes, headPose);
    this.lastFeatures = frameFeatures;
    const usingModel =
      !!this.model &&
      this.estimatorPreference !== "legacy" &&
      frameFeatures !== null &&
      !this.headPointing;
    if (usingModel && this.model && frameFeatures) {
      const predicted = predictGazePoint(this.model, frameFeatures, width, height);
      if (predicted) {
        rawClientX = predicted.x;
        rawClientY = predicted.y;
        this.lastUncorrectedX = rawClientX;
        this.lastUncorrectedY = rawClientY;
      }
    }

    // 6. Optional head pointing replaces the eye estimate entirely: rotation of
    // the head since the neutral pose is the pointer, so a user who cannot hold
    // their eyes still can still point. The eye calibration surface is skipped
    // because it maps eyes, not head rotation. When the model has no pose, the
    // eye estimate is used and the debug overlay says so.
    const usingHeadPointing = this.headPointing && !!headPose;
    if (usingHeadPointing && headPose) {
      if (!this.headPointingReference) {
        this.headPointingReference = headPose;
      }
      const offset = headPointingOffset(headPose, this.headPointingReference, {
        pxPerDeg: pixelsPerDegree(width),
        gain: this.headPointingGain,
      });
      rawClientX = halfW + offset.dx;
      rawClientY = halfH + offset.dy;
    } else if (!usingModel && this._isCalibrated && this.polyCoeffsX && this.polyCoeffsY) {
      // 6a. Polynomial calibration transform
      const corrected = this.predict(
        this.polyCoeffsX,
        this.polyCoeffsY,
        rawClientX,
        rawClientY,
        halfW,
        halfH,
      );
      rawClientX = corrected.x;
      rawClientY = corrected.y;
    }

    // 6b. Head movement after calibration. A rotation of the head turns the
    // face, not the eye in its socket, so the looked-at point moves by the same
    // angle; adding that delta back keeps the cursor on the same control when
    // the user shifts their head. Skipped in head-pointing mode, where head
    // rotation is already the pointer.
    if (
      !usingHeadPointing &&
      !usingModel &&
      !this.magicPointing &&
      this._isCalibrated &&
      headPose
    ) {
      if (this.referenceYaw === null || this.referencePitch === null) {
        this.referenceYaw = headPose.yaw;
        this.referencePitch = headPose.pitch;
      }
      const pxPerDeg = pixelsPerDegree(width);
      const yawDelta = clamp(
        headPose.yaw - this.referenceYaw,
        -MAX_HEAD_COMPENSATION_DEG,
        MAX_HEAD_COMPENSATION_DEG,
      );
      const pitchDelta = clamp(
        headPose.pitch - this.referencePitch,
        -MAX_HEAD_COMPENSATION_DEG,
        MAX_HEAD_COMPENSATION_DEG,
      );
      rawClientX += yawDelta * pxPerDeg;
      rawClientY += pitchDelta * pxPerDeg;
    }

    // 6b2. MAGIC pointing: the gaze point picks the region and head rotation
    // moves within it. The clamp keeps the coarse signal in charge.
    if (this.magicPointing) {
      if (!this.magicReference) this.magicReference = headPose ?? this.lastHeadPose;
      const magic = magicPointing(
        { x: rawClientX, y: rawClientY },
        headPose ?? this.lastHeadPose,
        this.magicReference,
        { pxPerDeg: pixelsPerDegree(width), regionRadiusPx: Math.max(120, this.sigmaPx * 2) },
      );
      rawClientX = magic.x;
      rawClientY = magic.y;
    }

    // 6c. Recenter translation (applied after calibration).
    if (this.recenterPending) {
      this.offsetX = halfW - rawClientX;
      this.offsetY = halfH - rawClientY;
      this.recenterPending = false;
    }

    // 6d. Accumulated drift correction from confirmed clicks.
    rawClientX += this.offsetX + this.driftX;
    rawClientY += this.offsetY + this.driftY;

    // Allow a small extrapolation past the fitted range and the screen edge
    // instead of clamping at the outermost calibration row. Clamping early was
    // what kept the pointer short of the bottom; the drawn point is clamped to
    // the viewport after filtering.
    const extrapolatedX = clamp(
      rawClientX,
      -width * EXTRAPOLATION_FRACTION,
      width * (1 + EXTRAPOLATION_FRACTION),
    );
    const extrapolatedY = clamp(
      rawClientY,
      -height * EXTRAPOLATION_FRACTION,
      height * (1 + EXTRAPOLATION_FRACTION),
    );

    // 7. Median pre-filter, One Euro filter, then the fixation deadzone.
    const medianPoint = this.median.filter(extrapolatedX, extrapolatedY);
    const smoothed = this.filter.filter(medianPoint.x, medianPoint.y, now);
    const fixed = this.deadzone.update(smoothed.x, smoothed.y);

    this.smoothedClientX = clamp(fixed.x, 0, width);
    this.smoothedClientY = clamp(fixed.y, 0, height);

    return this.buildPoint(
      this.smoothedClientX,
      this.smoothedClientY,
      now,
      landmarks.length > 0 ? 0.98 : 0,
      false,
      avgBlink,
      fixed.fixating,
      headPose,
      width,
      height,
    );
  }

  private buildPoint(
    clientX: number,
    clientY: number,
    timestamp: number,
    confidence: number,
    isBlinking: boolean,
    blinkStrength: number,
    fixating: boolean,
    headPose: HeadPose | null,
    width: number,
    height: number,
  ): GazePoint {
    return {
      featureVector: this.lastFeatures,
      x: clientX / width,
      y: clientY / height,
      clientX: Math.round(clientX),
      clientY: Math.round(clientY),
      rawClientX: Math.round(this.lastUncorrectedX),
      rawClientY: Math.round(this.lastUncorrectedY),
      timestamp,
      confidence,
      isBlinking,
      blinkStrength,
      fixating,
      eyelidOpenness: this.lastEyelid.openness,
      lookingDown: this.lastEyelid.lookingDown,
      headYaw: headPose?.yaw ?? this.lastHeadPose?.yaw ?? 0,
      headPitch: headPose?.pitch ?? this.lastHeadPose?.pitch ?? 0,
      headRoll: headPose?.roll ?? this.lastHeadPose?.roll ?? 0,
    };
  }
}
