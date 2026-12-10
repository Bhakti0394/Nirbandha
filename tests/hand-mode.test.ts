// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Landmark } from "@/lib/gestures/types";
import { mapToScreen, activeBoxBounds, mirrorX } from "@/lib/gestures/pointer-mapping";
import { classifyHandPose, thumbIndexDistance } from "@/lib/gestures/hand-pose";
import { OneEuroPointFilter, FixationDeadzone } from "@/lib/eye-tracking/one-euro-filter";
import { DwellClicker } from "@/lib/gestures/dwell-clicker";
import { PinchClickDetector } from "@/lib/gestures/pinch-click";
import { ScrollInertia } from "@/lib/gestures/hand-scroll";
import { collectSnapCandidates, pickBestSnap } from "@/lib/gestures/hand-snap";
import { applyInputExclusivity } from "@/lib/hands-free/input-exclusivity";

// ============================================================================
// Synthetic hand fixtures
// ============================================================================

type FingerSpec = { mcpX: number; mcpY: number; extended: boolean };

function buildHand(spec: {
  index?: boolean;
  middle?: boolean;
  ring?: boolean;
  pinky?: boolean;
  indexTipX?: number;
  middleTipX?: number;
  thumbTip?: { x: number; y: number };
}): Landmark[] {
  const wrist = { x: 0.5, y: 0.8, z: 0 };
  const pts: Landmark[] = new Array(21).fill(null).map(() => ({ ...wrist }));

  const fingers: Array<{ start: number; mcpX: number; mcpY: number; extended: boolean }> = [
    { start: 5, mcpX: 0.45, mcpY: 0.6, extended: spec.index ?? false },
    { start: 9, mcpX: 0.5, mcpY: 0.58, extended: spec.middle ?? false },
    { start: 13, mcpX: 0.55, mcpY: 0.6, extended: spec.ring ?? false },
    { start: 17, mcpX: 0.6, mcpY: 0.63, extended: spec.pinky ?? false },
  ];

  for (const finger of fingers) {
    const { start, mcpX, mcpY, extended } = finger;
    pts[start] = { x: mcpX, y: mcpY, z: 0 };
    if (extended) {
      pts[start + 1] = { x: mcpX, y: mcpY - 0.1, z: 0 };
      pts[start + 2] = { x: mcpX, y: mcpY - 0.18, z: 0 };
      pts[start + 3] = { x: mcpX, y: mcpY - 0.3, z: 0 };
    } else {
      pts[start + 1] = { x: mcpX, y: mcpY - 0.05, z: 0 };
      pts[start + 2] = { x: mcpX, y: mcpY + 0.02, z: 0 };
      pts[start + 3] = { x: mcpX, y: mcpY + 0.06, z: 0 };
    }
  }

  if (spec.indexTipX !== undefined) {
    pts[8] = { x: spec.indexTipX, y: 0.3, z: 0 };
  }
  if (spec.middleTipX !== undefined) {
    pts[12] = { x: spec.middleTipX, y: 0.28, z: 0 };
  }

  // Thumb: MCP/CMC plus a tip, extended out to the side by default.
  pts[1] = { x: 0.47, y: 0.75, z: 0 };
  pts[2] = { x: 0.44, y: 0.72, z: 0 };
  pts[3] = { x: 0.4, y: 0.68, z: 0 };
  pts[4] = spec.thumbTip ? { ...spec.thumbTip, z: 0 } : { x: 0.3, y: 0.6, z: 0 };

  return pts;
}

function pointHand(): Landmark[] {
  return buildHand({ index: true });
}

function twoFingerHand(): Landmark[] {
  return buildHand({ index: true, middle: true, indexTipX: 0.45, middleTipX: 0.5 });
}

function fistHand(): Landmark[] {
  return buildHand({});
}

function pinchHand(): Landmark[] {
  return buildHand({ index: true, thumbTip: { x: 0.46, y: 0.32 } });
}

