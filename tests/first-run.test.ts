import { describe, it, expect, vi } from "vitest";
import {
  FIRST_RUN_KEYS,
  HOW_IT_WORKS_STEPS,
  THREE_STEPS,
  markProgress,
  nextStartHereStep,
  readFlag,
  readProgress,
  startHereSteps,
  storeWelcomeNeeds,
  writeFlag,
} from "../src/lib/first-run";

class MemoryStorage {
  private map = new Map<string, string>();
  getItem(key: string) {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  setItem(key: string, value: string) {
    this.map.set(key, String(value));
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
}

function store() {
  return new MemoryStorage() as unknown as Storage;
}

describe("Coach marks show once and remember dismissal", () => {
  it("starts unseen and stays dismissed after the flag is written", () => {
    const s = store();
    expect(readFlag(FIRST_RUN_KEYS.coachStrip, s)).toBe(false);
    expect(readFlag(FIRST_RUN_KEYS.coachAsk, s)).toBe(false);
    writeFlag(FIRST_RUN_KEYS.coachStrip, true, s);
    // A fresh read, as on the next page load, is still dismissed.
    expect(readFlag(FIRST_RUN_KEYS.coachStrip, s)).toBe(true);
    // The second mark is independent.
    expect(readFlag(FIRST_RUN_KEYS.coachAsk, s)).toBe(false);
    writeFlag(FIRST_RUN_KEYS.coachAsk, true, s);
    expect(readFlag(FIRST_RUN_KEYS.coachAsk, s)).toBe(true);
  });

  it("does not throw when storage is blocked", () => {
    const blocked = {
      getItem() {
        throw new Error("blocked");
      },
      setItem() {
        throw new Error("blocked");
      },
      removeItem() {
        throw new Error("blocked");
      },
    } as unknown as Storage;
    expect(readFlag(FIRST_RUN_KEYS.coachStrip, blocked)).toBe(false);
    expect(() => writeFlag(FIRST_RUN_KEYS.coachStrip, true, blocked)).not.toThrow();
  });
});

describe("Start here card follows real progress", () => {
  it("starts at step one, then moves forward only when a step is done", () => {
    let steps = startHereSteps({
      hasNeeds: false,
      sawJobs: false,
      askedEmployer: false,
      applied: false,
    });
    expect(steps.map((s) => s.done)).toEqual([false, false, false, false]);
    expect(nextStartHereStep(steps)?.id).toBe("needs");

    steps = startHereSteps({
      hasNeeds: true,
      sawJobs: false,
      askedEmployer: false,
      applied: false,
    });
    expect(steps.map((s) => s.done)).toEqual([true, false, false, false]);
    expect(nextStartHereStep(steps)?.id).toBe("jobs");

    // Asking an employer does not tick the jobs step on its own.
    steps = startHereSteps({ hasNeeds: true, sawJobs: true, askedEmployer: true, applied: false });
    expect(steps.map((s) => s.done)).toEqual([true, true, true, false]);
    expect(nextStartHereStep(steps)?.id).toBe("apply");

    steps = startHereSteps({ hasNeeds: true, sawJobs: true, askedEmployer: true, applied: true });
    expect(steps.every((s) => s.done)).toBe(true);
    expect(nextStartHereStep(steps)).toBeNull();
  });

  it("records progress on the device and reads it back", () => {
    const s = store();
    expect(readProgress(s)).toEqual({ sawJobs: false, askedEmployer: false });
    markProgress({ sawJobs: true }, s);
    markProgress({ askedEmployer: true }, s);
    expect(readProgress(s)).toEqual({ sawJobs: true, askedEmployer: true });
  });
});

describe("Welcome flow stores needs on the device or in the profile", () => {
  it("stores on the device when signed out", () => {
    const s = store();
    const saveProfile = vi.fn();
    const where = storeWelcomeNeeds({
      signedIn: false,
      selected: ["captions_first", "screen_reader", "screen_reader"],
      saveProfile,
      store: s,
    });
    expect(where).toBe("device");
    expect(s.getItem(FIRST_RUN_KEYS.guestNeeds)).toBe('["captioned_meetings","screen_reader"]');
    expect(saveProfile).toHaveBeenCalledWith(["captioned_meetings", "screen_reader"]);
  });

  it("stores in the profile when signed in and does not write the guest copy", () => {
    const s = store();
    const saveProfile = vi.fn();
    const where = storeWelcomeNeeds({
      signedIn: true,
      selected: ["remote_days", "quiet_workspace"],
      saveProfile,
      store: s,
    });
    expect(where).toBe("profile");
    expect(s.getItem(FIRST_RUN_KEYS.guestNeeds)).toBeNull();
    expect(saveProfile).toHaveBeenCalledWith(["remote_work", "quiet_workspace"]);
  });
});

describe("First-run copy teaches the four-step story", () => {
  it("has a 3-step strip and a 4-step How it works panel", () => {
    expect(THREE_STEPS).toHaveLength(3);
    expect(HOW_IT_WORKS_STEPS).toHaveLength(4);
    expect(HOW_IT_WORKS_STEPS.map((s) => s.title)).toEqual([
      "Say what helps you work",
      "See jobs rated for your needs",
      "Ask the employer about unknowns",
      "Apply with an accommodation request",
    ]);
  });
});
