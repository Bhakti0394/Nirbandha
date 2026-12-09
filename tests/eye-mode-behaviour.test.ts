// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import {
  CALIBRATION_POINT_COUNT,
  CALIBRATION_POINTS,
  EYE_CALIBRATION_MODE,
  VALIDATION_POINT_COUNT,
  VALIDATION_POINTS,
  sameTarget,
} from "@/lib/eye-tracking/calibration-plan";
import {
  HAND_MODE_ATTRIBUTE,
  HAND_MODE_CONFLICT_MESSAGE,
  isHandModeActive,
} from "@/lib/eye-tracking/eye-mode-guard";
import {
  FACE_LANDMARKER_CANCELLED,
  isFaceLandmarkerCancelled,
} from "@/lib/eye-tracking/face-landmarker-wrapper";
import {
  computeTrackingQuality,
  describeAccuracy,
  emptyQuality,
} from "@/lib/eye-tracking/gaze-quality";
import { BlinkGate } from "@/lib/eye-tracking/gaze-selection";
import {
  DEFAULT_HEAD_POINTING_GAIN,
  MAX_HEAD_POINTING_DEG,
  headPointingLabel,
  headPointingOffset,
} from "@/lib/eye-tracking/head-pointing";
import { isInScrollBand, scrollBandAt, scrollDelta } from "@/lib/eye-tracking/scroll-bands";

describe("fixed calibration plan", () => {
  it("always calibrates on nine unique points", () => {
    expect(CALIBRATION_POINT_COUNT).toBe(9);
    expect(new Set(CALIBRATION_POINTS.map((p) => `${p.fx},${p.fy}`)).size).toBe(9);
  });

  it("validates on six held-out points that are not calibration targets", () => {
    expect(VALIDATION_POINT_COUNT).toBe(6);
    for (const validation of VALIDATION_POINTS) {
      for (const calibration of CALIBRATION_POINTS) {
        expect(sameTarget(validation, calibration)).toBe(false);
      }
    }
  });

  it("keeps every target inside the screen with a margin for the ring", () => {
    for (const point of [...CALIBRATION_POINTS, ...VALIDATION_POINTS]) {
      expect(point.fx).toBeGreaterThanOrEqual(0.05);
      expect(point.fx).toBeLessThanOrEqual(0.95);
      expect(point.fy).toBeGreaterThanOrEqual(0.05);
      expect(point.fy).toBeLessThanOrEqual(0.95);
      expect(point.label.length).toBeGreaterThan(0);
    }
  });

  it("offers exactly one calibration mode", () => {
    expect(EYE_CALIBRATION_MODE).toBe("9-point");
  });

  it("treats a sub-pixel difference as the same target", () => {
    expect(sameTarget({ fx: 0.5, fy: 0.5 }, { fx: 0.5005, fy: 0.4995 }, 0.001)).toBe(true);
    expect(sameTarget({ fx: 0.5, fy: 0.5 }, { fx: 0.51, fy: 0.5 }, 0.001)).toBe(false);
  });
});

