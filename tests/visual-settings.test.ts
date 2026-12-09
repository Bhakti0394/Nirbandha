import vm from "node:vm";
import { describe, it, expect } from "vitest";
import {
  DEFAULT_VISUAL_SETTINGS,
  VISUAL_SETTINGS_STORAGE_KEY,
  buildPreHydrationVisualScript,
  resolveThemeChange,
  resolveToggleTheme,
  sanitizeVisualSettings,
} from "@/lib/visual-settings";
import { parseVoiceCommand } from "@/lib/voice/command-parser";

describe("Visual settings pre-paint initialization and theme switching", () => {
  it("sanitizes corrupted or out-of-range localStorage visual settings safely", () => {
    expect(sanitizeVisualSettings(null)).toEqual(DEFAULT_VISUAL_SETTINGS);
    expect(sanitizeVisualSettings(["invalid"])).toEqual(DEFAULT_VISUAL_SETTINGS);

    const sanitized = sanitizeVisualSettings({
      theme: "sepia",
      highContrast: "yes",
      fontSize: "giant",
      motion: 123,
      dyslexiaFont: true,
      lineSpacing: "ultra",
      reducedDistraction: "true",
      activePreset: "unknown",
    });

    expect(sanitized).toEqual({
      theme: "light",
      highContrast: false,
      fontSize: "medium",
      motion: "normal",
      dyslexiaFont: true,
      lineSpacing: "normal",
      reducedDistraction: false,
      activePreset: "custom",
    });
  });

  it("exits high-contrast (.hc) when selecting light mode without resetting unrelated accessibility prefs", () => {
    const exitedFromBlind = resolveThemeChange(
      { theme: "light", highContrast: true, activePreset: "blind" },
      "light",
    );
    expect(exitedFromBlind).toEqual({
      theme: "light",
      highContrast: false,
      activePreset: "custom",
    });

    const exitedFromCognitiveHc = resolveThemeChange(
      { theme: "dark", highContrast: true, activePreset: "cognitive" },
      "light",
    );
    expect(exitedFromCognitiveHc).toEqual({
      theme: "light",
      highContrast: false,
      activePreset: "cognitive",
    });
  });

  it("treats high-contrast black background as visually dark when toggling theme", () => {
    const fromHcLight = resolveToggleTheme({
      theme: "light",
      highContrast: true,
      activePreset: "blind",
    });
    expect(fromHcLight).toEqual({
      theme: "light",
      highContrast: false,
      activePreset: "custom",
    });

    const fromLightToDark = resolveToggleTheme({
      theme: "light",
      highContrast: false,
      activePreset: "cognitive",
    });
    expect(fromLightToDark).toEqual({
      theme: "dark",
      highContrast: false,
      activePreset: "cognitive",
    });
  });

  it("applies saved theme, high-contrast, font-size, and dyslexia settings synchronously before paint", () => {
    const classes = new Set<string>();
    const dataset: Record<string, string> = {};
    const storage = new Map<string, string>([
      [
        VISUAL_SETTINGS_STORAGE_KEY,
        JSON.stringify({
          theme: "dark",
          highContrast: true,
          fontSize: "x-large",
          motion: "reduced",
          dyslexiaFont: true,
          lineSpacing: "loose",
          reducedDistraction: true,
        }),
      ],
    ]);

    const sandbox = {
      window: {
        localStorage: {
          getItem: (k: string) => storage.get(k) ?? null,
        },
      },
      document: {
        documentElement: {
          dataset,
          classList: {
            toggle: (cls: string, force: boolean) => {
              if (force) classes.add(cls);
              else classes.delete(cls);
            },
          },
        },
      },
    };

    vm.runInNewContext(buildPreHydrationVisualScript(), sandbox);

    expect(classes.has("dark")).toBe(true);
    expect(classes.has("hc")).toBe(true);
    expect(dataset["fontSize"]).toBe("x-large");
    expect(dataset["motion"]).toBe("reduced");
    expect(dataset["dyslexia"]).toBe("true");
    expect(dataset["lineSpacing"]).toBe("loose");
    expect(dataset["reducedDistraction"]).toBe("true");
  });

  it("ignores malformed JSON in pre-paint script without throwing", () => {
    const classes = new Set<string>();
    const dataset: Record<string, string> = {};
    const sandbox = {
      window: {
        localStorage: {
          getItem: () => "{not-valid-json",
        },
      },
      document: {
        documentElement: {
          dataset,
          classList: {
            toggle: (cls: string, force: boolean) => {
              if (force) classes.add(cls);
              else classes.delete(cls);
            },
          },
        },
      },
    };

    expect(() => vm.runInNewContext(buildPreHydrationVisualScript(), sandbox)).not.toThrow();
    expect(classes.size).toBe(0);
  });

  it("parses explicit light mode and dark mode voice commands cleanly", () => {
    const light = parseVoiceCommand("Hey Janvi, light mode");
    expect(light?.type).toBe("toggle_theme");
    expect(light?.payload).toBe("light");

    const dark = parseVoiceCommand("Hey Janvi, dark mode");
    expect(dark?.type).toBe("toggle_theme");
    expect(dark?.payload).toBe("dark");
  });
});
