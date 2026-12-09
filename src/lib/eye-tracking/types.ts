/**
 * Types and configurations for Ableo's Eye Tracking & Gaze Navigation System.
 * Designed for users with severe motor disabilities, ALS, quadriplegia, or spinal injuries.
 */

export type GazeSensitivity = "low" | "medium" | "high";

export type EyeTrackingClickMode = "dwell" | "blink" | "both";

export type EyeTrackingStatus =
  | "idle"
  | "requesting_permission"
  | "initializing"
  | "loading_model"
  | "tracking"
  | "calibrating"
  | "low_confidence"
  | "paused"
  | "error";

/**
 * Eye mode always calibrates on the 9-point grid. The extra values are kept so
 * an older saved calibration still parses, but new calibrations are "9-point".
 */
export type CalibrationMode = "5-point" | "9-point" | "13-point";

export type CalibrationSample = {
  targetX: number;
  targetY: number;
  measuredX: number;
  measuredY: number;
  /** Feature vector of the frame, when the feature model is being used. */
  features?: number[] | undefined;
};

export type CalibrationMetrics = {
  rmse: number; // Root Mean Square Error in pixels, on the fitted points
  qualityScore: number; // 0 to 100%
  mode: CalibrationMode;
  timestamp: number;
  /** Mean error measured on held-out validation targets, in pixels. */
  validationErrorPx?: number;
  /** The same error expressed in degrees of visual angle (approximate). */
  validationErrorDeg?: number;
  /** Whether the validation error met the accuracy target. */
  passed?: boolean;
  /** Calibration points kept after outlier rejection. */
  samplesUsed?: number;
  /** Held-out validation error per screen row, when validation was run. */
  validationRows?: CalibrationRowError[];
  /** Held-out validation error per screen column, when validation was run. */
  validationColumns?: CalibrationRowError[];
  /** Fitted pixels per normalized unit of horizontal/vertical gaze. */
  gainX?: number;
  gainY?: number;
  /** Which estimator the calibration actually kept. */
  estimator?: "model" | "legacy";
  /** LOO cross-validation error of the fitted feature model, in px / degrees. */
  cvErrorPx?: number;
  cvP90ErrorPx?: number;
  cvP90ErrorDeg?: number;
  cvDegree?: 1 | 2;
  cvLambda?: number;
  /** Measured 1-sigma error spread per axis, in px, used for selection. */
  sigmaX?: number | undefined;
  sigmaY?: number | undefined;
  /** Head-to-head comparison on the same held-out frames. */
  modelErrorPx?: number | undefined;
  legacyErrorPx?: number | undefined;
};

export type CalibrationRow = "top" | "middle" | "bottom";

/** Held-out validation error for one screen row. */
export type CalibrationRowError = {
  row: CalibrationRow;
  meanErrorPx: number;
  maxErrorPx: number;
  meanErrorDeg: number;
  /** 90th-percentile error for this row/column, in px and degrees. */
  p90ErrorPx?: number;
  p90ErrorDeg?: number;
  points: number;
};

export type CalibrationValidation = {
  meanErrorPx: number;
  maxErrorPx: number;
  meanErrorDeg: number;
  maxErrorDeg: number;
  /** 90th-percentile error: one bad point must not define the accuracy. */
  p90ErrorPx: number;
  p90ErrorDeg: number;
  thresholdDeg: number;
  points: number;
  passed: boolean;
  /** Error split by the vertical third of the screen the target was in. */
  rows: CalibrationRowError[];
  /** Error split by the horizontal third of the screen the target was in. */
  columns: CalibrationRowError[];
};

/**
 * Above this mean validation error the calibration is not good enough to drive
 * a cursor, and the user is asked to calibrate again.
 *
 * ~3 degrees of visual angle is roughly 110 px on a 1920 px desktop monitor at
 * 60 cm. A webcam cannot do much better than a few degrees, so the threshold is
 * deliberately at the edge of what the hardware can reach.
 */
export const CALIBRATION_MAX_ERROR_DEG = 3;

/**
 * The feature model is not trusted for direct pointing above this 90th
 * percentile error; chips and MAGIC pointing are offered instead.
 */
export const GAZE_MODEL_MAX_P90_DEG = 4;