describe("blink hold to activate", () => {
  it("ignores an ordinary short blink even in hold mode", () => {
    const gate = new BlinkGate({ activateOnHoldMs: 450 });
    expect(gate.update(0.7, 0).closed).toBe(true);
    const release = gate.update(0.1, 160);
    expect(release.closed).toBe(false);
    expect(release.intentional).toBe(false);
  });

  it("fires once the hold time is reached while the eyes are still closed", () => {
    const gate = new BlinkGate({ activateOnHoldMs: 450 });
    expect(gate.update(0.7, 0).intentional).toBe(false);
    expect(gate.update(0.8, 200).intentional).toBe(false);
    expect(gate.update(0.8, 449).intentional).toBe(false);

    const fired = gate.update(0.8, 450);
    expect(fired.intentional).toBe(true);
    expect(fired.closed).toBe(true);
    expect(fired.progress).toBe(1);

    // The same closure never fires a second time.
    expect(gate.update(0.8, 600).intentional).toBe(false);
    expect(gate.update(0.1, 650).intentional).toBe(false);
  });

  it("reports fill toward the hold time, not the minimum blink", () => {
    const gate = new BlinkGate({ activateOnHoldMs: 400 });
    gate.update(0.8, 0);
    expect(gate.update(0.8, 200).progress).toBeCloseTo(0.5, 2);
    expect(gate.update(0.8, 390).progress).toBeCloseTo(0.975, 3);
  });

  it("ignores eyes left closed too long, so resting eyes never click", () => {
    const gate = new BlinkGate({ activateOnHoldMs: 400 });
    gate.update(0.9, 0);
    expect(gate.update(0.8, 1300).intentional).toBe(false);
  });

  it("takes a new hold time from config without dropping the cooldown", () => {
    const gate = new BlinkGate({ activateOnHoldMs: 450 });
    gate.update(0.8, 0);
    expect(gate.update(0.8, 450).intentional).toBe(true);

    gate.configure({ activateOnHoldMs: 250 });
    gate.update(0.1, 500);
    gate.update(0.8, 600);
    // Cooldown from the first activation still applies.
    expect(gate.update(0.8, 900).intentional).toBe(false);
  });

  it("keeps the release behaviour when no hold time is set", () => {
    const gate = new BlinkGate();
    gate.update(0.8, 0);
    expect(gate.update(0.8, 450).intentional).toBe(false);
    expect(gate.update(0.1, 450).intentional).toBe(true);
  });

  it("clears the cooldown only on a hard reset", () => {
    const gate = new BlinkGate({ activateOnHoldMs: 400 });
    gate.update(0.8, 0);
    expect(gate.update(0.8, 400).intentional).toBe(true);

    gate.reset();
    gate.update(0.8, 500);
    expect(gate.update(0.8, 900).intentional).toBe(false);

    gate.hardReset();
    gate.update(0.8, 1000);
    expect(gate.update(0.8, 1400).intentional).toBe(true);
  });
});

describe("gaze scroll bands", () => {
  const viewport = { viewportHeight: 800, bandPx: 72 };

  it("finds the top band, ramping toward the edge", () => {
    expect(scrollBandAt(0, viewport)).toEqual({ direction: "up", depth: 1 });
    expect(scrollBandAt(36, viewport).direction).toBe("up");
    expect(scrollBandAt(36, viewport).depth).toBeCloseTo(0.5, 2);
    expect(scrollBandAt(72, viewport)).toEqual({ direction: "up", depth: 0 });
  });

  it("finds the bottom band", () => {
    expect(scrollBandAt(760, viewport).direction).toBe("down");
    expect(scrollBandAt(760, viewport).depth).toBeGreaterThan(0);
    expect(scrollBandAt(800, viewport)).toEqual({ direction: "down", depth: 1 });
  });

  it("leaves the middle of the screen alone", () => {
    expect(scrollBandAt(400, viewport)).toEqual({ direction: null, depth: 0 });
    expect(isInScrollBand(400, viewport)).toBe(false);
    expect(scrollDelta(400, { ...viewport, stepPx: 14 })).toBe(0);
  });

  it("scrolls up at the top and down at the bottom", () => {
    expect(scrollDelta(10, { ...viewport, stepPx: 14 })).toBeLessThan(0);
    expect(scrollDelta(790, { ...viewport, stepPx: 14 })).toBeGreaterThan(0);
  });

  it("scrolls faster at the very edge than just inside the band", () => {
    const edge = Math.abs(scrollDelta(0, { ...viewport, stepPx: 14 }));
    const inner = Math.abs(scrollDelta(65, { ...viewport, stepPx: 14 }));
    expect(edge).toBeGreaterThan(inner);
  });

  it("never scrolls with no viewport or a zero step", () => {
    expect(scrollBandAt(10, { viewportHeight: 0, bandPx: 72 }).direction).toBeNull();
    expect(scrollDelta(10, { viewportHeight: 0, bandPx: 72, stepPx: 14 })).toBe(0);
    expect(Math.abs(scrollDelta(0, { ...viewport, stepPx: 0 }))).toBeGreaterThan(0);
  });
});

