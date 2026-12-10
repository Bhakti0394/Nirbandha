export const VISUAL_SETTINGS_STORAGE_KEY = "accesspath:state:v5";

export type ThemeMode = "light" | "dark";
export type ValidFontSize = "small" | "medium" | "large" | "x-large";
export type ValidMotionPref = "normal" | "reduced";
export type ValidLineSpacing = "normal" | "relaxed" | "loose";
export type ValidAccessibilityPreset = "custom" | "blind" | "motor" | "deaf" | "cognitive";

export type VisualSettings = {
  theme: ThemeMode;
  highContrast: boolean;
  fontSize: ValidFontSize;
  motion: ValidMotionPref;
  dyslexiaFont: boolean;
  lineSpacing: ValidLineSpacing;
  reducedDistraction: boolean;
  activePreset: ValidAccessibilityPreset;
};

export const DEFAULT_VISUAL_SETTINGS: VisualSettings = {
  theme: "light",
  highContrast: false,
  fontSize: "medium",
  motion: "normal",
  dyslexiaFont: false,
  lineSpacing: "normal",
  reducedDistraction: false,
  activePreset: "custom",
};

export const VALID_THEMES: readonly ThemeMode[] = ["light", "dark"];
export const VALID_FONT_SIZES: readonly ValidFontSize[] = ["small", "medium", "large", "x-large"];
export const VALID_MOTIONS: readonly ValidMotionPref[] = ["normal", "reduced"];
export const VALID_LINE_SPACINGS: readonly ValidLineSpacing[] = ["normal", "relaxed", "loose"];
export const VALID_PRESETS: readonly ValidAccessibilityPreset[] = [
  "custom",
  "blind",
  "motor",
  "deaf",
  "cognitive",
];

function isOneOf<T extends string>(value: unknown, allowed: readonly T[]): value is T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value);
}

/**
 * Validate untrusted persisted visual preferences from localStorage before they touch state or DOM.
 */
export function sanitizeVisualSettings(raw: unknown): VisualSettings {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ...DEFAULT_VISUAL_SETTINGS };
  }
  const obj = raw as Record<string, unknown>;
  return {
    theme: isOneOf(obj["theme"], VALID_THEMES) ? obj["theme"] : DEFAULT_VISUAL_SETTINGS.theme,
    highContrast: obj["highContrast"] === true,
    fontSize: isOneOf(obj["fontSize"], VALID_FONT_SIZES)
      ? obj["fontSize"]
      : DEFAULT_VISUAL_SETTINGS.fontSize,
    motion: isOneOf(obj["motion"], VALID_MOTIONS) ? obj["motion"] : DEFAULT_VISUAL_SETTINGS.motion,
    dyslexiaFont: obj["dyslexiaFont"] === true,
    lineSpacing: isOneOf(obj["lineSpacing"], VALID_LINE_SPACINGS)
      ? obj["lineSpacing"]
      : DEFAULT_VISUAL_SETTINGS.lineSpacing,
    reducedDistraction: obj["reducedDistraction"] === true,
    activePreset: isOneOf(obj["activePreset"], VALID_PRESETS)
      ? obj["activePreset"]
      : DEFAULT_VISUAL_SETTINGS.activePreset,
  };
}

/**
 * Apply visual settings onto a root HTML element without altering unrelated DOM state.
 */
export function applyVisualSettingsToDocument(root: HTMLElement, settings: VisualSettings): void {
  // High contrast is always a dark palette, so the dark theme tokens must apply too.
  root.classList.toggle("dark", settings.theme === "dark" || settings.highContrast);
  root.classList.toggle("hc", settings.highContrast);
  root.dataset["fontSize"] = settings.fontSize;
  root.dataset["motion"] = settings.motion;
  root.dataset["dyslexia"] = settings.dyslexiaFont ? "true" : "false";
  root.dataset["lineSpacing"] = settings.lineSpacing;
  root.dataset["reducedDistraction"] = settings.reducedDistraction ? "true" : "false";
}

type ThemeTransitionInput = Pick<VisualSettings, "theme" | "highContrast" | "activePreset">;

/**
 * Selecting light mode must exit visual high-contrast (.hc) so the black background turns light,
 * without resetting unrelated accessibility settings (text size, dyslexia spacing, captions, etc.).
 */
export function resolveThemeChange(
  current: ThemeTransitionInput,
  nextTheme: ThemeMode,
): ThemeTransitionInput {
  if (nextTheme === "light") {
    return {
      theme: "light",
      highContrast: false,
      activePreset: current.activePreset === "blind" ? "custom" : current.activePreset,
    };
  }
  return {
    theme: "dark",
    highContrast: current.highContrast,
    activePreset: current.activePreset,
  };
}

/**
 * Toggling theme treats both dark mode and high-contrast (.hc) as visually dark states,
 * so clicking the theme switch when black/dark reliably returns to light mode.
 */
export function resolveToggleTheme(current: ThemeTransitionInput): ThemeTransitionInput {
  if (current.theme === "dark" || current.highContrast) {
    return resolveThemeChange(current, "light");
  }
  return resolveThemeChange(current, "dark");
}

/**
 * Synchronous pre-paint script injected in Document <head> to prevent light-to-dark/hc flash.
 */
export function buildPreHydrationVisualScript(): string {
  return `(function(){try{var k=${JSON.stringify(VISUAL_SETTINGS_STORAGE_KEY)};var raw=window.localStorage.getItem(k);if(!raw)return;var s=JSON.parse(raw);if(!s||typeof s!=="object"||Array.isArray(s))return;var d=document.documentElement;var dark=s.theme==="dark";var hc=s.highContrast===true;var dark=s.theme==="dark"||hc;d.classList.toggle("dark",dark);d.classList.toggle("hc",hc);var fs=s.fontSize;d.dataset.fontSize=(fs==="small"||fs==="medium"||fs==="large"||fs==="x-large")?fs:"medium";var mo=s.motion;d.dataset.motion=(mo==="normal"||mo==="reduced")?mo:"normal";d.dataset.dyslexia=s.dyslexiaFont===true?"true":"false";var ls=s.lineSpacing;d.dataset.lineSpacing=(ls==="normal"||ls==="relaxed"||ls==="loose")?ls:"normal";d.dataset.reducedDistraction=s.reducedDistraction===true?"true":"false";}catch(e){}})();`;
}
