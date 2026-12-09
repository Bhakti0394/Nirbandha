// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import {
  HANDS_FREE_ACTION_META,
  HANDS_FREE_ACTION_ORDER,
  confirmHandsFreeSelection,
  cycleHandsFreeFocus,
  getScrollContainer,
  moveHandsFreeHighlight,
  scrollHandsFreeBy,
  passportSpeechText,
  runHandsFreeAction,
  shouldIgnoreShortcut,
} from "@/lib/hands-free/actions";
import { parseVoiceCommand } from "@/lib/voice/command-parser";

const SPEAK = vi.fn();

class FakeUtterance {
  text: string;
  lang = "";
  rate = 1;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(text: string) {
    this.text = text;
  }
}

beforeEach(() => {
  SPEAK.mockReset();
  Object.defineProperty(window, "speechSynthesis", {
    configurable: true,
    value: {
      cancel: vi.fn(),
      speak: vi.fn((utterance: FakeUtterance) => {
        SPEAK(utterance.text);
        utterance.onend?.();
      }),
    },
  });
  Object.defineProperty(window, "SpeechSynthesisUtterance", {
    configurable: true,
    value: FakeUtterance,
  });
  vi.spyOn(window.history, "back").mockImplementation(() => {});
  document.body.innerHTML = `
    <article data-job-card="true">
      <h3><a href="/jobs/first">Accessible designer</a></h3>
    </article>
    <article data-job-card="true">
      <h3><a href="/jobs/second">Backend engineer</a></h3>
    </article>
    <section data-hands-free-read-target="passport">
      <h2 id="passport-heading">Your Accessibility Passport</h2>
      <p>2 met, 0 not met, 1 unknown. Captioned meetings: met.</p>
    </section>
  `;
});

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("hands-free parity across gaze, hand mode and voice", () => {
  it("gives every action a hand route, a voice phrase and a shortcut", () => {
    for (const action of HANDS_FREE_ACTION_ORDER) {
      const meta = HANDS_FREE_ACTION_META[action];
      expect(meta.voice.length).toBeGreaterThan(0);
      expect(meta.shortcut).toMatch(/^Alt \+ /);
      // Hand mode reaches every action by pointing at a normal control.
      expect(meta.hand.length).toBeGreaterThan(0);
    }
  });

  it("resolves the same action from voice", () => {
    const spoken: Record<string, string | undefined> = {
      previous_job: parseVoiceCommand("Hey Janvi, previous job")?.type,
      next_job: parseVoiceCommand("Hey Janvi, next job")?.type,
      open_job: parseVoiceCommand("Hey Janvi, open this job")?.type,
      read_passport: parseVoiceCommand("Hey Janvi, read the accessibility passport")?.type,
      back: parseVoiceCommand("Hey Janvi, go back")?.type,
      stop_reading: parseVoiceCommand("Hey Janvi, stop reading")?.type,
    };
    expect(spoken.previous_job).toBe("previous_job");
    expect(spoken.next_job).toBe("next_job");
    expect(spoken.open_job).toBe("open_job");
    expect(spoken.read_passport).toBe("read_passport");
    expect(spoken.back).toBe("nav_back");
    expect(spoken.stop_reading).toBe("stop_speech");
  });
});

describe("one executor for the shared task", () => {
  it("highlights each job in turn, then loops back", () => {
    const cards = Array.from(document.querySelectorAll<HTMLElement>("[data-job-card='true']"));

    expect(runHandsFreeAction("next_job", "keyboard").ok).toBe(true);
    expect(cards[0].getAttribute("data-active-card")).toBe("true");

    runHandsFreeAction("next_job", "keyboard");
    expect(cards[0].getAttribute("data-active-card")).toBeNull();
    expect(cards[1].getAttribute("data-active-card")).toBe("true");

    runHandsFreeAction("next_job", "keyboard");
    expect(cards[0].getAttribute("data-active-card")).toBe("true");

    runHandsFreeAction("previous_job", "keyboard");
    expect(cards[1].getAttribute("data-active-card")).toBe("true");
  });

  it("opens the highlighted job", () => {
    const opened: string[] = [];
    document.querySelectorAll<HTMLAnchorElement>("a[href^='/jobs/']").forEach((link) => {
      link.addEventListener("click", (event) => {
        event.preventDefault();
        opened.push(link.getAttribute("href") ?? "");
      });
    });

    runHandsFreeAction("next_job", "gesture");
    runHandsFreeAction("next_job", "gesture");
    const result = runHandsFreeAction("open_job", "gesture");

    expect(result.ok).toBe(true);
    expect(result.message).toContain("Backend engineer");
    expect(opened).toEqual(["/jobs/second"]);
  });

  it("reads the Accessibility Passport aloud, and only that page section", () => {
    const text = passportSpeechText();
    expect(text).toContain("2 met");
    expect(text).toContain("Captioned meetings");

    const result = runHandsFreeAction("read_passport", "voice");
    expect(result.ok).toBe(true);
    expect(SPEAK).toHaveBeenCalledTimes(1);
    expect(SPEAK.mock.calls[0][0]).toContain("Accessibility Passport");
  });

  it("reports a missing Passport instead of reading the whole page", () => {
    document.querySelector("[data-hands-free-read-target='passport']")?.remove();
    const result = runHandsFreeAction("read_passport", "eye");
    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/no Accessibility Passport/i);
    expect(SPEAK).not.toHaveBeenCalled();
  });

  it("stops speech and goes back", () => {
    runHandsFreeAction("read_passport", "menu");
    const stopped = runHandsFreeAction("stop_reading", "menu");
    expect(stopped.ok).toBe(true);
    expect(window.speechSynthesis.cancel).toHaveBeenCalled();

    expect(runHandsFreeAction("back", "keyboard").ok).toBe(true);
    expect(window.history.back).toHaveBeenCalledTimes(1);
  });

  it("does not steal keys from someone typing", () => {
    const input = document.createElement("input");
    const event = new KeyboardEvent("keydown", { key: "r" });
    Object.defineProperty(event, "target", { value: input });
    expect(shouldIgnoreShortcut(event)).toBe(true);
  });
});

