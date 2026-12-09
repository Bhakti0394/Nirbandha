/**
 * Two-finger scrolling with light inertia.
 *
 * Touchscreen convention: dragging two fingers up moves the page down. The
 * scroll container is the real element under the pointer (a focused list, a
 * dialog, or the page scroller), never a synthetic page element.
 *
 * Inertia is deliberately short: on release the last velocity carries a little
 * further and stops in a few hundred milliseconds, so the content never runs
 * away from the user.
 */

export const SCROLL_GAIN = 1.4;
const INERTIA_DECAY_PER_16MS = 0.9;
const INERTIA_STOP_PX_PER_MS = 0.03;
const VELOCITY_SMOOTHING = 0.4;

/**
 * The nearest ancestor that actually scrolls at this screen point, or null.
 * Falls back to the document scroller only when nothing under the point
 * scrolls.
 */
export function findScrollableUnderPoint(
  x: number,
  y: number,
  root: Document | null = typeof document !== "undefined" ? document : null,
): HTMLElement | null {
  if (!root) return null;

  const hit = root.elementFromPoint?.(x, y) as HTMLElement | null;
  let node: HTMLElement | null = hit;
  while (node && node !== root.body) {
    if (isScrollable(node)) return node;
    node = node.parentElement;
  }
  return null;
}

export function isScrollable(element: HTMLElement): boolean {
  if (element.scrollHeight <= element.clientHeight + 2) return false;
  if (typeof window === "undefined") return true;
  const overflow = window.getComputedStyle(element).overflowY;
  return overflow === "auto" || overflow === "scroll" || overflow === "overlay";
}

/** Scrolls an element (or the page) by a pixel delta; positive scrolls down. */
export function scrollElementBy(
  container: HTMLElement | null,
  delta: number,
  pageFallback: HTMLElement | null = null,
): void {
  if (!Number.isFinite(delta) || delta === 0) return;
  const target = container ?? pageFallback;
  if (!target) return;
  if (typeof target.scrollBy === "function") {
    target.scrollBy({ top: delta, behavior: "instant" });
  } else {
    target.scrollTop += delta;
  }
}

export class ScrollInertia {
  private velocity = 0; // px per ms
  private lastTs = 0;
  private lastDelta = 0;
  private released = false;

  public reset(): void {
    this.velocity = 0;
    this.lastTs = 0;
    this.lastDelta = 0;
    this.released = false;
  }

  /** Call every frame while the two-finger pose moves; returns px to scroll. */
  public push(deltaPx: number, now: number): number {
    if (this.lastTs > 0 && now > this.lastTs) {
      const dt = Math.max(1, now - this.lastTs);
      const instantVelocity = deltaPx / dt;
      this.velocity =
        this.velocity * (1 - VELOCITY_SMOOTHING) + instantVelocity * VELOCITY_SMOOTHING;
    }
    this.lastTs = now;
    this.lastDelta = deltaPx;
    this.released = false;
    return deltaPx;
  }

  /** Pose ended: keep the current velocity for the inertial glide. */
  public release(): void {
    this.released = true;
  }

  public get isGliding(): boolean {
    return this.released && Math.abs(this.velocity) >= INERTIA_STOP_PX_PER_MS;
  }

  /**
   * One animation frame of inertia. Returns the px delta for this frame and
   * decays the velocity; call only while `isGliding`.
   */
  public step(now: number): number {
    if (!this.isGliding) {
      this.velocity = 0;
      return 0;
    }
    const dt = this.lastTs > 0 ? Math.min(64, Math.max(1, now - this.lastTs)) : 16;
    this.lastTs = now;
    const delta = this.velocity * dt;
    this.velocity *= Math.pow(INERTIA_DECAY_PER_16MS, dt / 16);
    if (Math.abs(this.velocity) < INERTIA_STOP_PX_PER_MS) {
      this.velocity = 0;
      this.released = false;
    }
    return delta;
  }

  public get lastPushed(): number {
    return this.lastDelta;
  }
}
