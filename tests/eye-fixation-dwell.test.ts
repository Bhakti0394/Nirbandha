// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { FixationLock, medianPoint } from "@/lib/eye-tracking/fixation-lock";
import { StickySnapLock } from "@/lib/eye-tracking/sticky-snap";
import { EyelidClosureDetector } from "@/lib/eye-tracking/eyelid-closure";
import { BlinkTargetCapture } from "@/lib/eye-tracking/blink-target";
import { ScrollBandDriver } from "@/lib/eye-tracking/scroll-driver";
import { DwellStabilizer } from "@/lib/eye-tracking/gaze-selection";
import { CALIBRATION_POINTS, VALIDATION_POINTS } from "@/lib/eye-tracking/calibration-plan";
import { GazeEngine } from "@/lib/eye-tracking/gaze-engine";
import type { CalibrationSample } from "@/lib/eye-tracking/types";
import type { SnapCandidate } from "@/lib/eye-tracking/gaze-snap";

const FRAME = 16;

// ============================================================================
// Fixation lock
// ============================================================================

describe("fixation lock", () => {
  it("locks after about 150 ms of stillness and freezes the median point", () => {
    const lock = new FixationLock();
    let out = lock.update(300, 200, 0);
    for (let t = FRAME; t <= 160; t += FRAME) {
      out = lock.update(300, 200, t);
    }
    expect(out.state).toBe("locked");
    expect(out.justLocked).toBe(true);
    expect(out.fixation).toEqual({ x: 300, y: 200 });

    // Landmark jitter while the eyes are still must not move the ring at all.
    for (let t = 176; t <= 500; t += FRAME) {
      out = lock.update(300 + (t % 48 === 0 ? 7 : 0), 200 + (t % 80 === 0 ? -6 : 0), t);
      expect(out.state).toBe("locked");
      expect(out.x).toBe(300);
      expect(out.y).toBe(200);
    }
  });

  it("stays Moving while the gaze is actually moving", () => {
    const lock = new FixationLock();
    let out = lock.update(100, 300, 0);
    for (let i = 1; i <= 30; i++) {
      out = lock.update(100 + i * 24, 300, i * FRAME);
    }
    expect(out.state).toBe("moving");
    expect(out.x).toBe(100 + 30 * 24);
  });

  it("unlocks only after the gaze has been clearly outside for 250 ms", () => {
    const lock = new FixationLock();
    lock.update(300, 200, 0);
    let out = lock.update(300, 200, 160);
    expect(out.state).toBe("locked");

    let unlockedAt: number | null = null;
    let stateAtUnlock: string | null = null;
    for (let t = 176; t <= 800; t += FRAME) {
      // 200 px away, far beyond the 90 px break distance.
      out = lock.update(500, 200, t);
      if (out.justUnlocked) {
        unlockedAt = t;
        stateAtUnlock = out.state;
      }
    }
    expect(unlockedAt).not.toBeNull();
    expect(unlockedAt!).toBeGreaterThanOrEqual(160 + 250);
    expect(stateAtUnlock).toBe("moving");
    // Standing still at the new point re-locks, which is correct: the lock is
    // on fixation, not on one place on the screen.
    expect(out.state).toBe("locked");
  });

  it("computes a per-axis median", () => {
    expect(
      medianPoint([
        { x: 1, y: 10 },
        { x: 9, y: 12 },
        { x: 5, y: 11 },
      ]),
    ).toEqual({
      x: 5,
      y: 11,
    });
  });
});

// ============================================================================
// Sticky snapping
// ============================================================================

function candidate(
  id: string,
  left: number,
  top: number,
  width: number,
  height: number,
): SnapCandidate {
  return {
    element: document.createElement("button"),
    label: id,
    left,
    top,
    width,
    height,
  };
}

describe("sticky snapping hysteresis", () => {
  it("locks onto a nearby control and refuses to let a neighbour steal it", () => {
    const a = candidate("A", 100, 100, 100, 40);
    const b = candidate("B", 202, 100, 100, 40);
    const sticky = new StickySnapLock();
    const options = { acquireRadiusPx: 100, holdRadiusPx: 90, releaseMs: 250 };

    expect(sticky.update(150, 120, 0, [a, b], options)?.target.label).toBe("A");

    // The gaze moves inside B, which is nearer than A. The held control wins.
    expect(sticky.update(210, 120, 100, [a, b], options)?.target.label).toBe("A");
    expect(sticky.update(215, 120, 200, [a, b], options)?.target.label).toBe("A");
  });

  it("holds through a brief glance away, then releases after 250 ms", () => {
    const a = candidate("A", 100, 100, 100, 40);
    const sticky = new StickySnapLock();
    const options = { acquireRadiusPx: 100, holdRadiusPx: 90, releaseMs: 250 };

    sticky.update(150, 120, 0, [a], options);
    expect(sticky.update(400, 300, 100, [a], options)?.target.label).toBe("A");
    expect(sticky.update(400, 300, 300, [a], options)?.target.label).toBe("A");
    expect(sticky.update(400, 300, 500, [a], options)).toBeNull();
  });

  it("does not acquire a control outside the snap radius", () => {
    const a = candidate("A", 800, 600, 100, 40);
    const sticky = new StickySnapLock();
    expect(sticky.update(100, 100, 0, [a], { acquireRadiusPx: 100, holdRadiusPx: 90 })).toBeNull();
  });
});