describe("focus cycling as a keyboard/voice fallback", () => {
  beforeEach(() => {
    // jsdom has no layout, so every control would look invisible.
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
      width: 100,
      height: 24,
      top: 0,
      left: 0,
      right: 100,
      bottom: 24,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect);
    document.body.innerHTML = `
      <button id="first" aria-label="First control">First</button>
      <button id="second" aria-label="Second control">Second</button>
    `;
  });

  it("moves focus to the next control and wraps at the end", () => {
    const first = cycleHandsFreeFocus();
    expect(first.ok).toBe(true);
    expect(first.label).toBe("First control");
    expect(document.activeElement?.id).toBe("first");

    const second = cycleHandsFreeFocus();
    expect(document.activeElement?.id).toBe("second");
    expect(second.message).toContain("Second control");

    cycleHandsFreeFocus();
    expect(document.activeElement?.id).toBe("first");
  });

  it("activates the control chosen by gaze when a held pinch confirms", () => {
    const first = document.getElementById("first") as HTMLButtonElement;
    const second = document.getElementById("second") as HTMLButtonElement;
    const clicks: string[] = [];
    first.addEventListener("click", () => clicks.push("first"));
    second.addEventListener("click", () => clicks.push("second"));

    first.focus();
    second.setAttribute("data-gaze-hover", "true");

    const result = confirmHandsFreeSelection();
    expect(result.ok).toBe(true);
    expect(clicks).toEqual(["second"]);
    second.removeAttribute("data-gaze-hover");
  });

  it("falls back to the focused control, and reports when nothing is focused", () => {
    const focused = document.getElementById("first") as HTMLButtonElement;
    let clicked = 0;
    focused.addEventListener("click", () => clicked++);
    focused.focus();

    expect(confirmHandsFreeSelection().ok).toBe(true);
    expect(clicked).toBe(1);

    focused.blur();
    const nothing = confirmHandsFreeSelection();
    expect(nothing.ok).toBe(false);
    expect(nothing.message).toMatch(/nothing is focused/i);
  });
});

describe("scrolling the real scroll container", () => {
  function makeScrollable(element: HTMLElement) {
    Object.defineProperty(element, "scrollHeight", { configurable: true, value: 600 });
    Object.defineProperty(element, "clientHeight", { configurable: true, value: 200 });
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("scrolls a focused Jobs filter list instead of the window", () => {
    document.body.innerHTML = `
      <div id="job-filters">
        <ul id="city-list"><li><button id="city">Pune</button></li></ul>
      </div>
    `;
    const list = document.getElementById("city-list") as HTMLElement;
    makeScrollable(list);
    vi.spyOn(window, "getComputedStyle").mockImplementation(
      (element) => ({ overflowY: element === list ? "auto" : "visible" }) as CSSStyleDeclaration,
    );
    document.getElementById("city")!.focus();

    expect(getScrollContainer()).toBe(list);
    const scrollBy = vi.fn();
    (list as unknown as { scrollBy: typeof scrollBy }).scrollBy = scrollBy;
    scrollHandsFreeBy(120);
    expect(scrollBy).toHaveBeenCalledWith({ top: 120, behavior: "instant" });
  });

  it("falls back to the page scroller on a long job detail page", () => {
    document.body.innerHTML = `<main><h1>Job detail</h1><button id="save">Save job</button></main>`;
    vi.spyOn(window, "getComputedStyle").mockReturnValue({
      overflowY: "visible",
    } as CSSStyleDeclaration);
    document.getElementById("save")!.focus();
    // jsdom has no scrollingElement, so the document element is the page scroller.
    expect(getScrollContainer()).toBe(document.scrollingElement ?? document.documentElement);
  });

  it("moves the highlight inside an open dialog instead of scrolling behind it", () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
      width: 100,
      height: 24,
      top: 0,
      left: 0,
      right: 100,
      bottom: 24,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect);
    document.body.innerHTML = `
      <div role="dialog" data-state="open">
        <button id="one">One</button>
        <button id="two">Two</button>
      </div>
    `;
    document.getElementById("one")!.focus();

    const result = moveHandsFreeHighlight(1);
    expect(result?.label).toBe("Two");
    expect(document.activeElement?.id).toBe("two");
  });
});

describe("privacy and lazy loading guarantees", () => {
  const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

  it("never uploads or records video in the hands-free action layer", () => {
    const source = read("src/lib/hands-free/actions.ts");
    expect(source).not.toMatch(/\bfetch\s*\(/);
    expect(source).not.toMatch(/XMLHttpRequest/);
    expect(source).not.toMatch(/sendBeacon/);
    expect(source).not.toMatch(/WebSocket/);
    expect(source).not.toMatch(/getUserMedia/);
    expect(source).not.toMatch(/MediaRecorder/);
  });

  it("loads the MediaPipe models dynamically, only after opt-in", () => {
    for (const path of [
      "src/lib/eye-tracking/face-landmarker-wrapper.ts",
      "src/lib/gestures/hand-landmarker-wrapper.ts",
    ]) {
      const source = read(path);
      expect(source).not.toMatch(/^\s*import\s+[^;]*from\s+["']@mediapipe\/tasks-vision["']/m);
      expect(source).toContain('import("@mediapipe/tasks-vision")');
    }
  });
});
