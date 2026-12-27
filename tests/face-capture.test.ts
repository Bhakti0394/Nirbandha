import { describe, expect, it } from "vitest";
import { averageEmbedding, evaluateCapture, captureComplete, matchesCapture, passiveEvidence, readAttempts, recordFailure, LOCKOUT_MS, captureProgress, verificationBudgetExpired, VERIFICATION_REFINEMENT_MS, VERIFICATION_REFINEMENT_FRAMES, withFaceTimeout, type CaptureSample } from "../src/lib/face/face-capture";

const samples = (embedding: number[], count = 8, real?: number, live = 0.80): CaptureSample[] =>
  Array.from({ length: count }, () => ({ embedding, blinking: false, real, live }));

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
    expect(passiveEvidence(samples([1, 0], 8, 0.62)).positive).toBe(true);
    const negative = [...samples([1, 0], 7, 0.8), ...samples([1, 0], 1, 0.2)];
    expect(passiveEvidence(negative).positive).toBe(false);
    expect(passiveEvidence(samples([1, 0]).map(sample => ({ ...sample, blinking: true }))).positive).toBe(false);
  });
  it("uses the camera-liveness model for ambiguous real-face scores only with strong supporting evidence", () => {
    const ambiguous = samples([1, 0], 16, 0.469, 0.95).map((sample, i) => ({ ...sample, capturedAt: i * 230 }));
    expect(passiveEvidence(ambiguous).route).toBe("strong-live");
    expect(evaluateCapture(ambiguous, [1, 0])).toBe("ready");
    expect(evaluateCapture(ambiguous, [0, 1])).toBe("identity");
    expect(evaluateCapture(ambiguous.map(sample => ({ ...sample, live: 0.52 })), [1, 0])).toBe("liveness");
    expect(evaluateCapture(ambiguous.map(sample => ({ ...sample, live: undefined })), [1, 0])).toBe("liveness");
    expect(evaluateCapture(ambiguous.map(sample => ({ ...sample, real: 0.2 })), [1, 0])).toBe("liveness");
    expect(passiveEvidence(samples([1, 0], 8, 0.95, 0.25)).positive).toBe(false);
    const inconclusive = samples([1, 0], 16, 0.453, 0.429).map((sample, i) => ({ ...sample, capturedAt: i * 230 }));
    expect(evaluateCapture(inconclusive, [1, 0])).toBe("liveness");
    const missingPairs = ambiguous.map((sample, i) => i < 8 ? { ...sample, live: undefined } : { ...sample, real: undefined });
    expect(passiveEvidence(missingPairs).positive).toBe(false);
  });
  it("waits for a complete consistent live capture instead of rejecting a single poor frame", () => {
    const window = samples([1, 0], 12, 0.8).map((sample, i) => ({ ...sample, capturedAt: i * 230 }));
    expect(evaluateCapture(window.slice(0, 8))).toBe("collecting");
    expect(evaluateCapture(window)).toBe("ready");
    expect(evaluateCapture(window, [0, 1])).toBe("identity");
    const weak = window.map(sample => ({ ...sample, real: 0.2 }));
    expect(evaluateCapture(weak)).toBe("liveness");
    expect(evaluateCapture(window.map(sample => ({ ...sample, real: undefined })))).toBe("liveness");
    const inconsistent = window.map((sample, i) => ({ ...sample, embedding: i % 2 ? [1, 0] : [0, 1] }));
    expect(evaluateCapture(inconsistent)).toBe("quality");
    expect(evaluateCapture([...weak.slice(0, 1), ...window.slice(1)])).toBe("liveness");
    expect(evaluateCapture(window.slice(1))).toBe("ready");
  });
  it("bounds weak verification by time and additional samples without accepting weak liveness", () => {
    expect(verificationBudgetExpired(null, 60_000, 100)).toBe(false);
    expect(verificationBudgetExpired(1_000, 1_000 + VERIFICATION_REFINEMENT_MS - 1, 0)).toBe(false);
    expect(verificationBudgetExpired(1_000, 1_000 + VERIFICATION_REFINEMENT_MS, 0)).toBe(true);
    expect(verificationBudgetExpired(1_000, 1_001, VERIFICATION_REFINEMENT_FRAMES)).toBe(true);
    const captured = samples([1, 0], 16, 0.52).map((sample, i) => ({ ...sample, capturedAt: i * 230 }));
    expect(captureProgress(captured.length, 3_450)).toBe(100);
    expect(evaluateCapture(captured, [1, 0])).toBe("liveness");
    expect(evaluateCapture(captured.map(sample => ({ ...sample, real: 0.92 })), [1, 0])).toBe("ready");
  });
  it("times out stalled scanner operations and passes through resolved results", async () => {
    expect(await withFaceTimeout(Promise.resolve("ready"), 100)).toBe("ready");
    await expect(withFaceTimeout(new Promise<never>(() => {}), 10)).rejects.toThrow("Face scanner timed out.");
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
