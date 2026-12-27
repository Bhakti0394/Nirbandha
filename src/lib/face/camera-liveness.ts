/** Input/output contract of the bundled LivenessNet two-class CNN.
 * Original OpenCV training data uses BGR channels divided by 255; the saved
 * LabelEncoder orders classes ["fake", "real"]. Human's generic wrapper instead
 * reads output zero from an RGB image, which is not the real-class probability.
 */
export const LIVENESS_INPUT_SIZE = 32;
export function cameraLivenessInput(rgba: ArrayLike<number>): Float32Array | null {
  const count = LIVENESS_INPUT_SIZE * LIVENESS_INPUT_SIZE;
  if (rgba.length !== count * 4) return null;
  const bgr = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const r = rgba[i * 4]!, g = rgba[i * 4 + 1]!, b = rgba[i * 4 + 2]!;
    if (![r, g, b].every(v => Number.isFinite(v) && v >= 0 && v <= 255)) return null;
    bgr[i * 3] = b / 255;
    bgr[i * 3 + 1] = g / 255;
    bgr[i * 3 + 2] = r / 255;
  }
  return bgr;
}

export function realLivenessProbability(output: ArrayLike<number>): number | undefined {
  if (output.length !== 2) return undefined;
  const fake = output[0]!, real = output[1]!;
  if (![fake, real].every(v => Number.isFinite(v) && v >= 0 && v <= 1) ||
      Math.abs(fake + real - 1) > 0.01) return undefined;
  return real;
}
