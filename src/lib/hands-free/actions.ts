/**
 * One vocabulary of hands-free actions, shared by eye gaze, Hand mode and
 * voice. Every input resolves to the same action id and runs the same DOM
 * routine, so a task that works with one input works with the others.
 *
 * Privacy: this module only touches the current page and the browser's own
 * speech synthesis. It never captures, stores or transmits video or audio.
 */
export type HandsFreeAction =
  | "previous_job"
  | "next_job"
  | "open_job"
  | "read_passport"
  | "stop_reading"
  | "back"
  | "save_job"
  | "apply"
  | "pause_gestures"
  | "open_hands_free_settings";

export type HandsFreeSource = "eye" | "gesture" | "voice" | "keyboard" | "menu";

export type HandsFreeActionMeta = {
  label: string;
  description: string;
  /** Keyboard equivalent, always available even with every sensor off. */
  shortcut: string;
  /** How hand mode reaches it: by pointing at the control on the page. */
  hand: string;
  /** Phrases the voice input resolves to this action (wake word is separate). */
  voice: string[];
  /** What the eye input looks at: a real, focusable control on the page. */
  eye: string;
};

export const HANDS_FREE_ACTION_ORDER: HandsFreeAction[] = [
  "save_job",
  "apply",
  "previous_job",
  "next_job",
  "open_job",
  "read_passport",
  "stop_reading",
  "back",
  "pause_gestures",
  "open_hands_free_settings",
];

export const HANDS_FREE_ACTION_META: Record<HandsFreeAction, HandsFreeActionMeta> = {
  save_job: {
    label: "Save job",
    description: "Save or unsave the job on this page.",
    shortcut: "Alt + D",
    hand: "Click the Save job button on the job page",
    voice: ["save job", "save this job", "bookmark job"],
    eye: "Save job button on the job page",
  },
  apply: {
    label: "Apply",
    description: "Open the application for this job.",
    shortcut: "Alt + A",
    hand: "Click Apply now on the job page",
    voice: ["apply", "apply now", "start application"],
    eye: "Apply now button on the job page",
  },
  pause_gestures: {
    label: "Pause hand mode",
    description: "Pause or resume hand tracking without turning the camera off.",
    shortcut: "Alt + P",
    hand: "Click Pause hand mode in the Hand mode panel, or make a fist",
    voice: ["pause gestures", "resume gestures", "pause hands"],
    eye: "Pause hand mode button in the Hand mode panel",
  },
  open_hands_free_settings: {
    label: "Hands-free settings",
    description: "Open the one Hands-free setup for eye gaze, hands and voice.",
    shortcut: "Alt + G",
    hand: "Click the Hands-free button at the bottom of the screen",
    voice: ["hands free settings", "open settings", "accessibility settings"],
    eye: "Hands-free button at the bottom of the screen",
  },
  previous_job: {
    label: "Previous job",
    description: "Highlight the job before the current one in the results list.",
    shortcut: "Alt + K",
    hand: "Click Previous job in the hands-free bar",
    voice: ["previous job", "last job", "job before this"],
    eye: "Previous job button in the hands-free bar",
  },
  next_job: {
    label: "Next job",
    description: "Highlight the next job in the results list.",
    shortcut: "Alt + J",
    hand: "Click Next job in the hands-free bar",
    voice: ["next job", "next listing", "next result"],
    eye: "Next job button in the hands-free bar",
  },
  open_job: {
    label: "Open job",
    description: "Open the highlighted job's page, or the first job when none is highlighted.",
    shortcut: "Alt + O",
    hand: "Point at a job title or card and dwell, or click Open job",
    voice: ["open job", "open this job", "open the job", "open listing", "open this listing"],
    eye: "Job title link, job card, or Open job button",
  },
  read_passport: {
    label: "Read Passport aloud",
    description: "Speak this job's Accessibility Passport, including met, not met and unknown.",
    shortcut: "Alt + R",
    hand: "Click Read Passport aloud",
    voice: [
      "read passport",
      "read the passport",
      "read accessibility passport",
      "read my passport",
    ],
    eye: "Read Passport aloud button",
  },
  stop_reading: {
    label: "Stop reading",
    description: "Stop speech immediately.",
    shortcut: "Alt + S",
    hand: "Click Stop reading in the hands-free bar",
    voice: ["stop reading", "stop speaking", "silence"],
    eye: "Stop reading button in the hands-free bar",
  },
  back: {
    label: "Go back",
    description: "Return to the previous page, for example the job list.",
    shortcut: "Alt + B",
    hand: "Click Go back in the hands-free bar",
    voice: ["go back", "back", "previous page"],
    eye: "Go back button in the hands-free bar",
  },
};

