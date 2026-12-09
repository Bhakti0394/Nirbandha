// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import {
  GAZE_FEATURE_COUNT,
  fitGazeModel,
  designRow,
  extractGazeFeatures,
  featureStats,
  leaveOneOutResiduals,
  modelSigmaPx,
  predictGazePoint,
  rescaleToRange,
  ridgeSolve,
  standardise,
  type GazeFitSample,
} from "@/lib/eye-tracking/gaze-estimator";
import {
  SelectionController,
  chipAt,
  decideSelection,
  layoutChips,
  scoreTargets,
  visibilityFactor,
  CHIP_MIN_SIZE_PX,
} from "@/lib/eye-tracking/target-scoring";
import type { SnapCandidate } from "@/lib/eye-tracking/gaze-snap";
import { railButtonAt, railScrollDelta, scrollRailLayout } from "@/lib/eye-tracking/scroll-rail";
import { magicPointing } from "@/lib/eye-tracking/magic-pointing";
import {
  buildTrialSequence,
  compareGazeLabRuns,
  gradeGazeLab,
  meetsGazeLabTarget,
  mergeGazeLabRuns,
  GAZE_LAB_TARGET_NAMES,
  type GazeLabRunRecord,
} from "@/lib/eye-tracking/gaze-lab";
import { followPathPoint, isCleanCalibrationFrame } from "@/lib/eye-tracking/calibration-plan";
import { GazeEngine } from "@/lib/eye-tracking/gaze-engine";
import type { CalibrationSample } from "@/lib/eye-tracking/types";

const W = 1200;
const H = 800;

function mulberry(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function candidate(
  label: string,
  left: number,
  top: number,
  width: number,
  height: number,
): SnapCandidate {
  const element = document.createElement("button");
  element.textContent = label;
  return { element, label, left, top, width, height };
}

function syntheticSamples(count: number): GazeFitSample[] {
  const random = mulberry(7);
  return Array.from({ length: count }, (_, index) => {
    const fx = 0.05 + 0.9 * ((index % 20) / 19);
    const fy = 0.05 + 0.9 * (Math.floor(index / 20) / Math.max(1, Math.ceil(count / 20) - 1));
    // Two features carry the signal; the rest are noise, exactly like a real
    // camera where many landmarks contribute nothing.
    const features = new Array<number>(GAZE_FEATURE_COUNT).fill(0).map(() => (random() - 0.5) * 2);
    features[0] = (fx - 0.5) * 2 + (random() - 0.5) * 0.02;
    features[1] = (fy - 0.5) * 2 + (random() - 0.5) * 0.02;
    return { features, targetX: fx * W, targetY: fy * H };
  });
}

describe("feature scaling and design matrix", () => {
  it("standardises every feature to zero mean and unit variance", () => {
    const rows = [
      [10, 100, -2],
      [20, 200, 0],
      [30, 300, 2],
    ];
    const stats = featureStats(rows);
    expect(stats.mean).toEqual([20, 200, 0]);
    for (const row of rows) {
      const z = standardise(row, stats.mean, stats.std);
      expect(z.every((value) => Number.isFinite(value))).toBe(true);
    }
    const standardised = rows.map((row) => standardise(row, stats.mean, stats.std));
    for (let col = 0; col < 3; col++) {
      const mean = standardised.reduce((sum, row) => sum + row[col]!, 0) / standardised.length;
      expect(Math.abs(mean)).toBeLessThan(1e-9);
    }
  });

  it("keeps a constant feature at zero instead of dividing by zero", () => {
    const stats = featureStats([
      [5, 1],
      [5, 2],
    ]);
    expect(stats.std[0]).toBe(1);
    expect(standardise([5, 2], stats.mean, stats.std)[0]).toBe(0);
  });

  it("builds a linear or squared design row", () => {
    expect(designRow([2, -1], 1)).toEqual([1, 2, -1]);
    expect(designRow([2, -1], 2)).toEqual([1, 2, -1, 4, 1]);
  });

  it("extracts a fixed-size, finite feature vector from both eyes", () => {
    const landmarks = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5 }));
    // Left eye corners/lids and iris.
    landmarks[33] = { x: 0.4, y: 0.5 };
    landmarks[133] = { x: 0.45, y: 0.5 };
    landmarks[159] = { x: 0.425, y: 0.48 };
    landmarks[145] = { x: 0.425, y: 0.52 };
    landmarks[468] = { x: 0.43, y: 0.5 };
    // Right eye.
    landmarks[362] = { x: 0.55, y: 0.5 };
    landmarks[263] = { x: 0.6, y: 0.5 };
    landmarks[386] = { x: 0.575, y: 0.48 };
    landmarks[374] = { x: 0.575, y: 0.52 };
    landmarks[473] = { x: 0.56, y: 0.5 };

    const features = extractGazeFeatures(
      landmarks,
      [
        { categoryName: "eyeLookDownLeft", score: 0.4 },
        { categoryName: "eyeLookDownRight", score: 0.6 },
        { categoryName: "eyeBlinkLeft", score: 0.1 },
      ],
      { yaw: 5, pitch: -3, roll: 1, tx: 0.02, ty: -0.01, tz: -0.4 },
    );

    expect(features).not.toBeNull();
    expect(features!.length).toBe(GAZE_FEATURE_COUNT);
    expect(features!.every((value) => Number.isFinite(value))).toBe(true);
    // Both iris features are non-zero and mirrored, not identical.
    expect(features![0]).not.toBe(0);
    expect(features![2]).not.toBe(0);
    expect(features![0]).not.toBeCloseTo(features![2]!, 6);
  });
});

