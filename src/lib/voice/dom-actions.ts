import type { ClickTextResult, ClickableTarget } from "./types";

let currentTargets: ClickableTarget[] = [];
let overlayContainer: HTMLDivElement | null = null;

const INTERACTIVE_SELECTORS = [
  "a[href]",
  "button:not([disabled])",
  "input:not([type='hidden']):not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[role='button']:not([aria-disabled='true'])",
  "[role='tab']:not([aria-disabled='true'])",
  "[role='checkbox']:not([aria-disabled='true'])",
  "[role='switch']:not([aria-disabled='true'])",
  "[data-clickable='true']",
].join(", ");

/**
 * The voice panel and the badge overlay are never targets for a spoken
 * command. aria-hidden alone is not enough: a closed dialog can leave a stale
 * aria-hidden on the page, and its controls are still usable.
 */
const EXCLUDED_ANCESTORS = [
  "#jarvis-numbered-badges-overlay",
  "[data-voice-hud='true']",
  "[inert]",
].join(", ");

function cleanLabel(text: string | null | undefined) {
  return (text ?? "").replace(/\s+/g, " ").trim();
}

function textOfIds(ids: string): string {
  if (typeof document === "undefined") return "";
  return ids
    .split(/\s+/)
    .map((id) => cleanLabel(document.getElementById(id)?.textContent))
    .filter(Boolean)
    .join(" ");
}

/**
 * Builds the same name a screen reader uses: aria-label, aria-labelledby, then
 * the field's own label, then title, placeholder or visible text.
 */
export function getElementLabel(el: HTMLElement): string {
  const ariaLabel = cleanLabel(el.getAttribute("aria-label"));
  if (ariaLabel) return ariaLabel;

  const labelledBy = el.getAttribute("aria-labelledby");
  if (labelledBy) {
    const name = textOfIds(labelledBy);
    if (name) return name;
  }

  if (
    el instanceof HTMLInputElement ||
    el instanceof HTMLTextAreaElement ||
    el instanceof HTMLSelectElement
  ) {
    if (el.id) {
      const forLabel = Array.from(document.querySelectorAll<HTMLLabelElement>("label")).find(
        (label) => label.htmlFor === el.id,
      );
      const name = cleanLabel(forLabel?.textContent);
      if (name) return name;
    }
    const wrapper = el.closest("label");
    const wrapperName = cleanLabel(wrapper?.textContent);
    if (wrapperName) return wrapperName;
    const placeholder = cleanLabel(el.getAttribute("placeholder"));
    if (placeholder) return placeholder;
  }

  const title = cleanLabel(el.getAttribute("title"));
  if (title) return title;

  const text = cleanLabel(el.innerText || el.textContent);
  if (text) return text.slice(0, 40);
  return el.tagName.toLowerCase();
}

/** True when the element is rendered, even if it is outside the viewport. */
function isRendered(el: HTMLElement): boolean {
  if (!el.isConnected) return false;
  if (el.offsetParent === null && el.tagName !== "BODY") {
    // position: fixed has no offsetParent, so check the box instead.
    const box = el.getBoundingClientRect();
    if (box.width <= 0 && box.height <= 0) return false;
  }
  const style = window.getComputedStyle(el);
  if (
    style.display === "none" ||
    style.visibility === "hidden" ||
    style.opacity === "0" ||
    style.pointerEvents === "none"
  ) {
    return false;
  }
  const rect = el.getBoundingClientRect();
  if (rect.width <= 4 || rect.height <= 4) return false;
  if (el.closest(EXCLUDED_ANCESTORS)) return false;
  if (el.getAttribute("aria-disabled") === "true") return false;
  return true;
}

/** True when the element is also inside the current viewport. */
function isInViewport(el: HTMLElement): boolean {
  const rect = el.getBoundingClientRect();
  const viewHeight = window.innerHeight || document.documentElement.clientHeight;
  const viewWidth = window.innerWidth || document.documentElement.clientWidth;
  return rect.top < viewHeight && rect.bottom > 0 && rect.left < viewWidth && rect.right > 0;
}

