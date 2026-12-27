import { describe, expect, it } from "vitest";
import { presentationForFace } from "../src/lib/face/face-analysis";

describe("pairing original and normalized camera analysis", () => {
  const box = [10, 20, 100, 100];
  it("uses only scores from a single overlapping face", () => {
    expect(presentationForFace(box, [{ box: [14, 23, 98, 100], real: 0.84, live: 0.92 }])).toEqual({ real: 0.84, live: 0.92 });
  });
  it("never accepts an empty, different, or multi-face normalized result", () => {
    expect(presentationForFace(box, [])).toEqual({});
    expect(presentationForFace(box, [{ box: [200, 200, 100, 100], live: 0.99, real: 0.99 }])).toEqual({});
    expect(presentationForFace(box, [{ box, live: 0.99 }, { box, live: 0.99 }])).toEqual({});
    expect(presentationForFace(undefined, [{ box, live: 0.99 }])).toEqual({});
  });
  it("preserves negative evidence and fails closed on invalid scores", () => {
    expect(presentationForFace(box, [{ box, real: 0, live: 0.1 }])).toEqual({ real: 0, live: 0.1 });
    expect(presentationForFace(box, [{ box, real: NaN, live: 1.1 }])).toEqual({ real: undefined, live: undefined });
  });
});
