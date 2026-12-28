/** MiniFASNetV2 2.7-scale ONNX conversion: 80x80 OpenCV BGR, float32 NCHW, 0..255.
 * The three output logits label index 1 as genuine. No score inversion or input retry.
 */
export const PAD_SIZE = 80;
export function padCrop(box: readonly number[] | undefined, width: number, height: number) {
  if (!box || box.length < 4 || !box.slice(0, 4).every(Number.isFinite) ||
    !Number.isInteger(width) || !Number.isInteger(height) || width < 2 || height < 2) return null;
  const [x, y, w, h] = box as [number, number, number, number];
  if (w <= 0 || h <= 0 || x >= width || y >= height || x + w <= 0 || y + h <= 0) return null;
  const scale = Math.min(2.7, (width - 1) / w, (height - 1) / h);
  const left = Math.max(0, Math.trunc(x + w / 2 - w * scale / 2));
  const right = Math.min(width - 1, Math.trunc(x + w / 2 + w * scale / 2));
  const top = Math.max(0, Math.trunc(y + h / 2 - h * scale / 2));
  const bottom = Math.min(height - 1, Math.trunc(y + h / 2 + h * scale / 2));
  if (right <= left || bottom <= top) return null;
  return { left, top, width: right - left + 1, height: bottom - top + 1 };
}
export function padInput(rgba: ArrayLike<number>): Float32Array | null {
  const count = PAD_SIZE * PAD_SIZE;
  if (rgba.length !== count * 4) return null;
  const data = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const r = rgba[i * 4]!, g = rgba[i * 4 + 1]!, b = rgba[i * 4 + 2]!;
    if (![r, g, b].every(v => Number.isFinite(v) && v >= 0 && v <= 255)) return null;
    data[i] = b;
    data[count + i] = g;
    data[count * 2 + i] = r;
  }
  return data;
}
export function padLiveProbability(logits: ArrayLike<number>): number | undefined {
  if (logits.length !== 3) return undefined;
  const values = Array.from(logits);
  if (!values.every(Number.isFinite)) return undefined;
  const max = Math.max(...values);
  const exp = values.map(value => Math.exp(value - max));
  return exp[1]! / exp.reduce((a, b) => a + b, 0);
}