function collectTargets(viewportOnly: boolean): HTMLElement[] {
  const elements = Array.from(document.querySelectorAll<HTMLElement>(INTERACTIVE_SELECTORS));
  const visible = elements.filter((el) => isRendered(el) && (!viewportOnly || isInViewport(el)));

  const deduped: HTMLElement[] = [];
  for (const el of visible) {
    const parentInteractive = el.parentElement?.closest<HTMLElement>(INTERACTIVE_SELECTORS);
    if (parentInteractive && visible.includes(parentInteractive)) continue;
    deduped.push(el);
  }

  deduped.sort((a, b) => {
    const ra = a.getBoundingClientRect();
    const rb = b.getBoundingClientRect();
    const yDiff = ra.top - rb.top;
    if (Math.abs(yDiff) > 15) return yDiff;
    return ra.left - rb.left;
  });

  return deduped;
}

function toTargets(elements: HTMLElement[]): ClickableTarget[] {
  return elements.map((el, idx) => {
    const rect = el.getBoundingClientRect();
    let type: ClickableTarget["type"] = "button";
    const tag = el.tagName.toLowerCase();
    if (tag === "a") type = "link";
    else if (tag === "input" || tag === "textarea") type = "input";
    else if (tag === "select") type = "select";
    else if (el.getAttribute("role") === "tab") type = "tab";

    return {
      id: idx + 1,
      element: el,
      label: getElementLabel(el),
      rect,
      type,
    };
  });
}

/**
 * Scans the page for interactive targets. Numbered badges only cover the
 * viewport, but a spoken name can reach a control further down the page.
 */
export function scanClickableTargets(options: { viewportOnly?: boolean } = {}): ClickableTarget[] {
  if (typeof document === "undefined") return [];
  currentTargets = toTargets(collectTargets(options.viewportOnly === true));
  return currentTargets;
}

/** Renders high-contrast numbered badges over every visible interactive element. */
export function renderNumberedBadgesOverlay(): void {
  if (typeof document === "undefined") return;

  const targets = scanClickableTargets({ viewportOnly: true });

  if (!overlayContainer) {
    overlayContainer = document.createElement("div");
    overlayContainer.id = "jarvis-numbered-badges-overlay";
    overlayContainer.setAttribute("aria-hidden", "true");
    overlayContainer.style.position = "fixed";
    overlayContainer.style.inset = "0";
    overlayContainer.style.pointerEvents = "none";
    overlayContainer.style.zIndex = "99999";
    document.body.appendChild(overlayContainer);
  }

  overlayContainer.innerHTML = "";

  const fragment = document.createDocumentFragment();

  for (const target of targets) {
    const rect = target.element.getBoundingClientRect();
    const badge = document.createElement("div");
    badge.className = "jarvis-badge-tag";
    badge.innerText = String(target.id);

    const top = Math.max(0, rect.top - 6);
    const left = Math.max(0, rect.left - 6);

    badge.style.position = "fixed";
    badge.style.top = `${top}px`;
    badge.style.left = `${left}px`;
    badge.style.display = "inline-flex";
    badge.style.alignItems = "center";
    badge.style.justifyContent = "center";
    badge.style.minWidth = "20px";
    badge.style.height = "20px";
    badge.style.padding = "0 5px";
    badge.style.borderRadius = "9999px";
    badge.style.backgroundColor = "#7BD3C2"; // Nirbandha theme signature brand teal
    badge.style.color = "#141817";
    badge.style.fontSize = "11px";
    badge.style.fontFamily = "sans-serif";
    badge.style.fontWeight = "800";
    badge.style.border = "1.5px solid #141817";
    badge.style.boxShadow = "0 2px 4px rgba(0,0,0,0.3)";
    badge.style.pointerEvents = "none";
    badge.style.zIndex = "99999";

    fragment.appendChild(badge);
  }

  overlayContainer.appendChild(fragment);
}

export function removeNumberedBadgesOverlay(): void {
  if (overlayContainer) {
    overlayContainer.remove();
    overlayContainer = null;
  }
}

/** Highlights a targeted element with a brief animated ring. */
function flashElementHighlight(el: HTMLElement): void {
  const originalOutline = el.style.outline;
  const originalOffset = el.style.outlineOffset;
  const originalTransition = el.style.transition;

  el.style.transition = "outline 0.2s ease-in-out, transform 0.2s ease-in-out";
  el.style.outline = "4px solid #7BD3C2";
  el.style.outlineOffset = "2px";
  el.style.transform = "scale(1.02)";

  setTimeout(() => {
    el.style.outline = originalOutline;
    el.style.outlineOffset = originalOffset;
    el.style.transform = "";
    el.style.transition = originalTransition;
  }, 750);
}