describe("head pointing offset", () => {
  const options = { pxPerDeg: 20, gain: 2, maxDeg: MAX_HEAD_POINTING_DEG };

  it("returns no offset without a pose or a neutral reference", () => {
    expect(headPointingOffset(null, { yaw: 0, pitch: 0 }, options)).toEqual({ dx: 0, dy: 0 });
    expect(headPointingOffset({ yaw: 10, pitch: 0 }, null, options)).toEqual({ dx: 0, dy: 0 });
  });

  it("returns no offset at the neutral pose", () => {
    const pose = { yaw: 12, pitch: -4 };
    expect(headPointingOffset(pose, pose, options)).toEqual({ dx: 0, dy: 0 });
  });

  it("converts head rotation to pixels using the gain", () => {
    const offset = headPointingOffset(
      { yaw: 10, pitch: -5 },
      { yaw: 0, pitch: 0 },
      { pxPerDeg: 20, gain: 2 },
    );
    expect(offset.dx).toBeCloseTo(400, 6);
    expect(offset.dy).toBeCloseTo(-200, 6);
  });

  it("clamps wild rotations instead of throwing the cursor off screen", () => {
    const offset = headPointingOffset(
      { yaw: 120, pitch: -120 },
      { yaw: 0, pitch: 0 },
      { pxPerDeg: 20, gain: 2, maxDeg: 28 },
    );
    expect(offset.dx).toBe(28 * 20 * 2);
    expect(offset.dy).toBe(-28 * 20 * 2);
  });

  it("returns no offset for a non-finite pose", () => {
    const offset = headPointingOffset({ yaw: Number.NaN, pitch: 0 }, { yaw: 0, pitch: 0 }, options);
    expect(offset).toEqual({ dx: 0, dy: 0 });
  });

  it("applies the default gain when none is given", () => {
    const offset = headPointingOffset({ yaw: 4, pitch: 0 }, { yaw: 0, pitch: 0 }, { pxPerDeg: 10 });
    expect(offset.dx).toBeCloseTo(4 * 10 * DEFAULT_HEAD_POINTING_GAIN, 6);
  });

  it("describes its state for the debug overlay", () => {
    expect(headPointingLabel(null, null)).toContain("no pose");
    expect(headPointingLabel({ yaw: 0, pitch: 0 }, null)).toContain("recenter");
    expect(headPointingLabel({ yaw: 12, pitch: -3 }, { yaw: 0, pitch: 0 })).toContain("12°");
  });
});

describe("eye and hand mode never share the camera", () => {
  afterEach(() => {
    delete document.documentElement.dataset["handMode"];
  });

  it("reads the hand-mode attribute from the document", () => {
    expect(isHandModeActive()).toBe(false);
    document.documentElement.dataset["handMode"] = "true";
    expect(document.documentElement.getAttribute(HAND_MODE_ATTRIBUTE)).toBe("true");
    expect(isHandModeActive()).toBe(true);
    document.documentElement.dataset["handMode"] = "false";
    expect(isHandModeActive()).toBe(false);
  });

  it("accepts an explicit root, for tests without a DOM", () => {
    expect(isHandModeActive({ documentElement: { getAttribute: () => "true" } })).toBe(true);
    expect(isHandModeActive({ documentElement: { getAttribute: () => null } })).toBe(false);
    expect(isHandModeActive({})).toBe(false);
  });

  it("explains the conflict in plain language", () => {
    expect(HAND_MODE_CONFLICT_MESSAGE).toMatch(/never run together/i);
    expect(HAND_MODE_CONFLICT_MESSAGE).toMatch(/Hand mode/i);
  });
});