describe("ridge fit and cross-validation", () => {
  it("matches brute-force leave-one-out residuals", () => {
    const random = mulberry(11);
    const rows = Array.from({ length: 30 }, () =>
      Array.from({ length: 3 }, () => (random() - 0.5) * 2),
    );
    const X = rows.map((row) => designRow(row, 1));
    const y = rows.map((_, index) => Math.sin(index / 3) + (random() - 0.5) * 0.1);
    const lambda = 1;

    const coeffs = ridgeSolve(X, y, lambda)!;
    const loo = leaveOneOutResiduals(X, y, coeffs, lambda)!;
    expect(loo.length).toBe(X.length);

    for (let i = 0; i < X.length; i++) {
      const subsetX = X.filter((_, index) => index !== i);
      const subsetY = y.filter((_, index) => index !== i);
      const subsetCoeffs = ridgeSolve(subsetX, subsetY, lambda)!;
      const brute = y[i]! - X[i]!.reduce((sum, value, col) => sum + value * subsetCoeffs[col]!, 0);
      expect(loo[i]).toBeCloseTo(brute, 6);
    }
  });

  it("reports a low CV error when the targets are a linear function of features", () => {
    const samples = syntheticSamples(200);
    const model = fitGazeModel(samples, { width: W, height: H, pxPerDegree: 38 });
    expect(model).not.toBeNull();
    expect(model!.samples).toBe(200);
    expect(model!.degree === 1 || model!.degree === 2).toBe(true);
    expect(model!.cvMeanPx).toBeLessThan(30);
    expect(model!.cvP90Deg).toBeLessThan(4);
    expect(model!.sigmaX).toBeGreaterThan(0);
    expect(model!.sigmaY).toBeGreaterThan(0);
    expect(modelSigmaPx(model!)).toBeGreaterThanOrEqual(20);
  });

  it("refuses to fit below the minimum sample count", () => {
    const model = fitGazeModel(syntheticSamples(20), {
      width: W,
      height: H,
      pxPerDegree: 38,
    });
    expect(model).toBeNull();
  });

  it("rescales each axis to the calibration range so the bottom is reachable", () => {
    const samples = syntheticSamples(200);
    const model = fitGazeModel(samples, { width: W, height: H, pxPerDegree: 38 })!;

    // The endpoints of the predicted range map to the extent the targets
    // actually covered, not to an assumed 0..1 screen.
    expect(rescaleToRange(model.rangeX.predLo, model.rangeX)).toBeCloseTo(model.rangeX.targetLo, 6);
    expect(rescaleToRange(model.rangeX.predHi, model.rangeX)).toBeCloseTo(model.rangeX.targetHi, 6);
    expect(rescaleToRange(model.rangeY.predLo, model.rangeY)).toBeCloseTo(model.rangeY.targetLo, 6);
    expect(rescaleToRange(model.rangeY.predHi, model.rangeY)).toBeCloseTo(model.rangeY.targetHi, 6);

    let minY = Infinity;
    let maxY = -Infinity;
    let minX = Infinity;
    let maxX = -Infinity;
    for (const sample of samples) {
      const point = predictGazePoint(model, sample.features, W, H)!;
      minY = Math.min(minY, point.y);
      maxY = Math.max(maxY, point.y);
      minX = Math.min(minX, point.x);
      maxX = Math.max(maxX, point.x);
    }
    // The fitted range must cover the calibration extent on both axes, and the
    // 5%..95% grid must not be stretched to the full screen.
    expect(minY).toBeLessThan(H * 0.15);
    expect(maxY).toBeGreaterThan(H * 0.85);
    expect(minX).toBeLessThan(W * 0.15);
    expect(maxX).toBeGreaterThan(W * 0.85);
    for (const sample of samples) {
      const point = predictGazePoint(model, sample.features, W, H)!;
      expect(Math.abs(point.x - sample.targetX)).toBeLessThan(20);
      expect(Math.abs(point.y - sample.targetY)).toBeLessThan(20);
    }
  });
});

