import { describe, expect, it } from "vitest";
import {
  buildFallbackMatchExplanation,
  callAI,
  DEFAULT_GEMINI_MODEL,
  getGeminiModel,
} from "@/lib/ai.functions";

describe("AI configuration (F16)", () => {
  it("uses current default Gemini model when GEMINI_MODEL is unset", () => {
    const prev = process.env["GEMINI_MODEL"];
    delete process.env["GEMINI_MODEL"];
    try {
      expect(getGeminiModel()).toBe(DEFAULT_GEMINI_MODEL);
      expect(getGeminiModel()).not.toBe("gemini-2.5-flash");
    } finally {
      if (prev !== undefined) process.env["GEMINI_MODEL"] = prev;
    }
  });

  it("uses GEMINI_MODEL env var when configured", () => {
    const prev = process.env["GEMINI_MODEL"];
    process.env["GEMINI_MODEL"] = "gemini-3.5-flash-lite";
    try {
      expect(getGeminiModel()).toBe("gemini-3.5-flash-lite");
    } finally {
      if (prev === undefined) delete process.env["GEMINI_MODEL"];
      else process.env["GEMINI_MODEL"] = prev;
    }
  });

  it("returns clean configuration error without GEMINI_API_KEY", async () => {
    const prev = process.env["GEMINI_API_KEY"];
    delete process.env["GEMINI_API_KEY"];
    try {
      const res = await callAI("sys", "user");
      expect(res.ok).toBe(false);
    } finally {
      if (prev !== undefined) process.env["GEMINI_API_KEY"] = prev;
    }
  });
});

describe("Match explanation fallback (F12)", () => {
  it("reports only input facts and does not claim unchecked work-mode or employer accommodations", () => {
    const out = buildFallbackMatchExplanation({
      jobTitle: "Backend Engineer",
      company: "Acme Corp",
      matchScore: 42,
      matchedSkills: ["Node.js"],
      missingSkills: ["PostgreSQL"],
      workPreference: "Remote",
      jobWorkMode: "On-site",
      accessibilityFitScore: 25,
    });
    expect(out.answer).toContain("42%");
    expect(out.answer).toContain("On-site");
    expect(out.answer).toContain("Remote");
    expect(out.answer).not.toMatch(/match expectations/i);
    expect(out.accommodationAdvice).not.toMatch(/inclusive employers like Acme Corp provide/i);
  });
});