// ============================================================================
// Dwell timing, cooldown and re-arm
// ============================================================================

describe("dwell click after a lock", () => {
  it("fills over 1.2 s, clicks once and stays disarmed until the gaze leaves", () => {
    const dwell = new DwellStabilizer();
    const el = document.createElement("button");
    const options = { radiusPx: 55, dwellMs: 1200, cooldownMs: 700 };

    expect(dwell.update(el, 300, 200, 0, options).progress).toBe(0);
    expect(dwell.update(el, 300, 200, 600, options).progress).toBeCloseTo(0.5, 2);
    const click = dwell.update(el, 300, 200, 1200, options);
    expect(click.activate).toBe(true);
    expect(click.progress).toBe(1);

    // Still looking at the same control: no second activation.
    expect(dwell.update(el, 300, 200, 1500, options).activate).toBe(false);
    expect(dwell.update(el, 300, 200, 3000, options).activate).toBe(false);

    // Looking away (null) re-arms; the next lock starts a fresh fill.
    expect(dwell.update(null, 300, 200, 3100, options).progress).toBe(0);
    expect(dwell.update(el, 300, 200, 3200, options).progress).toBe(0);
    expect(dwell.update(el, 300, 200, 4400, options).activate).toBe(true);
  });

  it("resets the fill when the gaze leaves the control mid-dwell", () => {
    const dwell = new DwellStabilizer();
    const el = document.createElement("button");
    const options = { radiusPx: 55, dwellMs: 1200 };

    dwell.update(el, 300, 200, 0, options);
    expect(dwell.update(el, 300, 200, 900, options).progress).toBeCloseTo(0.75, 2);
    expect(dwell.update(null, 300, 200, 950, options).progress).toBe(0);
    // Re-locking starts again from zero.
    expect(dwell.update(el, 300, 200, 1000, options).progress).toBe(0);
  });
});

// ============================================================================
// Blink detection
// ============================================================================

describe("deliberate blink detection", () => {
  it("needs both eyes closed, so a wink is ignored", () => {
    const detector = new EyelidClosureDetector();
    detector.update({ blinkLeft: 0.05, blinkRight: 0.05 });

    const wink = detector.update({ blinkLeft: 0.9, blinkRight: 0.05 });
    expect(wink.closed).toBe(false);

    const blink = detector.update({ blinkLeft: 0.9, blinkRight: 0.9 });
    expect(blink.closed).toBe(true);
  });

  it("uses a per-user open-eye baseline", () => {
    const detector = new EyelidClosureDetector();
    // This user rests at a high open score.
    for (let i = 0; i < 200; i++) {
      detector.update({ blinkLeft: 0.2, blinkRight: 0.2 });
    }
    expect(detector.update({ blinkLeft: 0.35, blinkRight: 0.35 }).closed).toBe(false);

    const closed = detector.update({ blinkLeft: 0.95, blinkRight: 0.95 });
    expect(closed.closed).toBe(true);
  });

  it("never treats looking down as a blink or a pointer freeze", () => {
    const detector = new EyelidClosureDetector();
    // Open eyes looking down: the narrowed aperture raises the raw blink score.
    const down = detector.update({
      blinkLeft: 0.42,
      blinkRight: 0.42,
      lookDownLeft: 1,
      lookDownRight: 1,
    });
    expect(down.lookingDown).toBe(true);
    expect(down.closed).toBe(false);
    expect(down.openness).toBeGreaterThan(0.9);

    // A genuine full blink while looking down still counts.
    const realBlink = detector.update({
      blinkLeft: 1,
      blinkRight: 1,
      lookDownLeft: 1,
      lookDownRight: 1,
    });
    expect(realBlink.closed).toBe(true);
  });

  it("captures the target at blink start and never retargets mid-blink", () => {
    const capture = new BlinkTargetCapture();
    const first = document.createElement("button");
    const second = document.createElement("button");

    capture.update(true, first);
    expect(capture.target).toBe(first);

    // The gaze drifts to another control while the eyes are still shut.
    capture.update(true, second);
    expect(capture.target).toBe(first);

    capture.update(false, second);
    expect(capture.target).toBeNull();
  });

  it("cannot capture a target if the blink began while not locked", () => {
    const capture = new BlinkTargetCapture();
    capture.update(true, null);
    capture.update(true, document.createElement("button"));
    expect(capture.target).toBeNull();
  });
});