/** True for a field that accepts typed text, not a button or a checkbox. */
function isTextField(el: HTMLElement): boolean {
  if (el instanceof HTMLTextAreaElement) return true;
  if (el instanceof HTMLInputElement) {
    return ["text", "search", "email", "tel", "url", "number", "date", "password", ""].includes(
      el.type,
    );
  }
  return el.getAttribute("contenteditable") === "true";
}

/** Writes text into the one field with this accessible name. */
export function executeFieldValue(label: string, value: string): { success: boolean } {
  const clean = cleanLabel(label).toLowerCase();
  const targets = toTargets(collectTargets(false));
  const match = targets.find(
    (t) =>
      t.label.toLowerCase() === clean && t.element instanceof HTMLElement && isTextField(t.element),
  );
  if (!match) return { success: false };
  const field = match.element as HTMLInputElement | HTMLTextAreaElement;
  field.focus({ preventScroll: true });
  setNativeValue(field, value);
  return { success: true };
}

function activateTarget(el: HTMLElement) {
  flashElementHighlight(el);
  el.scrollIntoView({ behavior: "smooth", block: "center" });
  el.focus({ preventScroll: true });
  el.click();
}

type RunOptions = { dryRun?: boolean };

/** Clicks a target by its numbered ID. */
export function executeClickNumber(
  id: number,
  options: RunOptions = {},
): { success: boolean; label?: string } {
  if (currentTargets.length === 0) scanClickableTargets({ viewportOnly: true });

  const target = currentTargets.find((t) => t.id === id);
  if (!target || !target.element.isConnected) {
    scanClickableTargets({ viewportOnly: true });
    const retry = currentTargets.find((t) => t.id === id);
    if (!retry) return { success: false };
    if (!options.dryRun) activateTarget(retry.element);
    return { success: true, label: retry.label };
  }

  if (!options.dryRun) activateTarget(target.element);
  return { success: true, label: target.label };
}

/**
 * Clicks the one control that carries this exact accessible name.
 */
export function executeClickLabel(label: string, options: RunOptions = {}): ClickTextResult {
  if (!label) return { success: false };
  const clean = cleanLabel(label).toLowerCase();
  const targets = toTargets(collectTargets(false));
  const match = targets.find((t) => t.label.toLowerCase() === clean);
  if (!match) return { success: false };
  if (!options.dryRun) activateTarget(match.element);
  return { success: true, label: match.label };
}

/**
 * Clicks an interactive element by matching its accessible name.
 * If the spoken name fits more than one different control, nothing is clicked
 * and the caller is asked to choose.
 */
export function executeClickText(query: string, options: RunOptions = {}): ClickTextResult {
  if (!query) return { success: false };
  const clean = cleanLabel(query).toLowerCase();
  if (clean.length < 2) return { success: false };

  const targets = toTargets(collectTargets(false));

  const exact = targets.find((t) => t.label.toLowerCase() === clean);
  if (exact) {
    if (!options.dryRun) activateTarget(exact.element);
    return {
      success: true,
      label: exact.label,
      ...(isTextField(exact.element) ? { field: "text" as const } : {}),
    };
  }

  const partial = targets.filter((t) => {
    const label = t.label.toLowerCase();
    return label.includes(clean) || (clean.length > 4 && clean.includes(label) && label.length > 3);
  });

  const alternatives = Array.from(new Set(partial.map((t) => t.label)));

  if (alternatives.length > 1) {
    return { success: false, ambiguous: true, alternatives: alternatives.slice(0, 4) };
  }

  const single = partial.length === 1 ? partial[0] : undefined;
  if (single) {
    if (!options.dryRun) activateTarget(single.element);
    return {
      success: true,
      label: single.label,
      ...(isTextField(single.element) ? { field: "text" as const } : {}),
    };
  }

  return { success: false };
}

/**
 * Opens a job result by its one-based visual position. This shared DOM action
 * also marks the card as active so hand gestures can continue with Save or
 * Select after a voice-directed choice.
 */
