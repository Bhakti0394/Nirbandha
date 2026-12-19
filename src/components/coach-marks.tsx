import { useCallback, useEffect, useState } from "react";
import { X } from "lucide-react";
import { FIRST_RUN_KEYS, readFlag, writeFlag } from "@/lib/first-run";

type Step = "strip" | "ask";

type Rect = { top: number; left: number; width: number; height: number };

const COPY: Record<Step, { title: string; body: string; button: string }> = {
  strip: {
    title: "Read the need labels",
    body: "Teal with a tick is confirmed, amber with a question mark is unknown, red with a cross is not met.",
    button: "Next",
  },
  ask: {
    title: "Ask when a need is unknown",
    body: "Use Ask employer to ask about any need the job has not answered yet.",
    button: "Got it",
  },
};

/**
 * One-time coach marks for a new visitor on /jobs.
 *
 * Mark 1 points at the colour bar on the first job card. Mark 2 points at the
 * first "Ask employer" button. They are plain dialogs with buttons: keyboard
 * accessible, Escape closes them, focus is never trapped, and a dismissed mark
 * never comes back on this device.
 */
export function CoachMarks() {
  const [step, setStep] = useState<Step | null>(null);
  const [rect, setRect] = useState<Rect | null>(null);

  const findTarget = useCallback((which: Step): HTMLElement | null => {
    if (which === "strip") {
      const card = document.querySelector<HTMLElement>('[data-job-card="true"]');
      return (
        card?.querySelector<HTMLElement>('[data-passport-strip="true"]') ??
        card?.querySelector<HTMLElement>("[data-job-card]") ??
        null
      );
    }
    return document.querySelector<HTMLElement>('[data-job-card="true"] [data-ask-employer="true"]');
  }, []);

  // Pick the first mark that is not dismissed and whose target is on screen.
  useEffect(() => {
    let cancelled = false;
    const pick = () => {
      if (cancelled) return;
      if (!readFlag(FIRST_RUN_KEYS.coachStrip) && findTarget("strip")) {
        setStep((current) => current ?? "strip");
        return;
      }
      if (!readFlag(FIRST_RUN_KEYS.coachAsk) && findTarget("ask")) {
        setStep((current) => current ?? "ask");
      }
    };
    pick();
    const timer = window.setTimeout(pick, 600);
    const timer2 = window.setTimeout(pick, 1500);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      window.clearTimeout(timer2);
    };
  }, [findTarget]);

  // Follow the target while the page scrolls or resizes.
  useEffect(() => {
    if (!step) {
      setRect(null);
      return;
    }
    const measure = () => {
      const el = findTarget(step);
      if (!el) {
        setRect(null);
        return;
      }
      const r = el.getBoundingClientRect();
      setRect({ top: r.top, left: r.left, width: r.width, height: r.height });
    };
    measure();
    window.addEventListener("scroll", measure, true);
    window.addEventListener("resize", measure);
    const id = window.setInterval(measure, 400);
    return () => {
      window.removeEventListener("scroll", measure, true);
      window.removeEventListener("resize", measure);
      window.clearInterval(id);
    };
  }, [step, findTarget]);

  const dismiss = useCallback(() => {
    if (!step) return;
    writeFlag(step === "strip" ? FIRST_RUN_KEYS.coachStrip : FIRST_RUN_KEYS.coachAsk);
    if (step === "strip" && !readFlag(FIRST_RUN_KEYS.coachAsk) && findTarget("ask")) {
      setStep("ask");
      return;
    }
    setStep(null);
  }, [step, findTarget]);

  // Escape closes the current mark, as long as no other dialog is open.
  useEffect(() => {
    if (!step) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      const openDialogs = document.querySelectorAll('[role="dialog"][data-state="open"]');
      if (openDialogs.length > 0) return;
      dismiss();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step, dismiss]);

  if (!step) return null;
  const copy = COPY[step];
  const width = typeof window === "undefined" ? 320 : Math.min(320, window.innerWidth - 24);
  const left =
    rect && typeof window !== "undefined"
      ? Math.max(12, Math.min(rect.left, window.innerWidth - width - 12))
      : 12;
  const top = rect ? Math.min(rect.top + rect.height + 12, window.innerHeight - 190) : 120;

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-labelledby="coach-mark-title"
      aria-describedby="coach-mark-body"
      data-coach-mark={step}
      className="fixed z-[65] rounded-2xl border border-border bg-card p-4 shadow-[0_18px_50px_-20px_rgba(20,35,31,0.45)] nb-fade-up"
      style={{ top: Math.max(12, top), left, width }}
    >
      <div className="flex items-start justify-between gap-[8px]">
        <h2 id="coach-mark-title" className="font-serif text-lg text-foreground">
          {copy.title}
        </h2>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Close this tip"
          className="inline-flex h-[48px] w-[48px] shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X aria-hidden="true" className="size-4" strokeWidth={1.8} />
        </button>
      </div>
      <p id="coach-mark-body" className="mt-1 text-base text-foreground">
        {copy.body}
      </p>
      <div className="mt-3 flex justify-end">
        <button
          type="button"
          onClick={dismiss}
          className="nb-btn-primary inline-flex min-h-[48px] items-center justify-center rounded-full px-5 text-base font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {copy.button}
        </button>
      </div>
    </div>
  );
}
