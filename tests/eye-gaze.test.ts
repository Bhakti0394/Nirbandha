// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BlinkGate,
  DwellStabilizer,
  findGazeTarget,
  labelForGazeTarget,
} from "@/lib/eye-tracking/gaze-selection";

function mockElementAt(element: Element | null) {
  const spy = vi.fn(() => element);
  document.elementFromPoint = spy as unknown as typeof document.elementFromPoint;
  return spy;
}

describe("gaze target selection", () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <nav aria-label="Main">
        <a id="jobs-link" href="/jobs"><span id="jobs-text">Jobs</span></a>
        <a id="apps-link" href="/applications">Applications</a>
      </nav>
      <button id="apply" aria-label="Apply for this job">Apply</button>
      <button id="disabled" disabled>Save</button>
      <div id="blank"><p>Some paragraph with no control</p></div>
      <form><input id="search" /></form>
      <div data-gaze-ignore="status"><button id="own-control">Turn off</button></div>
    `;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns null over blank space so nothing is ever activated there", () => {
    const blank = document.getElementById("blank")!;
    mockElementAt(blank.querySelector("p"));
    expect(findGazeTarget(10, 10)).toBeNull();
  });

  it("resolves the navigation link under a child element", () => {
    mockElementAt(document.getElementById("jobs-text"));
    const target = findGazeTarget(100, 40);
    expect(target?.element.id).toBe("jobs-link");
    expect(target?.label).toBe("Jobs");
  });

  it("prefers an explicit aria-label for the tooltip label", () => {
    const apply = document.getElementById("apply")! as HTMLElement;
    expect(labelForGazeTarget(apply)).toBe("Apply for this job");
  });

  it("never returns a disabled control", () => {
    mockElementAt(document.getElementById("disabled"));
    expect(findGazeTarget(10, 10)).toBeNull();
  });

  it("ignores Nirbandha's own gaze controls", () => {
    mockElementAt(document.getElementById("own-control"));
    expect(findGazeTarget(10, 10)).toBeNull();
  });

  it("returns an input, so a text field can be focused by gaze", () => {
    mockElementAt(document.getElementById("search"));
    expect(findGazeTarget(10, 10)?.element.id).toBe("search");
  });
});

describe("deliberate blink gate", () => {
  it("ignores an ordinary 150 ms blink", () => {
    const gate = new BlinkGate();
    expect(gate.update(0.7, 0).closed).toBe(true);
    expect(gate.update(0.8, 100).closed).toBe(true);
    const release = gate.update(0.1, 150);
    expect(release.intentional).toBe(false);
    expect(release.closed).toBe(false);
  });

  it("accepts a blink held for 450 ms", () => {
    const gate = new BlinkGate();
    gate.update(0.7, 0);
    gate.update(0.8, 250);
    expect(gate.update(0.9, 400).closed).toBe(true);
    expect(gate.update(0.1, 450).intentional).toBe(true);
  });

  it("does not chatter when the blink score hovers at the threshold", () => {
    const gate = new BlinkGate();
    gate.update(0.6, 0);
    // 0.5 is above the release threshold (0.32) so the eyes stay counted closed.
    expect(gate.update(0.5, 100).closed).toBe(true);
    expect(gate.update(0.58, 200).closed).toBe(true);
    expect(gate.update(0.1, 450).intentional).toBe(true);
  });

  it("ignores eyes that stay closed for too long", () => {
    const gate = new BlinkGate();
    gate.update(0.9, 0);
    expect(gate.update(0.9, 1500).intentional).toBe(false);
    expect(gate.update(0.1, 1600).intentional).toBe(false);
  });

  it("fires once per blink and respects the cooldown", () => {
    const gate = new BlinkGate();
    gate.update(0.8, 0);
    const first = gate.update(0.1, 450);
    expect(first.intentional).toBe(true);

    // A second deliberate blink released inside the cooldown is swallowed.
    gate.update(0.8, 600);
    const second = gate.update(0.1, 1000);
    expect(second.intentional).toBe(false);

    // After the cooldown, a new blink works again.
    gate.update(0.8, 2000);
    expect(gate.update(0.1, 2450).intentional).toBe(true);
  });

  it("reports fill progress toward the minimum blink length", () => {
    const gate = new BlinkGate();
    gate.update(0.8, 0);
    expect(gate.update(0.8, 175).progress).toBeCloseTo(0.5, 2);
    expect(gate.update(0.8, 350).progress).toBe(1);
  });
});

describe("dwell stabilizer", () => {
  let element: HTMLElement;
  const options = { radiusPx: 50, dwellMs: 1000 };

  beforeEach(() => {
    element = document.createElement("button");
    document.body.appendChild(element);
  });

  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("fills while the gaze rests on the same control", () => {
    const dwell = new DwellStabilizer();
    expect(dwell.update(element, 100, 100, 0, options).progress).toBe(0);
    expect(dwell.update(element, 100, 100, 500, options).progress).toBeCloseTo(0.5, 2);
    expect(dwell.update(element, 100, 100, 999, options).activate).toBe(false);
    expect(dwell.update(element, 100, 100, 1000, options).activate).toBe(true);
  });

  it("restarts when the gaze moves to another control", () => {
    const other = document.createElement("button");
    const dwell = new DwellStabilizer();
    dwell.update(element, 100, 100, 0, options);
    dwell.update(element, 100, 100, 900, options);
    const moved = dwell.update(other, 400, 400, 950, options);
    expect(moved.progress).toBe(0);
    expect(moved.activate).toBe(false);
  });

  it("restarts when the gaze drifts beyond the radius", () => {
    const dwell = new DwellStabilizer();
    dwell.update(element, 100, 100, 0, options);
    const drifted = dwell.update(element, 100, 200, 900, options);
    expect(drifted.progress).toBe(0);
    // The new anchor starts at the drifted position.
    expect(dwell.update(element, 100, 200, 1200, options).progress).toBeCloseTo(0.3, 2);
  });

  it("never activates over blank space", () => {
    const dwell = new DwellStabilizer();
    for (let t = 0; t <= 3000; t += 100) {
      expect(dwell.update(null, 0, 0, t, options).activate).toBe(false);
    }
  });
});