// ============================================================================
// Scroll easing
// ============================================================================

describe("eased band scrolling", () => {
  it("eases in over ~300 ms and out over ~200 ms, symmetrically", () => {
    const driver = new ScrollBandDriver();
    let now = 0;
    let value = 0;
    for (let i = 0; i < 19; i++) {
      now += FRAME;
      value = driver.update(20, now);
    }
    expect(value).toBeGreaterThan(18);
    expect(value).toBeLessThanOrEqual(20);

    for (let i = 0; i < 13; i++) {
      now += FRAME;
      value = driver.update(0, now);
    }
    expect(Math.abs(value)).toBeLessThan(1);

    // The same easing applies downwards and upwards.
    const up = new ScrollBandDriver();
    const down = new ScrollBandDriver();
    let upValue = 0;
    let downValue = 0;
    for (let i = 0; i < 10; i++) {
      upValue = up.update(-20, i * FRAME);
      downValue = down.update(20, i * FRAME);
    }
    expect(upValue).toBeCloseTo(-downValue, 6);
  });
});

// ============================================================================
// Calibration coverage and per-row validation
// ============================================================================

describe("calibration coverage reaches the screen edges", () => {
  it("places the outer grid row and column about 5% from the edge", () => {
    expect(Math.min(...CALIBRATION_POINTS.map((point) => point.fx))).toBeCloseTo(0.05, 6);
    expect(Math.max(...CALIBRATION_POINTS.map((point) => point.fx))).toBeCloseTo(0.95, 6);
    expect(Math.min(...CALIBRATION_POINTS.map((point) => point.fy))).toBeCloseTo(0.05, 6);
    expect(Math.max(...CALIBRATION_POINTS.map((point) => point.fy))).toBeCloseTo(0.95, 6);
  });

  it("validates on a bottom-edge point that is not a calibration target", () => {
    const bottom = VALIDATION_POINTS.find((point) => point.label === "Bottom-edge test");
    expect(bottom).toBeDefined();
    expect(bottom!.fy).toBeGreaterThan(0.9);
    expect(
      CALIBRATION_POINTS.some((point) => point.fx === bottom!.fx && point.fy === bottom!.fy),
    ).toBe(false);
  });
});

describe("validation error by row", () => {
  const W = 1024;
  const H = 768;

  function measured(targetX: number, targetY: number) {
    return { measuredX: targetX * 0.92 + 30, measuredY: targetY * 0.9 + 24 };
  }

  function samples(points: ReadonlyArray<{ fx: number; fy: number }>): CalibrationSample[] {
    return points.map((point) => {
      const targetX = point.fx * W;
      const targetY = point.fy * H;
      return { targetX, targetY, ...measured(targetX, targetY) };
    });
  }

  beforeEach(() => {
    localStorage.clear();
    Object.defineProperty(window, "innerWidth", { configurable: true, value: W });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: H });
  });

  it("reports top, middle and bottom errors separately", () => {
    const engine = new GazeEngine();
    engine.applyCalibrationData(samples(CALIBRATION_POINTS), "9-point");

    const validation = engine.validateCalibration(samples(VALIDATION_POINTS));
    expect(validation).not.toBeNull();
    expect(validation!.rows).toHaveLength(3);
    expect(validation!.rows.map((row) => row.row)).toEqual(["top", "middle", "bottom"]);

    const bottom = validation!.rows.find((row) => row.row === "bottom")!;
    expect(bottom.points).toBeGreaterThan(0);
    // An exact affine mapping must be accurate on every row, bottom included.
    expect(bottom.meanErrorPx).toBeLessThan(10);
    expect(validation!.rows.reduce((sum, row) => sum + row.points, 0)).toBe(
      VALIDATION_POINTS.length,
    );
  });

  it("still fits an exact affine mapping with the per-axis surface", () => {
    const engine = new GazeEngine();
    engine.applyCalibrationData(samples(CALIBRATION_POINTS), "9-point");
    const validation = engine.validateCalibration(samples(VALIDATION_POINTS));
    expect(validation!.meanErrorPx).toBeLessThan(8);
    expect(validation!.passed).toBe(true);
  });
});