export type EyeTrackingConfig = {
  enabled: boolean;
  dwellTimeMs: number;
  dwellRadiusPx: number;
  sensitivity: GazeSensitivity;
  showPointer: boolean;
  showCameraPreview: boolean;
  edgeScrollEnabled: boolean;
  clickMode: EyeTrackingClickMode;
  smoothingFactor: number; // 0.1 to 0.5 (lower = smoother, higher = snappier)
  calibrationMode: CalibrationMode;
  /** How far from the gaze point a control may be and still be snapped to. */
  snapRadiusPx: number;
  /** Show raw/smoothed gaze, snapped target, error estimate and blink state. */
  showDebugOverlay: boolean;
  /**
   * How long a deliberate blink must be held before it activates the frozen
   * target. Ordinary blinks are shorter and are ignored. Adjustable.
   */
  blinkHoldMs: number;
  /** Height of the top and bottom gaze-scrolling bands, in px. */
  edgeScrollBandPx: number;
  /** Pixels scrolled per animation frame while gazing in a band. */
  edgeScrollStepPx: number;
  /** Drive the pointer with head rotation instead of the eyes. */
  headPointingEnabled: boolean;
  /** Announce the highlighted control to screen readers as it changes. */
  announceTargets: boolean;
  /** Two large dwellable scroll buttons on the right edge. */
  scrollRailEnabled: boolean;
  /**
   * MAGIC-style fallback: gaze picks the region, head movement refines within
   * it. Worth turning on when the measured error stays above the target.
   */
  magicPointingEnabled: boolean;
  /** Which estimator to use; "auto" keeps whichever won the comparison. */
  estimatorPreference: "auto" | "legacy" | "model";
};

export const DEFAULT_EYE_TRACKING_CONFIG: EyeTrackingConfig = {
  enabled: false,
  // Dwell is the default: it needs no extra action beyond looking at a control,
  // and it only starts once the fixation is locked.
  dwellTimeMs: 1200,
  dwellRadiusPx: 55,
  sensitivity: "medium",
  showPointer: true,
  showCameraPreview: true,
  edgeScrollEnabled: true,
  clickMode: "dwell",
  smoothingFactor: 0.25,
  calibrationMode: "9-point",
  snapRadiusPx: 100,
  showDebugOverlay: false,
  blinkHoldMs: 450,
  edgeScrollBandPx: 72,
  edgeScrollStepPx: 14,
  headPointingEnabled: false,
  announceTargets: true,
  scrollRailEnabled: false,
  magicPointingEnabled: false,
  estimatorPreference: "legacy",
};

/** Selectable deliberate-blink hold durations, in ms. */
export const BLINK_HOLD_OPTIONS = [
  { value: 350, label: "350 ms (quick)" },
  { value: 450, label: "450 ms (standard)" },
  { value: 650, label: "650 ms (steady)" },
  { value: 900, label: "900 ms (very steady)" },
] as const;

export const SENSITIVITY_SCALES: Record<
  GazeSensitivity,
  { multiplierX: number; multiplierY: number }
> = {
  low: { multiplierX: 2.2, multiplierY: 2.6 },
  medium: { multiplierX: 3.2, multiplierY: 3.6 },
  high: { multiplierX: 4.5, multiplierY: 4.8 },
};

export type GazePoint = {
  x: number;
  y: number;
  clientX: number;
  clientY: number;
  /** Gaze mapped to the screen before calibration and drift correction. */
  rawClientX: number;
  rawClientY: number;
  timestamp: number;
  confidence: number;
  isBlinking: boolean;
  blinkStrength: number;
  /** True while the fixation deadzone is holding the cursor still. */
  fixating: boolean;
  /** 1 = eyelids wide open, 0 = closed (after downward compensation). */
  eyelidOpenness: number;
  /** The eyes are aimed down, where the visible eyelid aperture is narrower. */
  lookingDown: boolean;
  headYaw: number;
  headPitch: number;
  headRoll: number;
  /** Raw estimator features for this frame, used by calibration collection. */
  featureVector?: number[] | null;
};

export type DwellTarget = {
  element: HTMLElement | null;
  startTime: number;
  progress: number; // 0 to 1
  x: number;
  y: number;
};
