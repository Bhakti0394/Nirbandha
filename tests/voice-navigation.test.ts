// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseVoiceCommand } from "@/lib/voice/command-parser";
import {
  buildJobSearchQuery,
  cleanAnswer,
  isAffirmative,
  isCancelPhrase,
  isConsequentialLabel,
  isRepeatPhrase,
  isSkipPhrase,
  matchLocation,
} from "@/lib/voice/conversation";
import {
  executeClickText,
  executeClickLabel,
  executeFieldValue,
  getElementLabel,
} from "@/lib/voice/dom-actions";

describe("natural voice navigation commands", () => {
  it("opens the real pages by their spoken names", () => {
    const plain = { wakeWordRequired: false };
    expect(parseVoiceCommand("Open job search", plain)?.type).toBe("nav_jobs");
    expect(parseVoiceCommand("open jobs", plain)?.type).toBe("nav_jobs");
    expect(parseVoiceCommand("Open accessibility settings", plain)?.type).toBe("nav_accessibility");
    expect(parseVoiceCommand("show my accessibility preferences", plain)?.type).toBe(
      "nav_accessibility",
    );
    expect(parseVoiceCommand("go to my applications", plain)?.type).toBe("nav_applications");
  });

  it("keeps the Accessibility Passport separate from the settings drawer", () => {
    expect(parseVoiceCommand("Hey Janvi, read the accessibility passport")?.type).toBe(
      "read_passport",
    );
  });

  it("treats a named option as a specific control", () => {
    const command = parseVoiceCommand("Select Apply now", { wakeWordRequired: false });
    expect(command?.type).toBe("click_text");
    expect(command?.payload).toBe("apply now");
    expect(parseVoiceCommand("select the second job", { wakeWordRequired: false })?.type).toBe(
      "select_job",
    );
  });

  it("accepts plain commands when the wake word is not required", () => {
    expect(parseVoiceCommand("Open job search", { wakeWordRequired: false })?.type).toBe(
      "nav_jobs",
    );
    expect(parseVoiceCommand("Select apply now", { wakeWordRequired: false })?.type).toBe(
      "click_text",
    );
  });

  it("does not turn nearby conversation into a question or a command", () => {
    expect(
      parseVoiceCommand("the weather looks nice today", {
        wakeWordRequired: false,
        allowQuestion: false,
      }),
    ).toBeNull();
    expect(
      parseVoiceCommand("Hey Janvi, how does job matching work?", {
        wakeWordRequired: false,
        allowQuestion: true,
      })?.type,
    ).toBe("ask_question");
  });

  it("understands short answers used in the question flow", () => {
    expect(parseVoiceCommand("yes", { wakeWordRequired: false })?.type).toBe("confirm");
    expect(parseVoiceCommand("cancel", { wakeWordRequired: false })?.type).toBe("cancel");
    expect(parseVoiceCommand("repeat", { wakeWordRequired: false })?.type).toBe("repeat");
  });
});

describe("voice conversation helpers", () => {
  it("builds a query the job search already understands", () => {
    expect(buildJobSearchQuery({ title: "a data analyst", location: "Pune" })).toBe(
      "data analyst, Pune or remote",
    );
    expect(buildJobSearchQuery({ title: "software engineer jobs", location: "Remote" })).toBe(
      "software engineer remote",
    );
    expect(buildJobSearchQuery({ title: "designer", location: "" })).toBe("designer");
  });

  it("matches real cities and remote", () => {
    expect(matchLocation("Pune please")).toBe("Pune");
    expect(matchLocation("work from home")).toBe("Remote");
    expect(matchLocation("Atlantis")).toBeNull();
  });

  it("strips lead-in words from an answer", () => {
    expect(cleanAnswer("I am looking for software engineer jobs")).toBe("software engineer");
    expect(cleanAnswer("data analyst")).toBe("data analyst");
  });

  it("recognises yes, no, skip, repeat and cancel", () => {
    expect(isAffirmative("yes please")).toBe(true);
    expect(isAffirmative("maybe")).toBe(false);
    expect(isCancelPhrase("never mind")).toBe(true);
    expect(isRepeatPhrase("say that again")).toBe(true);
    expect(isSkipPhrase("remote or anywhere")).toBe(true);
  });

  it("marks only actions that send or remove information as consequential", () => {
    expect(isConsequentialLabel("Apply now")).toBe(true);
    expect(isConsequentialLabel("Submit application")).toBe(true);
    expect(isConsequentialLabel("Delete saved job")).toBe(true);
    expect(isConsequentialLabel("Save job")).toBe(false);
    expect(isConsequentialLabel("Map View")).toBe(false);
  });
});