export const HANDS_FREE_SHORTCUTS: Record<string, HandsFreeAction> = Object.fromEntries(
  HANDS_FREE_ACTION_ORDER.map((action) => [
    HANDS_FREE_ACTION_META[action].shortcut.replace(/\s+/g, "").toLowerCase(),
    action,
  ]),
) as Record<string, HandsFreeAction>;

export type HandsFreeResult = {
  ok: boolean;
  action: HandsFreeAction;
  message: string;
};

/** Announces an action result for the visible live region and screen readers. */
export function announceHandsFree(
  message: string,
  action?: HandsFreeAction,
  source?: HandsFreeSource,
) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent("ableo:hands-free-announce", {
      detail: { message, action, source },
    }),
  );
}

/** Reports the real camera state from an engine, so the indicator is honest. */
export function reportCameraStatus(source: "eye" | "gesture", active: boolean) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("ableo:hands-free-camera", { detail: { source, active } }));
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  return (
    tag === "input" ||
    tag === "textarea" ||
    tag === "select" ||
    target.isContentEditable ||
    target.closest("[contenteditable='true']") !== null
  );
}

/** True when a keyboard shortcut belongs to the user's typing, not to us. */
export function shouldIgnoreShortcut(event: KeyboardEvent): boolean {
  return event.defaultPrevented || isTypingTarget(event.target);
}

export function getJobCards(): HTMLElement[] {
  if (typeof document === "undefined") return [];
  return Array.from(document.querySelectorAll<HTMLElement>("[data-job-card='true']"));
}

export function getActiveJobCard(cards = getJobCards()): HTMLElement | null {
  if (typeof document === "undefined") return null;
  return (
    cards.find(
      (card) =>
        card.getAttribute("data-active-card") === "true" || card.contains(document.activeElement),
    ) ?? null
  );
}

function jobLabel(card: HTMLElement): string {
  const heading = card.querySelector("h3");
  return (
    card.getAttribute("aria-label") || heading?.textContent?.replace(/\s+/g, " ").trim() || "job"
  );
}

function highlightCard(card: HTMLElement) {
  const reduce =
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  getJobCards().forEach((item) => {
    if (item === card) item.setAttribute("data-active-card", "true");
    else item.removeAttribute("data-active-card");
  });
  card.scrollIntoView?.({ behavior: reduce ? "instant" : "smooth", block: "center" });
}

/** Moves the highlight through the visible job results and returns that card. */
export function selectJobByOffset(offset: number): HTMLElement | null {
  const cards = getJobCards();
  if (cards.length === 0) return null;
  const active = getActiveJobCard(cards);
  const currentIndex = active ? cards.indexOf(active) : -1;
  const nextIndex =
    currentIndex === -1 ? 0 : (currentIndex + offset + cards.length * 2) % cards.length;
  const next = cards[nextIndex] ?? null;
  if (!next) return null;
  highlightCard(next);
  next.querySelector<HTMLElement>("a, button")?.focus({ preventScroll: true });
  return next;
}

export function openJobCard(
  card = getActiveJobCard() ?? getJobCards()[0] ?? null,
): HTMLElement | null {
  if (!card) return null;
  highlightCard(card);
  const link = card.querySelector<HTMLAnchorElement>("a[href*='/jobs/']");
  if (link) link.click();
  else card.click();
  return card;
}

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
  "[role='button']",
].join(", ");