export function executeSelectJobCard(position: number): { success: boolean; label?: string } {
  if (typeof document === "undefined" || position < 1) return { success: false };

  const cards = Array.from(document.querySelectorAll<HTMLElement>("[data-job-card='true']"));
  const card = cards[position - 1];
  if (!card) return { success: false };

  cards.forEach((item) => item.removeAttribute("data-active-card"));
  card.setAttribute("data-active-card", "true");
  flashElementHighlight(card);
  card.scrollIntoView({ behavior: "smooth", block: "center" });

  const label = card.getAttribute("aria-label") || getElementLabel(card);
  const detailsLink = card.querySelector<HTMLAnchorElement>("a[href*='/jobs/']");
  if (detailsLink) {
    detailsLink.focus({ preventScroll: true });
    detailsLink.click();
  } else {
    card.click();
  }

  return { success: true, label };
}

/** Smoothly scrolls the window in the given direction. */
export function executeScroll(direction: "down" | "up" | "top" | "bottom"): void {
  if (typeof window === "undefined") return;

  const delta = Math.round(window.innerHeight * 0.7);

  if (direction === "down") {
    window.scrollBy({ top: delta, behavior: "auto" });
  } else if (direction === "up") {
    window.scrollBy({ top: -delta, behavior: "auto" });
  } else if (direction === "top") {
    window.scrollTo({ top: 0, behavior: "auto" });
  } else if (direction === "bottom") {
    window.scrollTo({ top: document.body.scrollHeight, behavior: "auto" });
  }
}

/**
 * Writes a value the way a user typing would, so React's own state updates.
 * A plain `input.value = x` is ignored by React's value tracker.
 */
function setNativeValue(
  field: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  value: string,
) {
  const prototype =
    field instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : field instanceof HTMLSelectElement
        ? HTMLSelectElement.prototype
        : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
  if (setter) setter.call(field, value);
  else field.value = value;
  field.dispatchEvent(new Event("input", { bubbles: true }));
  field.dispatchEvent(new Event("change", { bubbles: true }));
}

/** Finds the first visible search or filter field on the page. */
function findSearchField(): HTMLInputElement | null {
  const selectors = [
    'input[type="search"]',
    'input[placeholder*="search" i]',
    'input[placeholder*="role" i]',
    'input[name="q"]',
    'input[name="search"]',
    'input[type="text"]',
  ];

  for (const selector of selectors) {
    const found = document.querySelector<HTMLInputElement>(selector);
    if (found && isRendered(found)) return found;
  }
  return null;
}

/** Fills a search field and runs the page's own search. */
export function executeSearchQuery(query: string): boolean {
  if (typeof document === "undefined") return false;
  const input = findSearchField();
  if (!input) return false;

  flashElementHighlight(input);
  input.focus({ preventScroll: true });
  setNativeValue(input, query);
  const form = input.closest("form");
  if (form) {
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  } else {
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true }),
    );
  }
  return true;
}

/** Types text into the focused field. */
export function executeTypeText(text: string): boolean {
  if (typeof document === "undefined") return false;
  const active = document.activeElement;

  if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) {
    setNativeValue(active, active.value ? `${active.value} ${text}` : text);
    return true;
  }
  return false;
}

/** Clears the focused field, or the main search field. */
export function executeClearInput(): boolean {
  if (typeof document === "undefined") return false;
  const active = document.activeElement;

  if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) {
    setNativeValue(active, "");
    return true;
  }

  const searchInput = findSearchField();
  if (searchInput) {
    setNativeValue(searchInput, "");
    return true;
  }
  return false;
}

/** Extracts clean, readable text from the main page content for text-to-speech. */
export function readMainPageContent(): string {
  if (typeof document === "undefined") return "";

  const main = document.getElementById("main") || document.querySelector("main") || document.body;
  if (!main) return "";

  const clone = main.cloneNode(true) as HTMLElement;

  const toRemove = clone.querySelectorAll(
    "script, style, svg, noscript, [aria-hidden='true'], #jarvis-numbered-badges-overlay, nav, footer, [data-voice-hud='true']",
  );
  toRemove.forEach((el) => el.remove());

  const text = (clone.innerText || clone.textContent || "")
    .replace(/\s+/g, " ")
    .replace(/\[\d+\]/g, "")
    .trim();

  return text.slice(0, 2000);
}
