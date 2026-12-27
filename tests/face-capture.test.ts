import { describe, expect, it } from "vitest";
import { averageEmbedding, captureComplete, matchesCapture, passiveEvidence, readAttempts, recordFailure, LOCKOUT_MS, type CaptureSample } from "../src/lib/face/face-capture";

const samples = (embedding: number[], count = 8, real?: number): CaptureSample[] =>
  Array.from({ length: count }, () => ({ embedding, blinking: false, real }));

describe("face capture rules", () => {
  it("requires eight samples and two seconds, with no required blink or head turn", () => {
    expect(captureComplete(samples([1, 0], 7), 2100)).toBe(false);
    expect(captureComplete(samples([1, 0]), 1999)).toBe(false);
    expect(captureComplete(samples([1, 0]), 2000)).toBe(true);
  });
  it("averages valid samples and rejects invalid data", () => {
    expect(averageEmbedding(samples([2, 0]))).toEqual([1, 0]);
    expect(averageEmbedding(samples([0, 0]))).toBeNull();
    expect(averageEmbedding(samples([NaN, 1]))).toBeNull();
    expect(averageEmbedding(samples([1, 0], 7))).toBeNull();
  });
  it("matches a whole capture and three consecutive supporting frames", () => {
    expect(matchesCapture(samples([1, 0]), [1, 0])).toBe(true);
    expect(matchesCapture(samples([0, 1]), [1, 0])).toBe(false);
    const alternating = Array.from({ length: 8 }, (_, i) => ({ embedding: i % 2 ? [1, 0] : [0, 1], blinking: false }));
    expect(matchesCapture(alternating, [1, 0], 0.6)).toBe(false);
  });
  it("accepts passive anti-spoof evidence with no blink and reports negative model output", () => {
    expect(passiveEvidence(samples([1, 0], 8, 0.8)).positive).toBe(true);
    expect(passiveEvidence(samples([1, 0], 8, 0.2)).suspicious).toBe(true);
    expect(passiveEvidence(samples([1, 0])).positive).toBe(false);
    expect(passiveEvidence(samples([1, 0], 3, 0.9)).positive).toBe(false);
    expect(passiveEvidence(samples([1, 0], 8, 0.55)).positive).toBe(false);
    expect(passiveEvidence(samples([1, 0]).map(sample => ({ ...sample, blinking: true }))).positive).toBe(false);
  });
  it("pauses after three failed attempts, keeps the pause and resets after expiry", () => {
    let state = { failures: 0, until: 0 };
    state = recordFailure(state, 100);
    expect(state.failures).toBe(1);
    state = recordFailure(state, 200);
    state = recordFailure(state, 300);
    expect(state.until).toBe(300 + LOCKOUT_MS);
    expect(recordFailure(state, 301)).toEqual(state);
    expect(readAttempts(JSON.stringify(state), state.until + 1)).toEqual({ failures: 0, until: 0 });
    expect(readAttempts("invalid", 0)).toEqual({ failures: 0, until: 0 });
  });
});
