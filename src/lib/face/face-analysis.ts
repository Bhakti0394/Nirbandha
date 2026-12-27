/** Pair presentation-attack evidence with the same face in the original frame. */
type PresentationFace = { box?: readonly number[]; real?: number | undefined; live?: number | undefined };

function overlap(a: readonly number[] | undefined, b: readonly number[] | undefined): number {
  if (!a || !b || a.length < 4 || b.length < 4 ||
      !a.slice(0, 4).every(Number.isFinite) || !b.slice(0, 4).every(Number.isFinite) ||
      a[2]! <= 0 || a[3]! <= 0 || b[2]! <= 0 || b[3]! <= 0) return 0;
  const w = Math.max(0, Math.min(a[0]! + a[2]!, b[0]! + b[2]!) - Math.max(a[0]!, b[0]!));
  const h = Math.max(0, Math.min(a[1]! + a[3]!, b[1]! + b[3]!) - Math.max(a[1]!, b[1]!));
  const intersection = w * h;
  return intersection / (a[2]! * a[3]! + b[2]! * b[3]! - intersection);
}

export function presentationForFace(rawBox: readonly number[] | undefined, faces: readonly PresentationFace[]): { real?: number | undefined; live?: number | undefined } {
  const face = faces[0];
  if (faces.length !== 1 || !face || overlap(rawBox, face.box) < 0.5) return {};
  const score = (value: number | undefined) =>
    typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1 ? value : undefined;
  return { real: score(face.real), live: score(face.live) };
}