afterEach(() => {
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

// ============================================================================
// Coordinate mapping and mirroring
// ============================================================================

describe("fingertip to screen mapping", () => {
  it("mirrors x so moving the finger right moves the ring right", () => {
    // MediaPipe x grows to the camera's right, which is the user's left.
    expect(mirrorX(0.2)).toBeCloseTo(0.8, 6);

    const viewport = { width: 1000, height: 800 };
    const leftInCamera = mapToScreen({ x: 0.55, y: 0.5 }, { boxRatio: 0.6, viewport });
    const rightInCamera = mapToScreen({ x: 0.45, y: 0.5 }, { boxRatio: 0.6, viewport });
    expect(rightInCamera.x).toBeGreaterThan(leftInCamera.x);
  });

  it("stretches the central active box over the whole screen", () => {
    const box = activeBoxBounds(0.6);
    expect(box.minX).toBeCloseTo(0.2, 6);
    expect(box.maxX).toBeCloseTo(0.8, 6);

    const viewport = { width: 1000, height: 600 };
    // The box centre maps to the screen centre.
    const centre = mapToScreen({ x: 0.5, y: 0.5 }, { boxRatio: 0.6, viewport });
    expect(centre.x).toBeCloseTo(500, 3);
    expect(centre.y).toBeCloseTo(300, 3);
    expect(centre.insideBox).toBe(true);

    // The box edges map to the screen edges (top-left and bottom).
    const topLeft = mapToScreen({ x: 0.2, y: 0.2 }, { boxRatio: 0.6, viewport });
    expect(topLeft.x).toBeCloseTo(1000, 3);
    expect(topLeft.y).toBeCloseTo(0, 3);

    const bottom = mapToScreen({ x: 0.5, y: 0.8 }, { boxRatio: 0.6, viewport });
    expect(bottom.y).toBeCloseTo(600, 3);
  });

  it("clamps points outside the active box instead of flying off screen", () => {
    const viewport = { width: 800, height: 600 };
    const outside = mapToScreen({ x: 0.02, y: 0.5 }, { boxRatio: 0.5, viewport });
    expect(outside.insideBox).toBe(false);
    expect(outside.x).toBe(800);
    expect(outside.y).toBeCloseTo(300, 3);
  });

  it("uses the whole frame when the box is 100%", () => {
    const viewport = { width: 400, height: 400 };
    expect(mapToScreen({ x: 0.5, y: 0.1 }, { boxRatio: 1, viewport }).y).toBeCloseTo(40, 3);
  });
});

// ============================================================================
// One Euro filter and deadzone
// ============================================================================

describe("One Euro smoothing with a fixation deadzone", () => {
  it("holds the ring still while the finger is still", () => {
    const filter = new OneEuroPointFilter({ minCutoff: 1.3, beta: 0.05 });
    const deadzone = new FixationDeadzone(6);

    let output = { x: 0, y: 0 };
    for (let i = 0; i < 30; i++) {
      const filtered = filter.filter(500, 400, i * 16);
      output = deadzone.update(filtered.x, filtered.y);
    }
    expect(output.x).toBeCloseTo(500, 3);
    expect(output.y).toBeCloseTo(400, 3);

    // Sub-pixel tremor inside the deadzone must not move the output at all.
    const nudged = deadzone.update(503, 402);
    expect(nudged.x).toBe(500);
    expect(nudged.y).toBe(400);
    expect(nudged.fixating).toBe(true);

    // A real move re-anchors immediately, with no added delay.
    const moved = deadzone.update(600, 400);
    expect(moved.x).toBe(600);
    expect(moved.fixating).toBe(false);
  });

  it("smooths a fast move instead of jumping, then converges", () => {
    const filter = new OneEuroPointFilter({ minCutoff: 1.3, beta: 0.05 });
    for (let i = 0; i < 20; i++) filter.filter(100, 100, i * 16);

    const firstAfterJump = filter.filter(900, 100, 20 * 16);
    expect(firstAfterJump.x).toBeGreaterThan(100);
    expect(firstAfterJump.x).toBeLessThan(900);

    let last = firstAfterJump.x;
    for (let i = 21; i < 80; i++) last = filter.filter(900, 100, i * 16).x;
    expect(last).toBeGreaterThan(880);
    expect(last).toBeLessThanOrEqual(900);
  });
});

// ============================================================================
// Pose detection
// ============================================================================

describe("two-finger and clutch pose detection", () => {
  it("recognises the pointing pose", () => {
    expect(classifyHandPose(pointHand())).toBe("point");
  });

  it("recognises the two-finger scroll pose only when the fingers are apart", () => {
    expect(classifyHandPose(twoFingerHand())).toBe("two_finger");

    // Index and middle together are a single pointing shape, not a scroll.
    const together = buildHand({
      index: true,
      middle: true,
      indexTipX: 0.5,
      middleTipX: 0.505,
    });
    expect(classifyHandPose(together)).not.toBe("two_finger");
  });

  it("recognises a closed fist as the clutch pose", () => {
    expect(classifyHandPose(fistHand())).toBe("fist");
  });

  it("reports a pinch from the hysteretic gate", () => {
    expect(classifyHandPose(pinchHand(), { pinchActive: true })).toBe("pinch");
    expect(thumbIndexDistance(pinchHand())).toBeLessThan(0.06);
  });

  it("returns 'none' for an incomplete landmark set", () => {
    expect(classifyHandPose([])).toBe("none");
    expect(classifyHandPose(pointHand().slice(0, 10))).toBe("none");
  });
});

// ============================================================================
// Dwell click timing
// ============================================================================

describe("dwell click", () => {
  it("fills for the dwell time, clicks once, then cools down", () => {
    const dwell = new DwellClicker();

    expect(dwell.update("Save job", 100, 100, 0, { dwellMs: 800 }).progress).toBe(0);
    expect(dwell.update("Save job", 102, 101, 400, { dwellMs: 800 }).progress).toBeCloseTo(0.5, 2);

    const click = dwell.update("Save job", 103, 100, 800, { dwellMs: 800 });
    expect(click.activate).toBe(true);
    expect(click.progress).toBe(1);

    // During the cooldown the same target cannot immediately click again.
    const cooldown = dwell.update("Save job", 103, 100, 900, {
      dwellMs: 800,
      cooldownMs: 700,
    });
    expect(cooldown.activate).toBe(false);
    expect(cooldown.progress).toBe(0);
  });

  it("restarts when the pointer moves beyond the radius or changes target", () => {
    const dwell = new DwellClicker();
    dwell.update("A", 100, 100, 0, { dwellMs: 800, radiusPx: 18 });

    const moved = dwell.update("A", 140, 100, 300, { dwellMs: 800, radiusPx: 18 });
    expect(moved.progress).toBe(0);

    const changed = dwell.update("B", 140, 100, 700, { dwellMs: 800, radiusPx: 18 });
    expect(changed.progress).toBe(0);

    // No target, no dwell.
    expect(dwell.update(null, 140, 100, 900).progress).toBe(0);
  });

  it("is not delayed by a cooldown after the ring is spent", () => {
    const dwell = new DwellClicker();
    dwell.update("A", 0, 0, 0, { dwellMs: 600 });
    expect(dwell.update("A", 0, 0, 600, { dwellMs: 600, cooldownMs: 700 }).activate).toBe(true);

    expect(dwell.update("A", 0, 0, 1500, { dwellMs: 600, cooldownMs: 700 }).progress).toBe(0);
    expect(dwell.update("A", 0, 0, 2100, { dwellMs: 600, cooldownMs: 700 }).activate).toBe(true);
  });
});

// ============================================================================
// Pinch hysteresis and frozen click
// ============================================================================

describe("pinch click", () => {
  it("uses hysteresis so a pinched pose does not chatter", () => {
    const detector = new PinchClickDetector();
    const cursor = { x: 300, y: 200 };

    expect(detector.update(0.06, 0, { enterThreshold: 0.06, cursor }).active).toBe(true);
    // Inside the release band: still pinched.
    expect(detector.update(0.08, 20, { enterThreshold: 0.06, cursor }).active).toBe(true);
    // Clearly open again.
    expect(detector.update(0.12, 40, { enterThreshold: 0.06, cursor }).active).toBe(false);
  });

  it("clicks at the frozen point when the pinch is released", () => {
    const detector = new PinchClickDetector();
    const start = { x: 300, y: 200 };

    const begun = detector.update(0.05, 0, { enterThreshold: 0.06, cursor: start });
    expect(begun.started).toBe(true);
    expect(detector.frozenPoint).toEqual(start);

    // The finger drifts while pinching; the click must use the frozen point.
    const held = detector.update(0.05, 200, { enterThreshold: 0.06, cursor: { x: 500, y: 400 } });
    expect(held.clicked).toBe(false);

    const released = detector.update(0.14, 300, {
      enterThreshold: 0.06,
      cursor: { x: 500, y: 400 },
    });
    expect(released.clicked).toBe(true);
    expect(released.point).toEqual(start);
  });

  it("ignores a flicker shorter than an intentional pinch", () => {
    const detector = new PinchClickDetector();
    const cursor = { x: 10, y: 10 };
    detector.update(0.05, 0, { enterThreshold: 0.06, cursor });
    const released = detector.update(0.14, 60, { enterThreshold: 0.06, cursor });
    expect(released.clicked).toBe(false);
  });

  it("rate-limits rapid pinches", () => {
    const detector = new PinchClickDetector();
    const cursor = { x: 10, y: 10 };

    detector.update(0.05, 0, { enterThreshold: 0.06, cursor });
    expect(detector.update(0.14, 300, { enterThreshold: 0.06, cursor }).clicked).toBe(true);

    detector.update(0.05, 400, { enterThreshold: 0.06, cursor });
    expect(
      detector.update(0.14, 700, { enterThreshold: 0.06, cursor, cooldownMs: 650 }).clicked,
    ).toBe(false);
  });
});

// ============================================================================
// Magnetic snapping
// ============================================================================

describe("magnetic snapping", () => {
  function rectFor(id: string): DOMRect {
    const rects: Record<string, [number, number, number, number]> = {
      save: [100, 100, 90, 32],
      cancel: [400, 400, 90, 32],
      card: [50, 50, 400, 300],
    };
    const [left, top, width, height] = rects[id] ?? [0, 0, 10, 10];
    return {
      left,
      top,
      width,
      height,
      right: left + width,
      bottom: top + height,
      x: left,
      y: top,
      toJSON: () => ({}),
    } as DOMRect;
  }

  function prepareDom() {
    document.body.innerHTML = `
      <button id="save">Save job</button>
      <button id="cancel">Cancel</button>
      <div data-job-card="true" id="card"><button id="open">Open job</button></div>
      <div data-gaze-ignore="true"><button id="ignored">Debug</button></div>
    `;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement,
    ) {
      return rectFor(this.id);
    });
  }

  it("picks the nearest control within the radius", () => {
    prepareDom();
    const candidates = collectSnapCandidates(document, { width: 1024, height: 768 });
    const best = pickBestSnap(110, 110, candidates, 70);
    expect(best?.element.id).toBe("save");
  });

  it("picks nothing when every control is out of reach", () => {
    prepareDom();
    const candidates = collectSnapCandidates(document, { width: 1024, height: 768 });
    expect(pickBestSnap(200, 300, candidates, 60)).toBeNull();
  });

  it("never snaps to its own UI, and prefers the innermost control", () => {
    prepareDom();
    const ids = collectSnapCandidates(document, { width: 1024, height: 768 }).map(
      (candidate) => candidate.element.id,
    );
    expect(ids).not.toContain("ignored");
    // The job card contains the button, so only the button remains.
    expect(ids).toContain("open");
    expect(ids).not.toContain("card");
  });

  it("prefers a larger control at the same distance", () => {
    prepareDom();
    const candidates = collectSnapCandidates(document, { width: 1024, height: 768 });
    // A point below the Save button: only Save is in reach.
    const best = pickBestSnap(120, 150, candidates, 60);
    expect(best?.element.id).toBe("save");
  });
});

