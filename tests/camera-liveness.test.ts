import { describe, expect, it } from "vitest";
import { cameraLivenessInput, realLivenessProbability, LIVENESS_INPUT_SIZE } from "../src/lib/face/camera-liveness";
import { evaluateCapture } from "../src/lib/face/face-capture";

describe("bundled camera liveness model contract", () => {
  it("packs RGB camera data as normalized BGR pixels", () => {
    const rgba = new Uint8ClampedArray(LIVENESS_INPUT_SIZE ** 2 * 4);
    rgba.set([255, 128, 0, 255, 0, 0, 255, 255]);
    const input = cameraLivenessInput(rgba)!;
    expect(input.length).toBe(32 * 32 * 3);
    expect(Array.from(input.slice(0, 6))).toEqual([0, Math.fround(128 / 255), 1, 1, 0, 0]);
    expect(cameraLivenessInput(new Uint8ClampedArray(4))).toBeNull();
  });
  it("uses the real class, never the fake class", () => {
    expect(realLivenessProbability([0.9, 0.1])).toBe(0.1);
    expect(realLivenessProbability([0.1, 0.9])).toBe(0.9);
    expect(realLivenessProbability([0, 1])).toBe(1);
  });
  it("fails closed on invalid model output", () => {
    for (const result of [[0.9], [0.9, 0.9], [NaN, 0.9], [-0.2, 1.2], [0.2, 0.3, 0.5]]) {
      expect(realLivenessProbability(result)).toBe(undefined);
    }
  });
  it("rejects a high fake-class score even when identity and real-face model agree", () => {
    const samples = Array.from({ length: 16 }, (_, i) => ({
      embedding: [1, 0], blinking: false, real: 0.8, live: realLivenessProbability([0.9, 0.1]), capturedAt: i * 250,
    }));
    expect(evaluateCapture(samples, [1, 0])).toBe("liveness");
    expect(evaluateCapture(samples.map(sample => ({ ...sample, live: realLivenessProbability([0.1, 0.9]) })), [1, 0])).toBe("ready");
    expect(evaluateCapture(samples.map(sample => ({ ...sample, live: realLivenessProbability([0.1, 0.9]) })), [0, 1])).toBe("identity");
  });
});