describe("turning Eye mode off while the model loads", () => {
  it("recognises its own cancellation and not a real failure", () => {
    expect(isFaceLandmarkerCancelled(new Error(FACE_LANDMARKER_CANCELLED))).toBe(true);
    expect(isFaceLandmarkerCancelled(new Error("NotAllowedError"))).toBe(false);
    expect(isFaceLandmarkerCancelled("cancelled")).toBe(false);
    expect(isFaceLandmarkerCancelled(null)).toBe(false);
    expect(FACE_LANDMARKER_CANCELLED).toMatch(/Eye mode was turned off/i);
  });
});

describe("conditions are reported separately from accuracy", () => {
  const goodFace = {
    faceDetected: true,
    faceWidth: 0.32,
    faceCenterX: 0.5,
    faceCenterY: 0.5,
    headYaw: 4,
    headPitch: 2,
    headRoll: 1,
    luma: 130,
    blinking: false,
    calibrated: true,
    thresholdDeg: 3,
  };

  it("gives a good-looking face a high conditions score with no accuracy claim", () => {
    const quality = computeTrackingQuality({
      ...goodFace,
      validationErrorPx: null,
      validationErrorDeg: null,
    });
    expect(quality.score).toBe(100);
    expect(quality.level).toBe("good");
    expect(quality.accuracy.validated).toBe(false);
    expect(quality.accuracy.errorPx).toBeNull();
    expect(quality.issues).toEqual([]);
  });

  it("does not let a bad calibration lower the conditions score", () => {
    const measured = computeTrackingQuality({
      ...goodFace,
      validationErrorPx: 240,
      validationErrorDeg: 9.6,
      validationPassed: false,
    });

    expect(measured.score).toBe(100);
    expect(measured.accuracy).toMatchObject({
      errorPx: 240,
      errorDeg: 9.6,
      validated: true,
      passed: false,
      thresholdDeg: 3,
    });
    expect(measured.issues.join(" ")).toMatch(/recalibrate/i);
  });

  it("lowers the score for a small, dark, off-centre face", () => {
    const quality = computeTrackingQuality({
      ...goodFace,
      faceWidth: 0.1,
      luma: 30,
    });
    expect(quality.score).toBeLessThan(55);
    expect(quality.level).toBe("poor");
    expect(quality.issues[0]).toMatch(/closer|dark/i);
  });

  it("notices a blink without treating it as a defect", () => {
    const quality = computeTrackingQuality({
      ...goodFace,
      blinking: true,
      validationErrorPx: null,
      validationErrorDeg: null,
    });
    expect(quality.score).toBe(100);
    expect(quality.issues).toContain("Eyes closed — selection paused");
  });

  it("says calibration is missing without docking the face score", () => {
    const quality = computeTrackingQuality({
      ...goodFace,
      calibrated: false,
      validationErrorPx: null,
      validationErrorDeg: null,
    });
    expect(quality.score).toBe(100);
    expect(quality.issues.join(" ")).toMatch(/Not calibrated/i);
  });

  it("starts from zero when no face is visible", () => {
    const quality = computeTrackingQuality({
      ...goodFace,
      faceDetected: false,
      calibrated: true,
      validationErrorPx: 40,
      validationErrorDeg: 1.6,
      validationPassed: true,
    });
    expect(quality.score).toBe(0);
    expect(quality.level).toBe("poor");
    expect(quality.issues[0]).toMatch(/No face detected/i);
    // A previously measured accuracy is still reported honestly.
    expect(quality.accuracy.errorPx).toBe(40);
  });

  it("describes unmeasured and measured accuracy differently", () => {
    const none = emptyQuality(3);
    expect(describeAccuracy(none.accuracy)).toMatch(/not measured/i);

    const measured = describeAccuracy({
      errorPx: 84,
      errorDeg: 2.2,
      validated: true,
      passed: true,
      thresholdDeg: 3,
    });
    expect(measured).toContain("±84 px");
    expect(measured).toContain("2.2°");
  });
});
