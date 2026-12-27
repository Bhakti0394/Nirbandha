import { cosineSimilarity, FACE_MATCH_THRESHOLD } from "./face-match";

export const CAPTURE_FRAMES = 8;
export const CAPTURE_MS = 2_000;
export const CAPTURE_INTERVAL_MS = 220;
export const CAPTURE_WINDOW_LIMIT = 16;
/** Human\'s example uses 0.60 for real-face confidence; provisional, not a validated PAD operating point. */
export const MIN_REAL_CONFIDENCE = 0.60;
export const STEP_TIMEOUT_MS = 60_000;
export const LOCKOUT_MS = 10 * 60_000;

export type CaptureSample = {
  embedding: number[];
  real?: number | undefined;
  blinking: boolean;
  center?: { x: number; y: number } | undefined;
  capturedAt?: number | undefined;
};

export function averageEmbedding(samples: readonly CaptureSample[]): number[] | null {
  const size = samples[0]?.embedding.length ?? 0;
  if (!size || samples.length < CAPTURE_FRAMES || samples.some((sample) =>
    sample.embedding.length !== size || sample.embedding.some((value) => !Number.isFinite(value)) ||
    !sample.embedding.some((value) => value !== 0))) return null;
  const mean = Array.from({ length: size }, (_, i) =>
    samples.reduce((sum, sample) => sum + sample.embedding[i]!, 0) / samples.length);
  const magnitude = Math.hypot(...mean);
  return magnitude > 0 && Number.isFinite(magnitude) ? mean.map((v) => v / magnitude) : null;
}

export function captureComplete(samples: readonly CaptureSample[], elapsed: number) {
  return samples.length >= CAPTURE_FRAMES && elapsed >= CAPTURE_MS;
}

/** Passive signals only. No specific movement or blink is requested. A clearly
 * negative anti-spoof result is not overridden by similarity alone. */
export function passiveEvidence(samples: readonly CaptureSample[]) {
  const scores = samples.map((sample) => sample.real).filter((v): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1);
  const avg = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null;
  // Missing scores fail closed; movement or blinking is never a substitute for the ML model.
  const adequate = scores.length >= CAPTURE_FRAMES && scores.length >= Math.ceil(samples.length * 0.8);
  const positive = adequate && avg !== null && avg >= MIN_REAL_CONFIDENCE &&
    scores.filter((v) => v >= MIN_REAL_CONFIDENCE).length >= Math.ceil(scores.length * 0.75) &&
    scores.every((v) => v >= 0.35);
  return { positive, suspicious: scores.some((v) => v < 0.35) || (avg !== null && avg < 0.5), antispoof: avg, scoreCount: scores.length, min: scores.length ? Math.min(...scores) : null, max: scores.length ? Math.max(...scores) : null };
}

export function matchesCapture(samples: readonly CaptureSample[], template: readonly number[], threshold = FACE_MATCH_THRESHOLD) {
  const mean = averageEmbedding(samples);
  if (!mean || cosineSimilarity(mean, template) < threshold) return false;
  // Require three consecutive frames, not a single favorable frame.
  let consecutive = 0;
  for (const sample of samples) {
    consecutive = cosineSimilarity(sample.embedding, template) >= threshold ? consecutive + 1 : 0;
    if (consecutive >= 3) return true;
  }
  return false;
}

/** A rolling window must be long enough, live, and internally consistent.
 * A temporary poor frame can be replaced rather than failing enrollment immediately. */
export function evaluateCapture(samples: readonly CaptureSample[], expected?: readonly number[]) {
  const elapsed = (samples.at(-1)?.capturedAt ?? 0) - (samples[0]?.capturedAt ?? 0);
  if (!captureComplete(samples, elapsed)) return "collecting" as const;
  const evidence = passiveEvidence(samples);
  if (!evidence.positive) return "liveness" as const;
  const mean = averageEmbedding(samples);
  if (!mean) return "quality" as const;
  // Anchor to an actual frame rather than only an average of potentially different faces.
  const consistent = samples.some(anchor => samples.filter(sample =>
    cosineSimilarity(sample.embedding, anchor.embedding) >= FACE_MATCH_THRESHOLD).length >= Math.ceil(samples.length * 0.8));
  if (!consistent || !matchesCapture(samples, mean)) return "quality" as const;
  if (expected && !matchesCapture(samples, expected)) return "identity" as const;
  return "ready" as const;
}

export type AttemptState = { failures: number; until: number };
export function recordFailure(state: AttemptState, now: number): AttemptState {
  if (state.until > now) return state;
  const failures = (state.until ? 0 : state.failures) + 1;
  return failures >= 3 ? { failures: 3, until: now + LOCKOUT_MS } : { failures, until: 0 };
}

export function readAttempts(raw: string | null, now: number): AttemptState {
  try {
    const value = JSON.parse(raw ?? "null") as Partial<AttemptState> | null;
    if (!value || !Number.isInteger(value.failures) || typeof value.until !== "number" ||
      !Number.isFinite(value.until) || value.until < 0 || (value.failures ?? -1) < 0 || (value.failures ?? 4) > 3) return { failures: 0, until: 0 };
    if (value.until && value.until <= now) return { failures: 0, until: 0 };
    return { failures: value.failures!, until: value.until };
  } catch { return { failures: 0, until: 0 }; }
}