describe("selecting a control by its accessible name", () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
      width: 120,
      height: 32,
      top: 10,
      left: 10,
      right: 130,
      bottom: 42,
      x: 10,
      y: 10,
      toJSON: () => ({}),
    } as DOMRect);
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
      configurable: true,
      value: vi.fn(),
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("finds a field by its visible label, not by screen position", () => {
    document.body.innerHTML = `
      <label for="city">Preferred city</label>
      <input id="city" />
      <button aria-label="Open accessibility and display preferences">A11y</button>
    `;

    expect(getElementLabel(document.getElementById("city") as HTMLElement)).toBe("Preferred city");
    expect(getElementLabel(document.querySelector("button") as HTMLElement)).toBe(
      "Open accessibility and display preferences",
    );
  });

  it("clicks the one matching control", () => {
    document.body.innerHTML = `<button id="save">Save job</button>`;
    const clicked = vi.fn();
    document.getElementById("save")!.addEventListener("click", clicked);

    const result = executeClickText("save job");
    expect(result.success).toBe(true);
    expect(result.label).toBe("Save job");
    expect(clicked).toHaveBeenCalledTimes(1);
  });

  it("asks for a choice instead of clicking the wrong control", () => {
    document.body.innerHTML = `
      <button id="one">Apply now</button>
      <button id="two">Apply with resume</button>
    `;
    const one = vi.fn();
    const two = vi.fn();
    document.getElementById("one")!.addEventListener("click", one);
    document.getElementById("two")!.addEventListener("click", two);

    const result = executeClickText("apply");
    expect(result.success).toBe(false);
    expect(result.ambiguous).toBe(true);
    expect(result.alternatives).toEqual(["Apply now", "Apply with resume"]);
    expect(one).not.toHaveBeenCalled();
    expect(two).not.toHaveBeenCalled();

    // The chosen label then runs on its own.
    const chosen = executeClickLabel("Apply with resume");
    expect(chosen.success).toBe(true);
    expect(two).toHaveBeenCalledTimes(1);
    expect(one).not.toHaveBeenCalled();
  });

  it("can look before it clicks, so a consequential action can ask first", () => {
    document.body.innerHTML = `<button id="apply">Apply now</button>`;
    const clicked = vi.fn();
    document.getElementById("apply")!.addEventListener("click", clicked);

    const preview = executeClickText("apply now", { dryRun: true });
    expect(preview.success).toBe(true);
    expect(clicked).not.toHaveBeenCalled();

    executeClickLabel(preview.label as string);
    expect(clicked).toHaveBeenCalledTimes(1);
  });

  it("reports a named field so the voice layer can ask for its value", () => {
    document.body.innerHTML = `
      <label for="email">Email address</label>
      <input id="email" />
    `;
    const preview = executeClickText("email");
    expect(preview.success).toBe(true);
    expect(preview.field).toBe("text");

    expect(executeFieldValue("Email address", "tester@example.com").success).toBe(true);
    expect((document.getElementById("email") as HTMLInputElement).value).toBe("tester@example.com");
  });

  it("ignores the voice panel itself", () => {
    document.body.innerHTML = `
      <aside data-voice-hud="true"><button id="hud">Cancel</button></aside>
      <button id="real">Cancel application</button>
    `;
    const hud = vi.fn();
    document.getElementById("hud")!.addEventListener("click", hud);

    // The HUD control is skipped, so only the page action can match.
    const result = executeClickText("cancel");
    expect(result.success).toBe(true);
    expect(result.label).toBe("Cancel application");
    expect(hud).not.toHaveBeenCalled();
  });
});