function isVisible(element: HTMLElement): boolean {
  if (typeof window === "undefined") return false;
  if (element.closest("[aria-hidden='true']")) return false;
  const rect = element.getBoundingClientRect();
  const style = window.getComputedStyle(element);
  return (
    rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none"
  );
}

function controlLabel(element: HTMLElement): string {
  return (
    element.getAttribute("aria-label") ||
    element.innerText ||
    element.textContent ||
    element.tagName.toLowerCase()
  )
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
}

/** Every visible, keyboard-reachable control on the page, in reading order. */
export function getFocusableElements(): HTMLElement[] {
  if (typeof document === "undefined") return [];
  return Array.from(document.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(isVisible);
}

/** Focusable controls inside one container, in reading order. */
function focusableWithin(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(isVisible);
}

/**
 * The open menu, list or dialog that palm movement should step through instead
 * of scrolling the page. Returns null when no such surface is open.
 */
export function getActiveMenuContainer(): HTMLElement | null {
  if (typeof document === "undefined") return null;

  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const containing = active?.closest<HTMLElement>(
    "[role='dialog'], [role='menu'], [role='listbox']",
  );
  if (containing && isVisible(containing)) return containing;

  const open = Array.from(
    document.querySelectorAll<HTMLElement>(
      "[role='dialog'][data-state='open'], [data-state='open'][role='dialog'], [role='menu'], [role='listbox']",
    ),
  ).find(isVisible);

  return open ?? null;
}

/**
 * Moves focus inside the open menu/list/dialog, wrapping at both ends. This is
 * what palm up/down does while a menu is focused, instead of scrolling behind
 * the dialog.
 */
export function moveHandsFreeHighlight(delta: number): FocusCycleResult | null {
  const container = getActiveMenuContainer();
  if (!container) return null;

  const items = focusableWithin(container);
  if (items.length === 0) return null;

  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const index = active ? items.indexOf(active) : -1;
  const nextIndex =
    index === -1
      ? delta > 0
        ? 0
        : items.length - 1
      : (index + delta + items.length) % items.length;
  const next = items[nextIndex]!;

  next.focus({ preventScroll: true });
  next.scrollIntoView?.({ block: "nearest" });
  const label = controlLabel(next);
  return { ok: true, label, message: `Highlighted: ${label}.` };
}

export type FocusCycleResult = {
  ok: boolean;
  label: string | null;
  message: string;
};

/**
 * Moves focus to the next control on the page, wrapping at the end. This is the
 * outcome of a short pinch, so the whole page can be reached with taps alone.
 */
export function cycleHandsFreeFocus(): FocusCycleResult {
  const items = getFocusableElements();
  if (items.length === 0) {
    return { ok: false, label: null, message: "There are no controls to focus on this page." };
  }

  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const currentIndex = active ? items.indexOf(active) : -1;
  const next = items[(currentIndex + 1) % items.length]!;

  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  next.focus({ preventScroll: true });
  next.scrollIntoView?.({ behavior: reduce ? "instant" : "smooth", block: "nearest" });

  const label = controlLabel(next);
  return { ok: true, label, message: `Focused: ${label}.` };
}

/**
 * Activates the element the user is on: the control under the gaze cursor when
 * eye gaze is on, otherwise the control focus cycling landed on. This is the
 * outcome of a held pinch.
 */
export function confirmHandsFreeSelection(): FocusCycleResult {
  if (typeof document === "undefined") {
    return { ok: false, label: null, message: "Nothing to select on this page." };
  }

  const gazeTarget = document.querySelector<HTMLElement>("[data-gaze-hover='true']");
  const active =
    document.activeElement instanceof HTMLElement && document.activeElement !== document.body
      ? document.activeElement
      : null;
  const target = gazeTarget ?? active;

  if (!target) {
    return {
      ok: false,
      label: null,
      message: "Nothing is focused. Look at or point at a control first.",
    };
  }

  const clickable = target.closest<HTMLElement>(
    "a[href], button, [role='button'], input, select, textarea",
  );

  if (clickable) {
    const label = controlLabel(clickable);
    clickable.click();
    return {
      ok: true,
      label,
      message: `Selected: ${label}.`,
    };
  }

  const card = target.closest<HTMLElement>("[data-job-card='true']");
  if (card) {
    const label = jobLabel(card);
    openJobCard(card);
    return { ok: true, label, message: `Opening ${label}.` };
  }

  const label = controlLabel(target);
  target.click();
  return { ok: true, label, message: `Selected: ${label}.` };
}

/** True when something on the page is a meaningful selection target. */
export function hasHandsFreeSelectionTarget(): boolean {
  if (typeof document === "undefined") return false;
  if (document.querySelector("[data-gaze-hover='true']")) return true;
  return document.activeElement instanceof HTMLElement && document.activeElement !== document.body;
}

/**
 * Short pinch: activate the gazed element when gaze is on, otherwise the
 * highlighted/focused control. When nothing is highlighted yet, a short pinch
 * moves the highlight one step so the user is never stuck with no target.
 */
export function activateHandsFreeTarget(): FocusCycleResult {
  if (!hasHandsFreeSelectionTarget()) return cycleHandsFreeFocus();
  return confirmHandsFreeSelection();
}

function isScrollable(element: HTMLElement): boolean {
  if (typeof window === "undefined") return false;
  if (element.scrollHeight <= element.clientHeight + 2) return false;
  const overflow = window.getComputedStyle(element).overflowY;
  return overflow === "auto" || overflow === "scroll" || overflow === "overlay";
}

/**
 * The element that actually scrolls this page or panel. The window is only the
 * last resort: a focused filter list, dialog or `[data-hands-free-scroll]`
 * region scrolls instead, which is what makes gestures work on the Jobs list.
 */
export function getScrollContainer(): HTMLElement | null {
  if (typeof document === "undefined") return null;

  const explicit = document.querySelector<HTMLElement>("[data-hands-free-scroll]");
  if (explicit && isScrollable(explicit)) return explicit;

  let node: HTMLElement | null =
    document.activeElement instanceof HTMLElement ? document.activeElement : null;
  while (node && node !== document.body) {
    if (isScrollable(node)) return node;
    node = node.parentElement;
  }

  return (document.scrollingElement as HTMLElement | null) ?? document.documentElement;
}

/** Scrolls the real scroll container by `delta` pixels (positive is down). */
export function scrollHandsFreeBy(delta: number): void {
  if (typeof document === "undefined") return;
  const container = getScrollContainer();
  if (!container) return;
  if (typeof container.scrollBy === "function") {
    container.scrollBy({ top: delta, behavior: "instant" });
  } else {
    container.scrollTop += delta;
  }
}

function findControl(selectors: string[], labelPattern: RegExp): HTMLElement | null {
  if (typeof document === "undefined") return null;
  for (const selector of selectors) {
    const match = Array.from(document.querySelectorAll<HTMLElement>(selector)).find(isVisible);
    if (match) return match;
  }
  const buttons = Array.from(document.querySelectorAll<HTMLElement>("button, a[href]"));
  return buttons.find((item) => isVisible(item) && labelPattern.test(controlLabel(item))) ?? null;
}

const PASSPORT_SELECTOR = "[data-hands-free-read-target='passport']";

export function getPassportSection(): HTMLElement | null {
  if (typeof document === "undefined") return null;
  return (
    document.querySelector<HTMLElement>(PASSPORT_SELECTOR) ??
    document.getElementById("passport-heading")?.closest("section") ??
    null
  );
}

/** Plain spoken script for the Accessibility Passport on this page. */
export function passportSpeechText(): string | null {
  const section = getPassportSection();
  if (!section) return null;
  const text = (section.innerText || section.textContent || "")
    .replace(/\s+/g, " ")
    .replace(/\s*•\s*/g, ", ")
    .trim();
  if (!text) return null;
  return text.slice(0, 3500);
}

export function stopHandsFreeSpeech() {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  window.dispatchEvent(
    new CustomEvent("ableo:hands-free-speaking", { detail: { speaking: false } }),
  );
}

export function speakHandsFree(text: string, rate = 1): boolean {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return false;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "en-IN";
    utterance.rate = Math.max(0.5, Math.min(2, rate));
    const done = () =>
      window.dispatchEvent(
        new CustomEvent("ableo:hands-free-speaking", { detail: { speaking: false } }),
      );
    utterance.onend = done;
    utterance.onerror = done;
    window.speechSynthesis.speak(utterance);
    window.dispatchEvent(
      new CustomEvent("ableo:hands-free-speaking", { detail: { speaking: true } }),
    );
    return true;
  } catch {
    return false;
  }
}