describe("probabilistic selection", () => {
  const viewport = { width: W, height: H };

  it("weights visibility and size into the prior", () => {
    expect(visibilityFactor({ left: 0, top: 0, width: 100, height: 100 }, viewport)).toBe(1);
    const halfOff = visibilityFactor({ left: 1100, top: 100, width: 200, height: 100 }, viewport);
    expect(halfOff).toBeCloseTo(0.5, 6);
  });

  it("confirms a target when its probability is high and clearly separated", () => {
    const candidates = [
      candidate("Apply now", 400, 280, 240, 100),
      candidate("Cancel", 760, 280, 240, 100),
    ];
    const decision = decideSelection(500, 330, candidates, { sigmaPx: 40, viewport });
    expect(decision.mode).toBe("confirmed");
    expect(decision.element?.textContent).toBe("Apply now");
    expect(decision.confidence).toBeGreaterThanOrEqual(0.7);
  });

  it("sums the scores into a probability distribution", () => {
    const candidates = [candidate("A", 0, 0, 100, 100), candidate("B", 600, 400, 100, 100)];
    const ranked = scoreTargets(300, 300, candidates, { sigmaPx: 200, viewport });
    const total = ranked.reduce((sum, entry) => sum + entry.score, 0);
    expect(ranked.reduce((sum, entry) => sum + entry.confidence, 0)).toBeCloseTo(1, 9);
    expect(total).toBeGreaterThan(0);
  });

  it("offers chips instead of guessing when two targets are equally likely", () => {
    const candidates = [
      candidate("Left", 380, 300, 220, 100),
      candidate("Right", 600, 300, 220, 100),
    ];
    const decision = decideSelection(600, 350, candidates, { sigmaPx: 80, viewport });
    expect(decision.mode).toBe("chips");
    expect(decision.chips.length).toBe(2);
    expect(decision.element).toBeNull();
  });

  it("lays chips out at least 120 px and further apart than sigma", () => {
    const ranked = scoreTargets(
      600,
      400,
      [
        candidate("One", 500, 350, 100, 60),
        candidate("Two", 620, 350, 100, 60),
        candidate("Three", 560, 450, 100, 60),
      ],
      { sigmaPx: 120, viewport },
    );
    const chips = layoutChips(600, 400, ranked, viewport, { sigmaPx: 120 });
    expect(chips.length).toBe(3);
    for (const chip of chips) {
      expect(chip.width).toBeGreaterThanOrEqual(CHIP_MIN_SIZE_PX);
      expect(chip.height).toBeGreaterThanOrEqual(CHIP_MIN_SIZE_PX);
    }
    // Two columns: the distance between distinct column positions must exceed
    // the spacing floor, so noise of roughly sigma cannot merge two chips.
    const lefts = [...new Set(chips.map((chip) => chip.left))].sort((a, b) => a - b);
    expect(lefts.length).toBe(2);
    expect(lefts[1]! - lefts[0]!).toBeGreaterThan(120);
    expect(chipAt(chips[0]!.left + 2, chips[0]!.top + 2, chips)?.label).toBe(chips[0]!.label);
  });

  it("never confirms a single weak target out of reach", () => {
    const decision = decideSelection(600, 400, [candidate("Far", 1150, 750, 40, 40)], {
      sigmaPx: 40,
      viewport,
    });
    expect(decision.mode).toBe("none");
    expect(decision.element).toBeNull();
  });

  it("keeps the highlighted target through a nearer neighbour", () => {
    const a = candidate("Big", 380, 300, 260, 140);
    const b = candidate("Small", 680, 340, 80, 60);
    const controller = new SelectionController(120, 250, 0.4);
    let now = 1000;

    const first = controller.update(500, 370, [a, b], now, { sigmaPx: 40, viewport });
    expect(first.mode).toBe("confirmed");
    expect(first.held?.candidate.element).toBe(a.element);

    // Move close to the neighbour but still inside the held control's bounds.
    now += 300;
    const second = controller.update(640, 370, [a, b], now, { sigmaPx: 40, viewport });
    expect(second.mode).toBe("confirmed");
    expect(second.held?.candidate.element).toBe(a.element);
    expect(second.label).toBe("Big");
  });
});

