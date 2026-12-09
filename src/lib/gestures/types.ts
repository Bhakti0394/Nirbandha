/**
 * Types and configuration for Ableo's Hand mode: a touchscreen-style pointer
 * driven by the index fingertip.
 *
 * MediaPipe gives 21 normalized landmarks per hand. Hand mode uses only four
 * poses: pointing (cursor), pinch (optional click), two fingers (scroll) and a
 * closed fist (clutch / pause). No other gesture is recognised.
 */

export type Landmark = {
  x: number;
  y: number;
  z: number;
};

/** What the hand is doing in one frame. */
export type HandPose = "point" | "pinch" | "two_finger" | "fist" | "none";

/** How a click is confirmed. Depth-based clicks are intentionally absent. */
export type HandClickMethod = "dwell" | "pinch";

/** Which physical hand the camera should follow. */
export type PreferredHand = "left" | "right";

/** How strongly the cursor is smoothed. */
export type HandSmoothing = "light" | "medium" | "strong";

export type HandStatus =
  | "idle"
  | "requesting_permission"
  | "permission_denied"
  | "unavailable"
  | "loading_model"
  | "tracking"
  | "paused"
  | "low_performance";

/** Live control state shown in the status label. */
export type HandControlStatus = "tracking" | "paused" | "dwelling" | "scrolling";

export type HandModeConfig = {
  enabled: boolean;
  /** Smoothing strength of the cursor filter. */
  smoothing: HandSmoothing;
  /** Fraction of the camera frame that maps to the whole screen (0.4–1). */
  activeBoxRatio: number;
  /** Hold time for the dwell click, in milliseconds. */
  dwellTimeMs: number;
  clickMethod: HandClickMethod;
  preferredHand: PreferredHand;
  /** Ask the user to rest after this many minutes of tracking; 0 = off. */
  restReminderMinutes: number;
  showPreview: boolean;
  /** Debug overlay with raw/mapped/smoothed position, pose and pinch state. */
  showDebugOverlay: boolean;
  /** How far from the cursor an interactive control may be and still snap. */
  snapRadiusPx: number;
};

/** Kept as an alias so saved state and older imports still type-check. */
export type GestureConfig = HandModeConfig;

export const SMOOTHING_PROFILES: Record<
  HandSmoothing,
  { minCutoff: number; beta: number; deadzonePx: number }
> = {
  // Light smoothing follows the finger almost exactly; use it on a steady hand.
  light: { minCutoff: 2.4, beta: 0.04, deadzonePx: 4 },
  medium: { minCutoff: 1.3, beta: 0.05, deadzonePx: 6 },
  // Strong smoothing is steadier but lags a deliberate fast move slightly.
  strong: { minCutoff: 0.7, beta: 0.02, deadzonePx: 9 },
};

export const DEFAULT_HAND_CONFIG: HandModeConfig = {
  enabled: false,
  smoothing: "medium",
  activeBoxRatio: 0.6,
  dwellTimeMs: 800,
  clickMethod: "dwell",
  preferredHand: "right",
  restReminderMinutes: 10,
  showPreview: true,
  showDebugOverlay: false,
  snapRadiusPx: 70,
};

export const DEFAULT_GESTURE_CONFIG: HandModeConfig = DEFAULT_HAND_CONFIG;

/** Dwell options offered in settings. */
export const DWELL_TIME_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 600, label: "600 ms (fast)" },
  { value: 800, label: "800 ms (standard)" },
  { value: 1100, label: "1,100 ms (relaxed)" },
  { value: 1600, label: "1,600 ms (very forgiving)" },
];

export const REST_REMINDER_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 5, label: "After 5 minutes" },
  { value: 10, label: "After 10 minutes" },
  { value: 15, label: "After 15 minutes" },
  { value: 0, label: "Off" },
];

export const HAND_POSE_LABELS: Record<HandPose, string> = {
  point: "Pointing",
  pinch: "Pinch",
  two_finger: "Two fingers (scroll)",
  fist: "Fist (paused)",
  none: "No pose",
};

export const HAND_ACTION_LABELS = {
  click: "Click",
  scroll: "Scroll",
  pause: "Pause",
  resume: "Resume",
} as const;
