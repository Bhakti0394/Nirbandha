import { describe, expect, it } from "vitest";
import { parseVoiceCommand } from "@/lib/voice/command-parser";
import { matchBestAlternative, matchFuzzyCommand } from "@/lib/voice/fuzzy-commands";

/** Speech recognition often returns a near-miss. Each row must still work. */
const MISHEARD: Array<[heard: string, expectedType: string, expectedPayload?: string | number]> = [
  ["open joe", "open_job"],
  ["open zune", "open_job"],
  ["open jub", "open_job"],
  ["open zob", "open_job"],
  ["open job", "open_job"],
  ["open jab", "open_job"],
  ["open jop", "open_job"],
  ["save job", "click_text", "save job"],
  ["save jub", "click_text", "save job"],
  ["go back", "nav_back"],
  ["go bak", "nav_back"],
  ["come back", "nav_back"],
  ["show numbers", "show_numbers"],
  ["show numbrs", "show_numbers"],
  ["scroll down", "scroll_down"],
  ["help", "help"],
];

describe("Janvi near-miss speech", () => {
  it.each(MISHEARD)("understands %s", (heard, expectedType, expectedPayload) => {
    const command = parseVoiceCommand(`Hey Janvi, ${heard}`, { wakeWordRequired: true });
    expect(command?.type).toBe(expectedType);
    if (expectedPayload !== undefined) {
      expect(command?.payload).toBe(expectedPayload);
    }
  });

  it("uses page context for a job by number", () => {
    expect(parseVoiceCommand("Hey Janvi, open first job")?.type).toBe("select_job");
    expect(parseVoiceCommand("Hey Janvi, open first job")?.payload).toBe(1);

    const second = parseVoiceCommand("Hey Janvi, open job 2");
    expect(second?.type).toBe("select_job");
    expect(second?.payload).toBe(2);

    expect(parseVoiceCommand("Hey Janvi, open job two")?.payload).toBe(2);

    // A bare job search stays navigation, not job number one.
    expect(parseVoiceCommand("Hey Janvi, open job search")?.type).toBe("nav_jobs");
  });

  it("keeps exact commands ahead of near-miss matching", () => {
    // "open jobs" is navigation and must not become "open job".
    expect(parseVoiceCommand("Hey Janvi, open jobs")?.type).toBe("nav_jobs");
    expect(parseVoiceCommand("Hey Janvi, open jobs")?.corrected).toBeUndefined();
  });

  it("marks a corrected phrase with what it heard as the real command", () => {
    const command = parseVoiceCommand("Hey Janvi, open joe");
    expect(command?.corrected).toBe("open job");
  });

  it("does not guess when the words fit no command", () => {
    expect(matchFuzzyCommand("open the weather")).toBeNull();
    expect(matchFuzzyCommand("purple bicycle")).toBeNull();
  });

  it("does not turn a long sentence into a command", () => {
    expect(matchFuzzyCommand("what jobs are open near me today")).toBeNull();
  });

  it("picks the closest of the recognition alternatives", () => {
    const match = matchBestAlternative(["open jo", "open joe", "open jab"]);
    expect(match?.command.type).toBe("open_job");
    expect(match?.confidence).toBeGreaterThan(0.7);
  });
});