describe("scroll rail", () => {
  it("places 25%-tall buttons at 30% and 70% of the height", () => {
    const rail = scrollRailLayout({ width: W, height: H });
    const [up, down] = rail.buttons;
    expect(up.height).toBeGreaterThanOrEqual(H * 0.25);
    expect(down.height).toBeGreaterThanOrEqual(H * 0.25);
    expect(up.top + up.height / 2).toBeCloseTo(H * 0.3, 0);
    expect(down.top + down.height / 2).toBeCloseTo(H * 0.7, 0);
    expect(up.left).toBeGreaterThan(W * 0.85);
    expect(up.width).toBeGreaterThanOrEqual(56);
  });

  it("is symmetric and hit-tests each button", () => {
    const rail = scrollRailLayout({ width: W, height: H });
    const up = rail.buttons[0];
    const down = rail.buttons[1];
    expect(railButtonAt(up.left + 10, up.top + 10, rail)).toBe("up");
    expect(railButtonAt(down.left + 10, down.top + 10, rail)).toBe("down");
    expect(railButtonAt(200, 200, rail)).toBeNull();
    expect(railScrollDelta("up", 10)).toBe(-10);
    expect(railScrollDelta("down", 10)).toBe(10);
  });
});

describe("MAGIC pointing", () => {
  it("clamps the head fine adjustment inside the gaze region", () => {
    const result = magicPointing(
      { x: 600, y: 400 },
      { yaw: 40, pitch: 0, roll: 0 },
      { yaw: 0, pitch: 0, roll: 0 },
      { pxPerDeg: 40, gain: 3, regionRadiusPx: 140 },
    );
    expect(Math.hypot(result.fineDx, result.fineDy)).toBeLessThanOrEqual(140.0001);
    expect(result.regionRadiusPx).toBe(140);
  });
});

