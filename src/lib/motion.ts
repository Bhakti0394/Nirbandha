/** True when the user or the app asks for reduced motion. */
export function prefersReducedMotion() {
  if (typeof window === "undefined") return false;
  if (document.documentElement.getAttribute("data-motion") === "reduced") return true;
  if (document.documentElement.getAttribute("data-reduced-distraction") === "true") return true;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
