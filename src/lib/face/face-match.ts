/**
 * Face template matching rules.
 *
 * Templates are numeric embeddings only. They never leave the browser, and the
 * server never receives them.
 *
 * Threshold: cosine similarity of 0.70. The Human library ships face
 * recognition models tuned for its own matcher; its default similarity
 * threshold is 0.5, which accepts more look-alike pairs than we want for a
 * sign-in. 0.70 is the conservative end used for verification tasks, so a
 * different person is less likely to match, at the cost of asking for a retry
 * more often in bad light.
 */

export const FACE_MATCH_THRESHOLD = 0.7;

export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  if (!a.length || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i] as number;
    const y = b[i] as number;
    dot += x * y;
    normA += x * x;
    normB += y * y;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export function isFaceMatch(
  live: readonly number[],
  enrolled: readonly number[],
  threshold: number = FACE_MATCH_THRESHOLD,
): boolean {
  return cosineSimilarity(live, enrolled) >= threshold;
}

/** A blink counts when at least one frame reports a closed eye then one open. */
export function decideBlink(samples: readonly number[], closedAt = 0.5, openAt = 0.2): boolean {
  let sawClosed = false;
  for (const value of samples) {
    if (value >= closedAt) sawClosed = true;
    else if (sawClosed && value <= openAt) return true;
  }
  return false;
}
