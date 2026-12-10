// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FixationDeadzone,
  OneEuroFilter,
  OneEuroPointFilter,
} from "@/lib/eye-tracking/one-euro-filter";
import {
  collectSnapCandidates,
  distanceToRect,
  pickBestSnap,
  scoreSnapCandidate,
  type SnapCandidate,
} from "@/lib/eye-tracking/gaze-snap";
import { headPoseFromMatrix } from "@/lib/eye-tracking/head-pose";

const FRAME_MS = 1000 / 30;

function candidate(
  left: number,
  top: number,
  width: number,
  height: number,
  label = "control",
): SnapCandidate {
  return {
    element: document.createElement("button"),
    left,
    top,
    width,
    height,
    label,
  };
}

describe("One Euro filter", () => {
  it("returns a steady signal unchanged", () => {
    const filter = new OneEuroFilter({ minCutoff: 1.2, beta: 0.05 });
    let output = 0;
    for (let i = 1; i <= 30; i++) {
      output = filter.filter(120, i * FRAME_MS);
    }
    expect(output).toBeCloseTo(120, 6);
  });

  it("smooths a small step instead of jumping to it", () => {
    const filter = new OneEuroFilter({ minCutoff: 1.2, beta: 0.05 });
    filter.filter(100, 0);
    const output = filter.filter(102, FRAME_MS);
    expect(output).toBeGreaterThan(100);
    expect(output).toBeLessThan(102);
  });

  it("responds faster with a higher speed coefficient", () => {
    const slow = new OneEuroFilter({ minCutoff: 1.2, beta: 0 });
    const fast = new OneEuroFilter({ minCutoff: 1.2, beta: 0.05 });
    slow.filter(100, 0);
    fast.filter(100, 0);
    const slowStep = slow.filter(104, FRAME_MS);
    const fastStep = fast.filter(104, FRAME_MS);
    expect(fastStep).toBeGreaterThan(slowStep);
  });

  it("follows a fast saccade almost immediately", () => {
    const filter = new OneEuroFilter({ minCutoff: 1.2, beta: 0.05 });
    filter.filter(100, 0);
    // One camera frame after a 500 px saccade the filter has already moved most
    // of the way, and the next frame is effectively at the target.
    const firstFrame = filter.filter(600, FRAME_MS);
    expect(firstFrame).toBeGreaterThan(570);
    expect(filter.filter(600, 2 * FRAME_MS)).toBeGreaterThan(598);
  });

  it("forgets its history on reset", () => {
    const filter = new OneEuroFilter();
    filter.filter(100, 0);
    filter.filter(300, FRAME_MS);
    filter.reset();
    expect(filter.filter(50, 2 * FRAME_MS)).toBe(50);
  });

  it("filters x and y independently", () => {
    const filter = new OneEuroPointFilter({ minCutoff: 1.2, beta: 0.05 });
    filter.filter(10, 20, 0);
    const point = filter.filter(11, 21, FRAME_MS);
    expect(point.x).toBeGreaterThan(10);
    expect(point.x).toBeLessThan(11);
    expect(point.y).toBeGreaterThan(20);
    expect(point.y).toBeLessThan(21);
  });
});

describe("fixation deadzone", () => {
  it("holds the cursor against sub-radius tremor", () => {
    const deadzone = new FixationDeadzone(7);
    deadzone.update(200, 200);
    const jittered = deadzone.update(204, 197);
    expect(jittered).toEqual({ x: 200, y: 200, fixating: true });
  });

  it("passes a deliberate move straight through", () => {
    const deadzone = new FixationDeadzone(7);
    deadzone.update(200, 200);
    const moved = deadzone.update(260, 240);
    expect(moved).toEqual({ x: 260, y: 240, fixating: false });
  });

  it("re-anchors so the next small tremor is held at the new spot", () => {
    const deadzone = new FixationDeadzone(7);
    deadzone.update(100, 100);
    deadzone.update(300, 300);
    expect(deadzone.update(302, 301)).toEqual({ x: 300, y: 300, fixating: true });
  });

  it("treats a zero radius as no deadzone", () => {
    const deadzone = new FixationDeadzone(0);
    deadzone.update(50, 50);
    expect(deadzone.update(51, 50).x).toBe(51);
  });
});

