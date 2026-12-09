/**
 * Defensive guard that stops Eye mode from opening the camera while Hand mode
 * is already tracking.
 *
 * The app state already turns one off when the other is switched on. This is a
 * second, engine-level check so a camera can never be requested twice even if a
 * component sets the flag directly.
 */

/** Attribute Hand mode sets on <html> while it is tracking. */
export const HAND_MODE_ATTRIBUTE = "data-hand-mode";

type AttributeSource = {
  documentElement?: { getAttribute?: (name: string) => string | null };
};

/** True when Hand mode currently claims the camera. */
export function isHandModeActive(root?: AttributeSource): boolean {
  const source: AttributeSource | undefined =
    root ?? (typeof document !== "undefined" ? document : undefined);
  const attribute = source?.documentElement?.getAttribute?.(HAND_MODE_ATTRIBUTE);
  return attribute === "true";
}

/** The message shown when Eye mode is asked to start during Hand mode. */
export const HAND_MODE_CONFLICT_MESSAGE =
  "Hand mode is using the camera. Turn Hand mode off before starting Eye mode — they never run together.";
