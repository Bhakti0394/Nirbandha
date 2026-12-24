import { useEffect, useRef } from "react";

/**
 * Shared polling helper for the live employer loop.
 *
 * The app uses polling instead of server-sent events because the data layer
 * supports both SQLite (local file) and MongoDB Atlas, and a 5-second poll
 * works on both with no extra server infrastructure.
 *
 * Rules:
 * - Poll every 5 seconds, but only while the tab is visible.
 * - Refetch at once when the tab becomes visible or the window gets focus.
 * - Never run two requests at the same time.
 */
export function usePolling(
  task: () => unknown | Promise<unknown>,
  options: { enabled?: boolean; intervalMs?: number; runOnMount?: boolean } = {},
) {
  const { enabled = true, intervalMs = 5000, runOnMount = true } = options;
  const taskRef = useRef(task);
  taskRef.current = task;

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let running = false;

    const run = async () => {
      if (!active || running) return;
      running = true;
      try {
        await taskRef.current();
      } catch {
        // The next tick or focus event retries.
      } finally {
        running = false;
      }
    };

    const runIfVisible = () => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      void run();
    };

    if (runOnMount) void run();
    const timer = window.setInterval(runIfVisible, intervalMs);
    const onFocus = () => void run();
    const onVisibility = () => {
      if (document.visibilityState === "visible") void run();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [enabled, intervalMs, runOnMount]);
}
