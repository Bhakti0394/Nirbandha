import { describe, expect, it } from "vitest";
import { parseResumeVoiceCommand } from "@/lib/resume-voice";

describe("Resume Builder voice parser", () => {
  it("accepts the read-back commands with normal phrasing", () => {
    expect(parseResumeVoiceCommand("yes")).toBe("yes");
    expect(parseResumeVoiceCommand("Yes, keep it.")).toBe("yes");
    expect(parseResumeVoiceCommand("keep it")).toBe("yes");
    expect(parseResumeVoiceCommand("yes to keep")).toBe("yes");
    expect(parseResumeVoiceCommand("again")).toBe("again");
    expect(parseResumeVoiceCommand("redo")).toBe("again");
    expect(parseResumeVoiceCommand("skip")).toBe("skip");
    expect(parseResumeVoiceCommand("skip it")).toBe("skip");
    expect(parseResumeVoiceCommand("back")).toBe("back");
    expect(parseResumeVoiceCommand("repeat")).toBe("repeat");
    expect(parseResumeVoiceCommand("say that again")).toBe("repeat");
    expect(parseResumeVoiceCommand("stop listening")).toBe("stop");
    expect(parseResumeVoiceCommand("Stop listening.")).toBe("stop");
  });

  it("handles near-miss phrases and polite lead-ins", () => {
    expect(parseResumeVoiceCommand("to skip")).toBe("skip");
    expect(parseResumeVoiceCommand("please skip")).toBe("skip");
    expect(parseResumeVoiceCommand("go back")).toBe("back");
    expect(parseResumeVoiceCommand("go back one")).toBe("back");
    expect(parseResumeVoiceCommand("previous question")).toBe("back");
    expect(parseResumeVoiceCommand("I want to skip")).toBe("skip");
    expect(parseResumeVoiceCommand("hey Janvi, repeat")).toBe("repeat");
    expect(parseResumeVoiceCommand("to go back")).toBe("back");
    expect(parseResumeVoiceCommand("ok, stop the mic")).toBe("stop");
  });

  it("does not treat a normal answer as a command", () => {
    expect(parseResumeVoiceCommand("I am a frontend developer")).toBeNull();
    expect(parseResumeVoiceCommand("React and TypeScript")).toBeNull();
    expect(parseResumeVoiceCommand("I worked again on the login page")).toBeNull();
    expect(parseResumeVoiceCommand("no")).toBeNull();
    expect(parseResumeVoiceCommand("")).toBeNull();
    expect(parseResumeVoiceCommand("   ")).toBeNull();
  });
});
