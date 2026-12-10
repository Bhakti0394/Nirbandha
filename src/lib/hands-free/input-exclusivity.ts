/**
 * Only one hands-free input can be selected at a time.
 *
 * Eye gaze and Hand mode would fight over the camera and the pointer, and a
 * microphone that listens while a camera tracks gives two competing cursors.
 * So selecting one input turns the other two off, including their camera or
 * microphone stream, because the engines are driven by these `enabled` flags.
 */

export type HandsFreeInputFlags = {
  eye: boolean;
  gesture: boolean;
  voice: boolean;
};

export type HandsFreeInputKey = keyof HandsFreeInputFlags;

export type ExclusiveResult<T extends HandsFreeInputFlags> = {
  inputs: T;
  /** Which inputs the change forced off. */
  disabled: HandsFreeInputKey[];
};

/** Applies one input toggle and keeps exactly one input selected. */
export function applyInputExclusivity<T extends HandsFreeInputFlags>(
  inputs: T,
  input: HandsFreeInputKey,
  enabled: boolean,
): ExclusiveResult<T> {
  const keys: HandsFreeInputKey[] = ["eye", "gesture", "voice"];
  const next = { ...inputs } as T;
  const nextFlags = next as HandsFreeInputFlags;

  if (!enabled) {
    nextFlags[input] = false;
    return { inputs: next, disabled: [] };
  }

  const disabled = keys.filter((key) => key !== input && nextFlags[key]);
  for (const key of keys) nextFlags[key] = key === input;

  return { inputs: next, disabled };
}
