import { describe, expect, it } from "vitest";
import { PAD_SIZE, padCrop, padInput, padLiveProbability } from "../src/lib/face/minifasnet-input";
import { evaluateCapture } from "../src/lib/face/face-capture";

describe("MiniFASNetV2 inference contract", () => {
  it("uses scaled, bounded camera crops", () => {
    expect(padCrop([100, 100, 100, 100], 400, 400)).toEqual({left: 15, top: 15, width: 271, height: 271});
    expect(padCrop([0, 0, 100, 100], 200, 200)).toEqual({left: 0, top: 0, width: 150, height: 150});
    expect(padCrop([0, 0, 0, 20], 200, 200)).toBeNull();
    expect(padCrop([NaN, 0, 20, 20], 200, 200)).toBeNull();
  });
  it("packs raw pixels in planar BGR order without normalization", () => {
    const n = PAD_SIZE ** 2;
    const rgba = new Uint8ClampedArray(n * 4);
    rgba.set([255, 128, 17, 255]);
    const input = padInput(rgba)!;
    expect(input.length).toBe(n * 3);
    expect([input[0], input[n], input[2 * n]]).toEqual([17, 128, 255]);
    expect(padInput([1, 2, 3, 4])).toBeNull();
  });
  it("uses the genuine-class index and rejects malformed logits", () => {
    expect(padLiveProbability([0, 10, 0])!).toBeGreaterThan(0.99);
    expect(padLiveProbability([10, 0, 0])!).toBeLessThan(0.01);
    expect(padLiveProbability([0, 0, 10])!).toBeLessThan(0.01);
    expect(padLiveProbability([NaN, 0, 0])).toBe(undefined);
    expect(padLiveProbability([1, 2])).toBe(undefined);
  });
  it("requires PAD and identity independently and does not require a blink", () => {
    const samples = Array.from({length: 12}, (_, i) => ({
      embedding: [1, 0], blinking: false, capturedAt: i * 230,
      live: padLiveProbability([0, 10, 0]),
    }));
    expect(evaluateCapture(samples, [1, 0])).toBe("ready");
    expect(evaluateCapture(samples, [0, 1])).toBe("identity");
    expect(evaluateCapture(samples.map(s => ({...s, live: padLiveProbability([10, 0, 0])})), [1, 0])).toBe("liveness");
    expect(evaluateCapture(samples.map(s => ({...s, live: undefined})), [1, 0])).toBe("liveness");
  });
});