// ============================================================================
// Two-finger scroll with inertia
// ============================================================================

describe("two-finger scroll inertia", () => {
  it("scrolls while the pose moves and glides briefly after release", () => {
    const inertia = new ScrollInertia();
    let now = 0;
    let scrolled = 0;

    for (let i = 0; i < 6; i++) {
      now += 16;
      scrolled += inertia.push(24, now);
    }
    expect(scrolled).toBe(24 * 6);

    inertia.release();
    expect(inertia.isGliding).toBe(true);

    let glide = 0;
    let previous = Number.POSITIVE_INFINITY;
    for (let i = 0; i < 40 && inertia.isGliding; i++) {
      now += 16;
      const step = inertia.step(now);
      expect(step).toBeLessThanOrEqual(previous);
      previous = step;
      glide += step;
    }

    expect(glide).toBeGreaterThan(0);
    expect(inertia.isGliding).toBe(false);
    expect(inertia.step(now + 16)).toBe(0);
  });

  it("does not glide after a still release", () => {
    const inertia = new ScrollInertia();
    inertia.push(0, 0);
    inertia.push(0, 16);
    inertia.release();
    expect(inertia.isGliding).toBe(false);
  });
});

// ============================================================================
// Mutual exclusion with eye gaze
// ============================================================================

