// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { GazeEngine, pixelsPerDegree } from "@/lib/eye-tracking/gaze-engine";
import { CALIBRATION_MAX_ERROR_DEG, type CalibrationSample } from "@/lib/eye-tracking/types";

const W = 1024;
const H = 768;

const GRID = [
  [0.1, 0.12],
  [0.5, 0.12],
  [0.9, 0.12],
  [0.1, 0.5],
  [0.5, 0.5],
  [0.9, 0.5],
  [0.1, 0.88],
  [0.5, 0.88],
  [0.9, 0.88],
];

const VALIDATION = [
  [0.3, 0.3],
  [0.7, 0.3],
  [0.3, 0.7],
  [0.7, 0.7],
];

/**
 * The camera "sees" the target slightly compressed and shifted. An affine map in
 * normalized screen coordinates is exactly representable by the polynomial.
 */
function measuredFor(targetX: number, targetY: number, shiftX = 0, shiftY = 0) {
  return { measuredX: targetX * 0.9 + 40 + shiftX, measuredY: targetY * 0.9 + 30 + shiftY };
}

function samplesFor(points: number[][], shiftX = 0, shiftY = 0): CalibrationSample[] {
  return points.map(([fx, fy]) => {
    const targetX = fx! * W;
    const targetY = fy! * H;
    const measured = measuredFor(targetX, targetY, shiftX, shiftY);
    return { targetX, targetY, ...measured };
  });
}

describe("calibration fit", () => {
  beforeEach(() => {
    localStorage.clear();
    Object.defineProperty(window, "innerWidth", { configurable: true, value: W });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: H });
  });

  it("fits a nine point calibration with no residual on an exact mapping", () => {
    const engine = new GazeEngine();
    const metrics = engine.applyCalibrationData(samplesFor(GRID), "9-point");
    expect(engine.isCalibrated).toBe(true);
    expect(metrics.rmse).toBeLessThan(3);
    expect(metrics.mode).toBe("9-point");
    expect(metrics.samplesUsed).toBe(GRID.length);
  });

  it("requires at least five samples", () => {
    const engine = new GazeEngine();
    expect(() => engine.applyCalibrationData(samplesFor(GRID.slice(0, 4)))).toThrow();
  });

  it("rejects a wild sample and keeps the surface accurate", () => {
    const engine = new GazeEngine();
    const samples = samplesFor(GRID);
    // One point was sampled while the user glanced away.
    samples[4] = {
      targetX: 0.5 * W,
      targetY: 0.5 * H,
      measuredX: 20,
      measuredY: 20,
    };

    const metrics = engine.applyCalibrationData(samples, "9-point");
    expect(metrics.samplesUsed).toBeLessThan(samples.length);
    expect(metrics.rmse).toBeLessThan(25);

    const validation = engine.validateCalibration(samplesFor(VALIDATION));
    expect(validation?.passed).toBe(true);
  });

  it("loads and clears a saved calibration", () => {
    const engine = new GazeEngine();
    engine.applyCalibrationData(samplesFor(GRID), "9-point");

    const restored = new GazeEngine();
    expect(restored.isCalibrated).toBe(true);

    restored.resetCalibration();
    expect(restored.isCalibrated).toBe(false);
    expect(new GazeEngine().isCalibrated).toBe(false);
  });
});

describe("calibration validation", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("reports a passing error for an accurate calibration", () => {
    const engine = new GazeEngine();
    engine.applyCalibrationData(samplesFor(GRID), "9-point");

    const validation = engine.validateCalibration(samplesFor(VALIDATION));
    expect(validation).not.toBeNull();
    expect(validation!.points).toBe(VALIDATION.length);
    expect(validation!.meanErrorPx).toBeLessThan(5);
    expect(validation!.meanErrorDeg).toBeLessThan(CALIBRATION_MAX_ERROR_DEG);
    expect(validation!.passed).toBe(true);
  });

  it("fails a calibration that does not generalise to held-out points", () => {
    const engine = new GazeEngine();
    engine.applyCalibrationData(samplesFor(GRID), "9-point");

    // The user moved far after calibrating.
    const validation = engine.validateCalibration(samplesFor(VALIDATION, 200, 120));
    expect(validation).not.toBeNull();
    expect(validation!.meanErrorPx).toBeGreaterThan(150);
    expect(validation!.meanErrorDeg).toBeGreaterThan(CALIBRATION_MAX_ERROR_DEG);
    expect(validation!.passed).toBe(false);
  });

  it("expresses pixel error in degrees consistently", () => {
    const engine = new GazeEngine();
    engine.applyCalibrationData(samplesFor(GRID), "9-point");
    const validation = engine.validateCalibration(samplesFor(VALIDATION, 160, 0))!;

    const expectedDeg = validation.meanErrorPx / pixelsPerDegree(W);
    expect(validation.meanErrorDeg).toBeCloseTo(expectedDeg, 0);
    expect(validation.thresholdDeg).toBe(CALIBRATION_MAX_ERROR_DEG);
  });

  it("returns null before any calibration exists", () => {
    const engine = new GazeEngine();
    expect(engine.validateCalibration(samplesFor(VALIDATION))).toBeNull();
  });

  it("returns null when no validation samples were collected", () => {
    const engine = new GazeEngine();
    engine.applyCalibrationData(samplesFor(GRID), "9-point");
    expect(engine.validateCalibration([])).toBeNull();
  });

  it("records the validation result with the calibration", () => {
    const engine = new GazeEngine();
    engine.applyCalibrationData(samplesFor(GRID), "9-point");
    const validation = engine.validateCalibration(samplesFor(VALIDATION, 200, 0))!;
    engine.recordValidation(validation);

    expect(engine.metrics?.validationErrorPx).toBe(validation.meanErrorPx);
    expect(engine.metrics?.validationErrorDeg).toBe(validation.meanErrorDeg);
    expect(engine.metrics?.passed).toBe(false);
  });
});