/**
 * Runs one hands-free action. This is the only place that performs the action,
 * regardless of whether gaze, a gesture, voice, the keyboard or the menu
 * triggered it.
 */
export function runHandsFreeAction(
  action: HandsFreeAction,
  source: HandsFreeSource = "menu",
): HandsFreeResult {
  let result: HandsFreeResult;

  switch (action) {
    case "next_job":
    case "previous_job": {
      const card = selectJobByOffset(action === "next_job" ? 1 : -1);
      result = card
        ? {
            ok: true,
            action,
            message: `${action === "next_job" ? "Next" : "Previous"} job: ${jobLabel(card)}.`,
          }
        : { ok: false, action, message: "There is no job list on this page. Open Jobs first." };
      break;
    }
    case "open_job": {
      const card = openJobCard();
      result = card
        ? { ok: true, action, message: `Opening ${jobLabel(card)}.` }
        : { ok: false, action, message: "There is no job on this page. Open Jobs first." };
      break;
    }
    case "read_passport": {
      const text = passportSpeechText();
      if (!text) {
        result = {
          ok: false,
          action,
          message: "There is no Accessibility Passport on this page. Open a job first.",
        };
      } else if (!speakHandsFree(text)) {
        result = {
          ok: false,
          action,
          message: "Read-aloud is not available in this browser. The Passport text is on screen.",
        };
      } else {
        getPassportSection()?.scrollIntoView?.({ behavior: "instant", block: "start" });
        result = { ok: true, action, message: "Reading your Accessibility Passport aloud." };
      }
      break;
    }
    case "stop_reading": {
      stopHandsFreeSpeech();
      result = { ok: true, action, message: "Stopped reading." };
      break;
    }
    case "save_job": {
      const control = findControl(
        ["[data-hands-free-save='true']"],
        /^(save job|save|saved|unsave|remove from saved)$/i,
      );
      if (control) {
        control.click();
        result = { ok: true, action, message: "Save job. The button now shows the new state." };
      } else {
        result = { ok: false, action, message: "There is no job to save on this page." };
      }
      break;
    }
    case "apply": {
      const control = findControl(
        ["[data-hands-free-apply='true']", "a[href*='/apply/']"],
        /^(apply now|apply|start application|continue application)$/i,
      );
      if (control) {
        control.click();
        result = { ok: true, action, message: "Opening the application." };
      } else {
        result = { ok: false, action, message: "There is no application to open on this page." };
      }
      break;
    }
    case "pause_gestures": {
      if (typeof window === "undefined") {
        result = { ok: false, action, message: "Gestures are not available here." };
      } else {
        window.dispatchEvent(new CustomEvent("ableo:gesture-toggle-pause"));
        result = { ok: true, action, message: "Toggled pause for Hand mode." };
      }
      break;
    }
    case "open_hands_free_settings": {
      if (typeof window === "undefined") {
        result = { ok: false, action, message: "Settings are not available here." };
      } else {
        window.dispatchEvent(new CustomEvent("ableo:hands-free-open-settings"));
        result = { ok: true, action, message: "Opening Hands-free settings." };
      }
      break;
    }
    case "back": {
      if (typeof window === "undefined") {
        result = { ok: false, action, message: "Back is not available here." };
      } else {
        window.history.back();
        result = { ok: true, action, message: "Going back." };
      }
      break;
    }
  }

  announceHandsFree(result.message, action, source);
  return result;
}