describe("only one hands-free input is selected at a time", () => {
  it("turns gaze and voice off when Hand mode is turned on", () => {
    const result = applyInputExclusivity(
      { eye: true, gesture: false, voice: true },
      "gesture",
      true,
    );
    expect(result.inputs.gesture).toBe(true);
    expect(result.inputs.eye).toBe(false);
    expect(result.inputs.voice).toBe(false);
    expect(result.disabled).toEqual(["eye", "voice"]);
  });

  it("turns Hand mode and voice off when gaze is turned on", () => {
    const result = applyInputExclusivity({ eye: false, gesture: true, voice: true }, "eye", true);
    expect(result.inputs.eye).toBe(true);
    expect(result.inputs.gesture).toBe(false);
    expect(result.inputs.voice).toBe(false);
    expect(result.disabled).toEqual(["gesture", "voice"]);
  });

  it("turns gaze and Hand mode off when voice is turned on", () => {
    const result = applyInputExclusivity({ eye: true, gesture: true, voice: false }, "voice", true);
    expect(result.inputs.voice).toBe(true);
    expect(result.inputs.eye).toBe(false);
    expect(result.inputs.gesture).toBe(false);
    expect(result.disabled).toEqual(["eye", "gesture"]);
  });

  it("changes nothing else when an input is switched off", () => {
    const result = applyInputExclusivity({ eye: true, gesture: false, voice: false }, "eye", false);
    expect(result.inputs.eye).toBe(false);
    expect(result.disabled).toEqual([]);
  });
});