describe("cancelling a recalibration", () => {
  beforeEach(() => {
    localStorage.clear();
    Object.defineProperty(window, "innerWidth", { configurable: true, value: W });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: H });
  });

  it("suspends the working surface while new samples are collected", () => {
    const engine = new GazeEngine();
    engine.applyCalibrationData(samplesFor(GRID), "9-point");

    engine.suspendCalibration();
    expect(engine.isCalibrated).toBe(false);
    expect(engine.metrics).toBeNull();
    expect(engine.mapUncorrected(500, 400)).toBeNull();
  });

  it("restores the previous surface when the dialog is cancelled", () => {
    const engine = new GazeEngine();
    engine.applyCalibrationData(samplesFor(GRID), "9-point");
    const before = engine.validateCalibration(samplesFor(VALIDATION))!;

    engine.suspendCalibration();
    expect(engine.resumeCalibration()).toBe(true);

    expect(engine.isCalibrated).toBe(true);
    expect(engine.metrics?.mode).toBe("9-point");
    const after = engine.validateCalibration(samplesFor(VALIDATION))!;
    expect(after.meanErrorPx).toBeCloseTo(before.meanErrorPx, 6);
    expect(after.passed).toBe(true);
  });

  it("reports nothing to restore when no calibration existed", () => {
    const engine = new GazeEngine();
    engine.suspendCalibration();
    expect(engine.resumeCalibration()).toBe(false);
    expect(engine.isCalibrated).toBe(false);
  });

  it("does not resurrect a calibration that was explicitly reset", () => {
    const engine = new GazeEngine();
    engine.applyCalibrationData(samplesFor(GRID), "9-point");
    engine.suspendCalibration();
    engine.resetCalibration();
    expect(engine.resumeCalibration()).toBe(false);
    expect(engine.isCalibrated).toBe(false);
  });

  it("keeps the newly fitted surface after a completed recalibration", () => {
    const engine = new GazeEngine();
    engine.applyCalibrationData(samplesFor(GRID), "9-point");
    engine.suspendCalibration();
    engine.applyCalibrationData(samplesFor(GRID, 120, 90), "9-point");

    const fitted = engine.validateCalibration(samplesFor(VALIDATION, 120, 90))!;
    expect(fitted.passed).toBe(true);
    // The suspended (pre-shift) surface is gone, not restorable on cancel.
    expect(engine.resumeCalibration()).toBe(false);
  });
});

describe("drift correction", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("learns a small part of the click error and clamps the total", () => {
    const engine = new GazeEngine();
    engine.applyCalibrationData(samplesFor(GRID), "9-point");
    expect(engine.driftOffset).toEqual({ x: 0, y: 0 });

    engine.applyConfirmedClick(500, 400, 540, 400);
    expect(engine.driftOffset.x).toBeGreaterThan(0);
    expect(engine.driftOffset.x).toBeLessThanOrEqual(10);

    for (let i = 0; i < 200; i++) {
      engine.applyConfirmedClick(500, 400, 600, 400);
    }
    // Phase 5 caps learned drift at 60 px, not the old 90 px.
    expect(engine.driftOffset.x).toBe(60);

    engine.resetDrift();
    expect(engine.driftOffset).toEqual({ x: 0, y: 0 });
  });

  it("ignores a click that is far away, so a mis-click cannot move the cursor", () => {
    const engine = new GazeEngine();
    engine.applyCalibrationData(samplesFor(GRID), "9-point");
    engine.applyConfirmedClick(100, 100, 900, 700);
    expect(engine.driftOffset).toEqual({ x: 0, y: 0 });
  });

  it("does nothing before calibration", () => {
    const engine = new GazeEngine();
    engine.applyConfirmedClick(500, 400, 540, 400);
    expect(engine.driftOffset).toEqual({ x: 0, y: 0 });
  });
});
