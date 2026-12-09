/**
 * Hand mode and eye gaze must never track at the same time: two cursors driven
 * by two models fight over the same page. Turning either one on turns the other
 * off, including its camera stream, because the engines are driven by these
 * `enabled` flags.
 */

export type HandsFreeInputFlags = {
  eye: boolean;
  gesture: boolean;
  voice: boolean;
};

export type ExclusiveResult<T extends HandsFreeInputFlags> = {
  inputs: T;
  /** Which input the change forced off, if any. */
  disabled: "eye" | "gesture" | null;
};

/**
 * Applies one input toggle and enforces gaze/hand exclusivity.
 * Voice is untouched: it uses the microphone, not the camera.
 */
export function applyInputExclusivity<T extends HandsFreeInputFlags>(
  inputs: T,
  input: keyof HandsFreeInputFlags,
  enabled: boolean,
): ExclusiveResult<T> {
  const next: T = { ...inputs, [input]: enabled };

  let disabled: "eye" | "gesture" | null = null;
  if (enabled && input === "gesture" && next.eye) {
    next.eye = false;
    disabled = "eye";
  } else if (enabled && input === "eye" && next.gesture) {
    next.gesture = false;
    disabled = "gesture";
  }

  return { inputs: next, disabled };
}