describe("continuous calibration path", () => {
  it("covers the top and bottom edges of the screen", () => {
    let minY = Infinity;
    let maxY = -Infinity;
    let minX = Infinity;
    let maxX = -Infinity;
    for (let step = 0; step <= 200; step++) {
      const point = followPathPoint(step / 200, { width: W, height: H });
      minY = Math.min(minY, point.fy);
      maxY = Math.max(maxY, point.fy);
      minX = Math.min(minX, point.fx);
      maxX = Math.max(maxX, point.fx);
    }
    expect(minY).toBeLessThanOrEqual(0.06);
    expect(maxY).toBeGreaterThanOrEqual(0.94);
    expect(minX).toBeLessThanOrEqual(0.06);
    expect(maxX).toBeGreaterThanOrEqual(0.94);
  });

  it("rejects blinks and saccades but keeps slow tracking", () => {
    const previous = { x: 500, y: 400, at: 1000 };
    expect(
      isCleanCalibrationFrame({
        blinking: true,
        openness: 1,
        previous,
        current: { x: 502, y: 402, at: 1033 },
      }),
    ).toBe(false);
    expect(
      isCleanCalibrationFrame({
        blinking: false,
        openness: 1,
        previous,
        current: { x: 900, y: 700, at: 1010 },
      }),
    ).toBe(false);
    expect(
      isCleanCalibrationFrame({
        blinking: false,
        openness: 1,
        previous,
        current: { x: 510, y: 405, at: 1033 },
      }),
    ).toBe(true);
  });
});

describe("engine model calibration", () => {
  beforeEach(() => {
    localStorage.clear();
    Object.defineProperty(window, "innerWidth", { configurable: true, value: W });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: H });
  });

  function frame(fx: number, fy: number) {
    const features = new Array<number>(GAZE_FEATURE_COUNT).fill(0);
    features[0] = (fx - 0.5) * 2;
    features[1] = (fy - 0.5) * 2;
    return {
      features,
      targetX: fx * W,
      targetY: fy * H,
      // The legacy fusion is compressed and cross-coupled, which is what a user
      // sees when the vertical gain is wrong: it cannot reach the bottom, and
      // no per-axis polynomial can undo the cross-axis ripple.
      measuredX: fx * W * 0.45 + 80 + 70 * Math.sin(fy * 9),
      measuredY: fy * H * 0.35 + 60 + 110 * Math.sin(fx * 11),
    };
  }

  it("keeps the model when it beats the legacy surface and validates through features", () => {
    const frames = Array.from({ length: 240 }, (_, index) =>
      frame(0.05 + 0.9 * ((index % 16) / 15), 0.05 + 0.9 * (Math.floor(index / 16) / 14)),
    );
    const grid = [
      [0.05, 0.05],
      [0.5, 0.05],
      [0.95, 0.05],
      [0.05, 0.5],
      [0.5, 0.5],
      [0.95, 0.5],
      [0.05, 0.95],
      [0.5, 0.95],
      [0.95, 0.95],
    ].map(([fx, fy]) => {
      const measured = frame(fx!, fy!);
      return {
        targetX: measured.targetX,
        targetY: measured.targetY,
        measuredX: measured.measuredX,
        measuredY: measured.measuredY,
      };
    });

    const engine = new GazeEngine();
    const metrics = engine.applyFullCalibration(frames, grid);
    expect(engine.isCalibrated).toBe(true);
    expect(metrics.estimator).toBe("model");
    expect(engine.estimatorKind).toBe("model");
    expect(metrics.modelErrorPx!).toBeLessThan(metrics.legacyErrorPx!);
    expect(metrics.cvP90ErrorDeg).toBeDefined();
    expect(engine.sigmaPx).toBeGreaterThan(0);

    const validation = engine.validateCalibration(
      [frame(0.2, 0.2), frame(0.8, 0.2), frame(0.2, 0.8), frame(0.8, 0.8)].map((entry) => ({
        targetX: entry.targetX,
        targetY: entry.targetY,
        measuredX: entry.measuredX,
        measuredY: entry.measuredY,
        features: entry.features,
      })),
    );
    expect(validation).not.toBeNull();
    expect(validation!.columns).toHaveLength(3);
    expect(validation!.rows).toHaveLength(3);
    expect(validation!.p90ErrorPx).toBeGreaterThanOrEqual(0);
    expect(validation!.meanErrorPx).toBeLessThan(40);
  });

  it("falls back to the legacy surface when there are too few continuous frames", () => {
    const grid = [
      [0.1, 0.1],
      [0.5, 0.1],
      [0.9, 0.1],
      [0.1, 0.5],
      [0.5, 0.5],
      [0.9, 0.5],
      [0.1, 0.9],
      [0.5, 0.9],
      [0.9, 0.9],
    ].map(([fx, fy]) => {
      const entry = frame(fx!, fy!);
      return {
        targetX: entry.targetX,
        targetY: entry.targetY,
        measuredX: entry.measuredX,
        measuredY: entry.measuredY,
      };
    });
    const engine = new GazeEngine();
    const metrics = engine.applyFullCalibration([frame(0.5, 0.5)], grid);
    expect(metrics.estimator).toBe("legacy");
    expect(engine.estimatorKind).toBe("legacy");
  });
});