describe("gaze snapping", () => {
  it("measures distance to the nearest edge", () => {
    const rect = { left: 100, top: 100, width: 50, height: 20 };
    expect(distanceToRect(120, 110, rect)).toBe(0);
    expect(distanceToRect(120, 140, rect)).toBe(20);
    expect(distanceToRect(40, 20, rect)).toBeCloseTo(Math.hypot(60, 80), 6);
  });

  it("ignores controls outside the snap radius", () => {
    const far = candidate(400, 400, 40, 40);
    expect(scoreSnapCandidate(100, 100, far, 90)).toBeNull();
    expect(pickBestSnap(100, 100, [far], 90)).toBeNull();
  });

  it("prefers the control the gaze is inside over a nearby one", () => {
    const near = candidate(120, 120, 30, 30, "near");
    const under = candidate(90, 90, 40, 40, "under");
    const best = pickBestSnap(100, 100, [near, under], 90);
    expect(best?.label).toBe("under");
  });

  it("prefers a larger control when both contain the gaze point", () => {
    const small = candidate(95, 95, 20, 20, "small");
    const large = candidate(0, 0, 300, 300, "large");
    expect(pickBestSnap(100, 100, [small, large], 90)?.label).toBe("large");
  });

  it("returns null over blank space with no candidates", () => {
    expect(pickBestSnap(10, 10, [], 90)).toBeNull();
  });

  it("prefers a closer control of equal size", () => {
    const closer = candidate(140, 100, 30, 30, "closer");
    const farther = candidate(180, 100, 30, 30, "farther");
    expect(pickBestSnap(100, 112, [farther, closer], 120)?.label).toBe("closer");
  });
});

describe("collecting snap candidates", () => {
  const originalRect = Element.prototype.getBoundingClientRect;

  beforeEach(() => {
    document.body.innerHTML = "";
  });

  afterEach(() => {
    Element.prototype.getBoundingClientRect = originalRect;
    vi.restoreAllMocks();
  });

  function stubRects(rects: Map<Element, DOMRect>) {
    Element.prototype.getBoundingClientRect = function (this: Element) {
      return rects.get(this) ?? ({ x: 0, y: 0, width: 0, height: 0 } as DOMRect);
    } as typeof Element.prototype.getBoundingClientRect;
  }

  function rect(left: number, top: number, width: number, height: number): DOMRect {
    return {
      x: left,
      y: top,
      left,
      top,
      width,
      height,
      right: left + width,
      bottom: top + height,
      toJSON: () => ({}),
    } as DOMRect;
  }

  it("reduces nested candidates to the innermost control", () => {
    document.body.innerHTML = `
      <div data-job-card="true" id="card">
        <button id="apply">Apply</button>
      </div>
    `;
    const card = document.getElementById("card")!;
    const button = document.getElementById("apply")!;
    stubRects(
      new Map<Element, DOMRect>([
        [card, rect(0, 0, 400, 200)],
        [button, rect(20, 20, 120, 44)],
      ]),
    );

    const candidates = collectSnapCandidates(document, { width: 1024, height: 768 });
    expect(candidates.map((c) => c.element.id)).toEqual(["apply"]);
  });

  it("skips disabled controls and Nirbandha's own gaze UI", () => {
    document.body.innerHTML = `
      <button id="disabled" disabled>Save</button>
      <div data-gaze-ignore="status"><button id="own">Recenter</button></div>
      <button id="ok">Apply</button>
    `;
    const disabled = document.getElementById("disabled")!;
    const own = document.getElementById("own")!;
    const ok = document.getElementById("ok")!;
    stubRects(
      new Map<Element, DOMRect>([
        [disabled, rect(0, 0, 100, 40)],
        [own, rect(0, 60, 100, 40)],
        [ok, rect(0, 120, 100, 40)],
      ]),
    );

    const candidates = collectSnapCandidates(document, { width: 1024, height: 768 });
    expect(candidates.map((c) => c.element.id)).toEqual(["ok"]);
  });
});

describe("head pose", () => {
  it("reads yaw from a 20 degree rotation matrix", () => {
    const theta = (20 * Math.PI) / 180;
    const cos = Math.cos(theta);
    const sin = Math.sin(theta);
    // Column-major 4x4 rotation about the vertical axis.
    const matrix = [cos, 0, -sin, 0, 0, 1, 0, 0, sin, 0, cos, 0, 0, 0, 0, 1];
    const pose = headPoseFromMatrix(matrix);
    expect(pose?.yaw).toBeCloseTo(20, 1);
    expect(pose?.pitch).toBeCloseTo(0, 1);
  });

  it("returns null when the matrix is missing or malformed", () => {
    expect(headPoseFromMatrix(null)).toBeNull();
    expect(headPoseFromMatrix([1, 0, 0])).toBeNull();
  });

  it("reads pitch from a rotation about the horizontal axis", () => {
    const theta = (15 * Math.PI) / 180;
    const cos = Math.cos(theta);
    const sin = Math.sin(theta);
    const matrix = [1, 0, 0, 0, 0, cos, sin, 0, 0, -sin, cos, 0, 0, 0, 0, 1];
    const pose = headPoseFromMatrix(matrix);
    expect(pose?.pitch).toBeCloseTo(15, 1);
  });
});
