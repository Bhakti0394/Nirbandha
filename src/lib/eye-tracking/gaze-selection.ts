/**
 * Gaze selection helpers: which control the gaze rests on, when a blink counts
 * as deliberate, and how long the gaze must rest before dwell activates.
 *
 * These are deliberately free of React and of MediaPipe so they can be unit
 * tested without a camera.
 */

/** Controls a gaze blink or dwell is allowed to activate. */
export const GAZE_INTERACTIVE_SELECTOR = [
  "button",
  "a[href]",
  "summary",
  "input:not([type='hidden'])",
  "select",
  "textarea",
  "[role='button']",
  "[role='link']",
  "[role='menuitem']",
  "[role='tab']",
  "[role='checkbox']",
  "[role='switch']",
  "[role='option']",
  "[data-job-card='true']",
  "[tabindex='0']",
].join(", ");

/** Elements belonging to Ableo's own gaze UI are never activated by gaze. */
export const GAZE_IGNORE_ATTRIBUTE = "data-gaze-ignore";

export type GazeTarget = {
  element: HTMLElement;
  label: string;
};

/** Short, readable name for a control, used by the cursor tooltip and tests. */
export function labelForGazeTarget(element: HTMLElement): string {
  const aria = element.getAttribute("aria-label");
  if (aria && aria.trim()) return aria.trim().slice(0, 40);

  const text = (element.innerText ?? element.textContent ?? "").replace(/\s+/g, " ").trim();
  if (text) return text.slice(0, 40);

  const title = element.getAttribute("title");
  if (title && title.trim()) return title.trim().slice(0, 40);

  return element.tagName.toLowerCase();
}

type ElementFromPointSource = {
  elementFromPoint?: (x: number, y: number) => Element | null;
};

/**
 * The interactive control under a gaze point, or null over blank space.
 * Never returns a bare <div>: looking at nothing must never activate anything.
 */
export function findGazeTarget(
  x: number,
  y: number,
  root?: ElementFromPointSource,
): GazeTarget | null {
  const source: ElementFromPointSource | undefined =
    root ?? (typeof document !== "undefined" ? document : undefined);
  if (!source?.elementFromPoint) return null;

  const hit = source.elementFromPoint(x, y) as HTMLElement | null;
  if (!hit) return null;

  const element = hit.closest<HTMLElement>(GAZE_INTERACTIVE_SELECTOR);
  if (!element) return null;

  if (element.closest(`[${GAZE_IGNORE_ATTRIBUTE}]`)) return null;
  if (element.getAttribute("aria-disabled") === "true") return null;
  if (element.hasAttribute("disabled")) return null;

  return { element, label: labelForGazeTarget(element) };
}

export type BlinkGateOptions = {
  /** Blendshape score at which the eyes count as closed. */
  enterThreshold: number;
  /** Score at which they count as open again (hysteresis). */
  releaseThreshold: number;
  /** Shortest closed time that counts as deliberate, in ms. */
  minDurationMs: number;
  /** Longest accepted closure; beyond this the eye is resting, not selecting. */
  maxDurationMs: number;
  /** Minimum gap between two blink activations, in ms. */
  cooldownMs: number;
  /**
   * When set, the blink fires as soon as it has been held this long, instead of
   * firing on release. Eye mode uses this so a deliberate blink freezes and
   * activates the target at the moment the hold time is reached, and an
   * ordinary short blink never fires at all. `undefined` keeps the release
   * behaviour used elsewhere.
   */
  activateOnHoldMs?: number | null;
};

export const DEFAULT_BLINK_GATE: BlinkGateOptions = {
  enterThreshold: 0.55,
  releaseThreshold: 0.32,
  minDurationMs: 350,
  maxDurationMs: 1200,
  cooldownMs: 1200,
};

export type BlinkUpdate = {
  /** Eyes are currently closed, by hysteresis. */
  closed: boolean;
  /** Fired once, on release or on reaching the hold time. */
  intentional: boolean;
  /** How long the eyes have been closed, in ms. */
  heldMs: number;
  /** 0..1 fill toward the minimum deliberate-blink duration (or hold time). */
  progress: number;
};

/**
 * Distinguishes a deliberate blink from an ordinary one:
 *   - hysteresis on the blendshape score, so a partial blink cannot chatter
 *   - a minimum closed time (ordinary blinks are ~100-300 ms)
 *   - a maximum closed time (a resting or sleepy closure is ignored)
 *   - a cooldown after each activation, so one blink never fires twice
 *   - optionally firing on hold rather than on release, so selection happens
 *     as soon as the user has deliberately held their eyes closed
 */
export class BlinkGate {
  private closed = false;
  private closedAt: number | null = null;
  private lastActivation = Number.NEGATIVE_INFINITY;
  /** True once the current closure has already produced its activation. */
  private firedThisClosure = false;