describe("drift cap", () => {
  beforeEach(() => {
    localStorage.clear();
    Object.defineProperty(window, "innerWidth", { configurable: true, value: W });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: H });
  });

  function grid(): CalibrationSample[] {
    const points: CalibrationSample[] = [];
    for (const fy of [0.1, 0.5, 0.9]) {
      for (const fx of [0.1, 0.5, 0.9]) {
        const targetX = fx * W;
        const targetY = fy * H;
        points.push({
          targetX,
          targetY,
          measuredX: targetX * 0.9 + 20,
          measuredY: targetY * 0.9 + 20,
        });
      }
    }
    return points;
  }

  it("caps total drift at 60 px and resets to zero", () => {
    const engine = new GazeEngine();
    engine.applyCalibrationData(grid(), "9-point");
    for (let i = 0; i < 100; i++) engine.applyConfirmedClick(500, 400, 600, 400);
    expect(Math.abs(engine.driftOffset.x)).toBeLessThanOrEqual(60);
    expect(Math.abs(engine.driftOffset.y)).toBeLessThanOrEqual(60);
    engine.resetDrift();
    expect(engine.driftOffset).toEqual({ x: 0, y: 0 });
  });
});

describe("gaze lab scoring", () => {
  it("builds 20 trials covering all nine named targets without repeats", () => {
    const sequence = buildTrialSequence(20, 99);
    expect(sequence).toHaveLength(20);
    expect(new Set(sequence).size).toBe(GAZE_LAB_TARGET_NAMES.length);
    for (let i = 1; i < sequence.length; i++) {
      expect(sequence[i]).not.toBe(sequence[i - 1]);
    }
  });

  it("counts hits, wrong targets and misses separately", () => {
    const trials = Array.from({ length: 20 }, (_, index) => ({
      expected: index % 9,
      selected: index % 9,
      timeMs: 1000,
    }));
    const perfect = gradeGazeLab(trials);
    expect(perfect.hitRate).toBe(1);
    expect(perfect.wrongTargets).toBe(0);
    expect(meetsGazeLabTarget(perfect)).toBe(true);

    trials[0]!.selected = 8;
    trials[1]!.selected = null;
    const imperfect = gradeGazeLab(trials);
    expect(imperfect.hits).toBe(18);
    expect(imperfect.wrongTargets).toBe(1);
    expect(imperfect.misses).toBe(1);
    expect(meetsGazeLabTarget(imperfect)).toBe(false);
  });

  it("keeps one run per estimator and size and compares before/after", () => {
    const base = {
      sizePx: 200 as const,
      grade: gradeGazeLab([]),
      cvP90Deg: null,
    };
    const before: GazeLabRunRecord = {
      ...base,
      estimator: "legacy",
      timestamp: 1,
    };
    const after: GazeLabRunRecord = { ...base, estimator: "model", timestamp: 2 };
    const runs = mergeGazeLabRuns(mergeGazeLabRuns([], before), after);
    const comparison = compareGazeLabRuns(runs, 200);
    expect(comparison.before?.estimator).toBe("legacy");
    expect(comparison.after?.estimator).toBe("model");
  });
});
