/**
 * Live tracking quality, split into two things users conflate:
 *
 *   1. Conditions — is the face visible, centred, lit and facing the camera?
 *   2. Accuracy — how far off the calibrated gaze estimate actually is.
 *
 * A perfect-looking face on a badly calibrated session is still inaccurate, and
 * a well-calibrated session in a dark room still loses the face. Keeping the two
 * apart means the panel never claims good accuracy just because the webcam can
 * see a face, and never blames the lighting for a calibration error.
 *
 * Error is only ever reported in pixels and approximate degrees. A single
 * webcam cannot measure the user's viewing distance reliably, so no centimetre
 * figure is produced here.
 */

export type TrackingQualityLevel = "good" | "fair" | "poor";

export type CalibrationAccuracy = {
  /** Mean held-out validation error in pixels, or null when not validated. */
  errorPx: number | null;
  /** The same error in approximate degrees of visual angle. */
  errorDeg: number | null;
  /** Whether the error was measured on held-out targets (not the fit). */
  validated: boolean;
  /** Whether the mean error met the accuracy target. */
  passed: boolean | null;
  /** Target threshold in approximate degrees. */
  thresholdDeg: number;
};

export type TrackingQuality = {
  /** 0..100 conditions score; face and lighting only, never accuracy. */
  score: number;
  level: TrackingQualityLevel;
  /** Human-readable problems, worst first. */
  issues: string[];
  /** Face width as a fraction of the camera frame. */
  faceWidth: number;
  headYaw: number;
  headPitch: number;
  headRoll: number;
  /** Average frame brightness, 0..255, or null when not sampled yet. */
  luma: number | null;
  calibrated: boolean;
  /** Accuracy of the current calibration, kept separate from the score. */
  accuracy: CalibrationAccuracy;
};

export type TrackingQualityInput = {
  faceDetected: boolean;
  /** Face width / camera frame width, 0..1. */
  faceWidth: number;
  /** Face centre in the camera frame, 0..1 (0.5 is centred). */
  faceCenterX: number;
  faceCenterY: number;
  headYaw: number;
  headPitch: number;
  headRoll: number;
  luma: number | null;
  blinking: boolean;
  calibrated: boolean;
  /** Held-out validation error in pixels, if the user ran validation. */
  validationErrorPx: number | null;
  /** The same error in approximate degrees. */
  validationErrorDeg: number | null;
  /** Whether the current calibration passed validation. */
  validationPassed?: boolean | null;
  thresholdDeg: number;
};

/** Brightness below this reads as a dim room on a typical webcam. */
export const LUMA_DARK = 52;
/** Above this the sensor is clipping, usually from a window behind the user. */
export const LUMA_BRIGHT = 222;

/** Short, honest description of the accuracy block for a status line. */
export function describeAccuracy(accuracy: CalibrationAccuracy): string {
  if (!accuracy.validated || accuracy.errorPx === null) {
    return "Accuracy not measured yet — run validation";
  }
  const deg = accuracy.errorDeg === null ? "" : ` (≈ ${accuracy.errorDeg.toFixed(1)}° approx.)`;
  return `Measured error ±${Math.round(accuracy.errorPx)} px${deg}`;
}

function emptyAccuracy(thresholdDeg: number): CalibrationAccuracy {
  return {
    errorPx: null,
    errorDeg: null,
    validated: false,
    passed: null,
    thresholdDeg,
  };
}

export function emptyQuality(thresholdDeg = 3): TrackingQuality {
  return {
    score: 0,
    level: "poor",
    issues: ["No face detected — face the camera"],
    faceWidth: 0,
    headYaw: 0,
    headPitch: 0,
    headRoll: 0,
    luma: null,
    calibrated: false,
    accuracy: emptyAccuracy(thresholdDeg),
  };
}

export function computeTrackingQuality(input: TrackingQualityInput): TrackingQuality {
  const accuracy: CalibrationAccuracy = {
    errorPx: input.validationErrorPx,
    errorDeg: input.validationErrorDeg,
    validated: input.validationErrorPx !== null,
    passed: input.validationPassed ?? null,
    thresholdDeg: input.thresholdDeg,
  };

  if (!input.faceDetected) {
    return { ...emptyQuality(input.thresholdDeg), calibrated: input.calibrated, accuracy };
  }

  let score = 100;
  const issues: Array<{ text: string; penalty: number }> = [];

  const add = (text: string, penalty: number) => {
    issues.push({ text, penalty });
    score -= penalty;
  };

  if (input.faceWidth < 0.16) {
    add("Move closer to the camera", 32);
  } else if (input.faceWidth > 0.58) {
    add("Move a little further from the camera", 24);
  }

  if (Math.abs(input.headYaw) > 26) {
    add("Face the screen more directly", 26);
  } else if (Math.abs(input.headYaw) > 16) {
    add("Turn your head slightly toward the screen", 10);
  }

  if (Math.abs(input.headPitch) > 22) {
    add("Hold your head level", 16);
  }

  if (Math.abs(input.headRoll) > 18) {
    add("Straighten your head", 10);
  }

  if (Math.abs(input.faceCenterX - 0.5) > 0.22 || Math.abs(input.faceCenterY - 0.5) > 0.25) {
    add("Centre your face in the camera", 14);
  }

  if (input.luma !== null) {
    if (input.luma < LUMA_DARK) {
      add("The room looks dark — add light in front of you", 26);
    } else if (input.luma > LUMA_BRIGHT) {
      add("Very bright background — avoid backlight", 14);
    }
  }

  // Calibration state is shown in the accuracy block, not folded into the
  // conditions score, so "face is fine" and "gaze is accurate" stay distinct.
  if (!input.calibrated) {
    issues.push({ text: "Not calibrated — gaze will not reach the whole screen", penalty: 0 });
  } else if (accuracy.passed === false) {
    issues.push({ text: "Calibration error is above target — recalibrate", penalty: 0 });
  }

  if (input.blinking) {
    // A blink is momentary; it is information, not a defect.
    issues.push({ text: "Eyes closed — selection paused", penalty: 0 });
  }

  issues.sort((a, b) => b.penalty - a.penalty);
  const bounded = Math.max(0, Math.min(100, Math.round(score)));

  return {
    score: bounded,
    level: bounded >= 80 ? "good" : bounded >= 55 ? "fair" : "poor",
    issues: issues.map((issue) => issue.text),
    faceWidth: input.faceWidth,
    headYaw: input.headYaw,
    headPitch: input.headPitch,
    headRoll: input.headRoll,
    luma: input.luma,
    calibrated: input.calibrated,
    accuracy,
  };
}