  private options: BlinkGateOptions;
  constructor(options: Partial<BlinkGateOptions> = {}) {
    this.options = { ...DEFAULT_BLINK_GATE, ...options };
  }

  public configure(options: Partial<BlinkGateOptions>): void {
    this.options = { ...this.options, ...options };
  }

  public update(strength: number, now: number): BlinkUpdate {
    const {
      enterThreshold,
      releaseThreshold,
      minDurationMs,
      maxDurationMs,
      cooldownMs,
      activateOnHoldMs,
    } = this.options;

    if (!this.closed) {
      if (strength >= enterThreshold) {
        this.closed = true;
        this.closedAt = now;
        this.firedThisClosure = false;
      }
    } else if (strength <= releaseThreshold) {
      this.closed = false;
      const held = this.closedAt === null ? 0 : now - this.closedAt;
      this.closedAt = null;
      if (this.firedThisClosure) {
        this.firedThisClosure = false;
        return { closed: false, intentional: false, heldMs: held, progress: 0 };
      }
      const intentional =
        held >= minDurationMs && held <= maxDurationMs && now - this.lastActivation >= cooldownMs;
      if (intentional) this.lastActivation = now;
      return { closed: false, intentional, heldMs: held, progress: 0 };
    }

    const heldMs = this.closed && this.closedAt !== null ? now - this.closedAt : 0;

    // Hold-to-activate: fire exactly once, while the eyes are still closed.
    if (
      this.closed &&
      activateOnHoldMs &&
      activateOnHoldMs > 0 &&
      !this.firedThisClosure &&
      heldMs >= activateOnHoldMs &&
      heldMs <= maxDurationMs &&
      now - this.lastActivation >= cooldownMs
    ) {
      this.firedThisClosure = true;
      this.lastActivation = now;
      return { closed: true, intentional: true, heldMs, progress: 1 };
    }

    const target = activateOnHoldMs && activateOnHoldMs > 0 ? activateOnHoldMs : minDurationMs;
    return {
      closed: this.closed,
      intentional: false,
      heldMs,
      progress: Math.min(1, heldMs / target),
    };
  }

  /** True while the eyes are closed. A blink freezes the pointer. */
  public get isClosed(): boolean {
    return this.closed;
  }

  public reset(): void {
    this.closed = false;
    this.closedAt = null;
    this.firedThisClosure = false;
  }

  /** Wipe the cooldown as well as the closure, e.g. when the mode restarts. */
  public hardReset(): void {
    this.reset();
    this.lastActivation = Number.NEGATIVE_INFINITY;
  }
}

export type DwellUpdate = {
  /** Progress toward activation, 0..1. */
  progress: number;
  /** Fired once when the gaze has rested on one control long enough. */
  activate: boolean;
};

/**
 * Tracks how long the gaze has rested on one control.
 *
 * Eye mode only feeds a target while the gaze is Locked, so the timer can only
 * start after a fixation. When the gaze leaves the control the caller passes
 * null, which resets the fill and requires a new lock before the next dwell.
 * After an activation the same control stays disarmed until that happens, and a
 * cooldown is respected, so one look can never press twice.
 */
export class DwellStabilizer {
  private element: HTMLElement | null = null;
  private anchor: { x: number; y: number; start: number; key: number } | null = null;
  private keyCount = 0;
  private lastActivation = Number.NEGATIVE_INFINITY;
  /** The control pressed last; disarmed until the gaze leaves it. */
  private spent: HTMLElement | null = null;

  public update(
    element: HTMLElement | null,
    x: number,
    y: number,
    now: number,
    options: { radiusPx: number; dwellMs: number; cooldownMs?: number },
  ): DwellUpdate {
    if (!element) {
      // Looking away (or unlocking) re-arms the next dwell.
      this.reset();
      return { progress: 0, activate: false };
    }

    if (this.spent === element) {
      return { progress: 0, activate: false };
    }
    this.spent = null;

    const cooldown = options.cooldownMs ?? 0;
    if (now - this.lastActivation < cooldown) {
      this.element = element;
      this.anchor = null;
      return { progress: 0, activate: false };
    }

    if (this.element !== element || !this.anchor) {
      this.element = element;
      this.anchor = { x, y, start: now, key: ++this.keyCount };
      return { progress: 0, activate: false };
    }

    const drift = Math.hypot(x - this.anchor.x, y - this.anchor.y);
    if (drift > options.radiusPx) {
      this.anchor = { x, y, start: now, key: ++this.keyCount };
      return { progress: 0, activate: false };
    }

    const elapsed = now - this.anchor.start;
    const dwellMs = Math.max(200, options.dwellMs);
    if (elapsed >= dwellMs) {
      this.lastActivation = now;
      this.spent = element;
      this.element = null;
      this.anchor = null;
      return { progress: 1, activate: true };
    }

    return { progress: Math.min(1, elapsed / dwellMs), activate: false };
  }

  public reset(): void {
    this.element = null;
    this.anchor = null;
    this.spent = null;
  }
}
