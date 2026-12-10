import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, Compass, Sparkles, X } from "lucide-react";
import { useRouterState } from "@tanstack/react-router";
import { useAppState } from "@/lib/app-state";

export const GUIDE_OPEN_EVENT = "nirbandha:open-guide";

const SEEN_KEY = "nirbandha:guide-seen-v1";
const IDLE_MS = 25_000;

type Step = { target: string; title: string; body: string };

const STEPS: Step[] = [
  {
    target: '[data-tour="/dashboard"]',
    title: "Start on the dashboard",
    body: "Your fit score, profile readiness and saved roles sit here. The page always tells you the one next step.",
  },
  {
    target: '[data-tour="/jobs"]',
    title: "Read the Passport before you apply",
    body: "Every job shows what is met, what is not met and what nobody answered, with a source and a date.",
  },
  {
    target: '[data-tour="/applications"]',
    title: "Track every application",
    body: "See each stage, add private notes and confirm what an employer promised.",
  },
  {
    target: '[data-tour="/saved"]',
    title: "Keep roles to compare",
    body: "Save a role now and compare its access details before you spend time on an application.",
  },
  {
    target: '[data-tour="/resume-builder"]',
    title: "Build or match a resume",
    body: "Build an accessible resume, or import one and see which skills a job still needs.",
  },
  {
    target: '[data-tour="/employer"]',
    title: "Employers post and answer here",
    body: "An employer states accommodations, answers candidate questions and reviews applicants.",
  },
  {
    target: '[data-tour="accessibility"]',
    title: "Change text, colour and input",
    body: "Text size, contrast, hand gestures, eye gaze and voice control all live behind this button.",
  },
];

type Rect = { top: number; left: number; width: number; height: number };

export function OnboardingGuide() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { motion } = useAppState();
  const reduced = motion === "reduced";

  const [ask, setAsk] = useState(false);
  const [step, setStep] = useState<number | null>(null);
  const [rect, setRect] = useState<Rect | null>(null);
  const [nudge, setNudge] = useState(false);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const idleTimer = useRef<number | null>(null);

  /** Read the target box so the ring can follow the element. */
  const measure = useCallback((index: number) => {
    const target = STEPS[index]?.target;
    if (!target) return;
    const el = document.querySelector(target);
    if (!el) {
      setRect(null);
      return;
    }
    const r = el.getBoundingClientRect();
    setRect({ top: r.top, left: r.left, width: r.width, height: r.height });
  }, []);

  const start = useCallback(() => {
    setAsk(false);
    setNudge(false);
    setStep(0);
    try {
      localStorage.setItem(SEEN_KEY, "1");
    } catch {
      /* storage can be blocked; the tour still runs */
    }
  }, []);

  const close = useCallback(() => {
    setStep(null);
    setRect(null);
    setAsk(false);
    setNudge(false);
  }, []);

  // First visit: offer the tour after the page settles.
  useEffect(() => {
    let seen = "1";
    try {
      seen = localStorage.getItem(SEEN_KEY) ?? "";
    } catch {
      seen = "1";
    }
    if (seen) return;
    const timer = window.setTimeout(() => setAsk(true), 900);
    return () => window.clearTimeout(timer);
  }, []);

  // A header button can ask for the tour again at any time.
  useEffect(() => {
    const open = () => start();
    window.addEventListener(GUIDE_OPEN_EVENT, open);
    return () => window.removeEventListener(GUIDE_OPEN_EVENT, open);
  }, [start]);

  // Follow the target while the page scrolls or resizes.
  useEffect(() => {
    if (step === null) return;
    measure(step);
    const onMove = () => measure(step);
    window.addEventListener("scroll", onMove, true);
    window.addEventListener("resize", onMove);
    const id = window.setInterval(onMove, 500);
    return () => {
      window.removeEventListener("scroll", onMove, true);
      window.removeEventListener("resize", onMove);
      window.clearInterval(id);
    };
  }, [step, measure]);

  // Keep the card in view and reachable by keyboard.
  useEffect(() => {
    if (step !== null) cardRef.current?.focus();
  }, [step]);

  useEffect(() => {
    if (step === null && !ask) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step, ask, close]);

  // Idle help: show a small prompt when nobody has touched the page for a while.
  useEffect(() => {
    if (step !== null || ask) return;
    let shown = "";
    try {
      shown = sessionStorage.getItem("nirbandha:guide-nudged") ?? "";
    } catch {
      shown = "";
    }
    if (shown) return;

    const arm = () => {
      if (idleTimer.current) window.clearTimeout(idleTimer.current);
      setNudge(false);
      idleTimer.current = window.setTimeout(() => {
        setNudge(true);
        try {
          sessionStorage.setItem("nirbandha:guide-nudged", "1");
        } catch {
          /* ignore */
        }
      }, IDLE_MS);
    };

    arm();
    const events: (keyof WindowEventMap)[] = [
      "pointerdown",
      "pointermove",
      "keydown",
      "scroll",
      "touchstart",
    ];
    events.forEach((name) => window.addEventListener(name, arm, { passive: true }));
    return () => {
      if (idleTimer.current) window.clearTimeout(idleTimer.current);
      events.forEach((name) => window.removeEventListener(name, arm));
    };
  }, [step, ask, pathname]);

  const current = step === null ? null : STEPS[step];
  const last = step !== null && step >= STEPS.length - 1;
  const transition = reduced ? "none" : "all 180ms ease-out";

  return (
    <>
      {/* Spotlight ring */}
      {current && rect && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed z-[60] rounded-2xl border-4 border-[#7BD3C2] shadow-[0_0_0_9999px_rgba(20,24,23,0.22)]"
          style={{
            top: Math.max(rect.top - 6, 4),
            left: Math.max(rect.left - 6, 4),
            width: rect.width + 12,
            height: rect.height + 12,
            transition,
          }}
        />
      )}

      {/* Welcome card */}
      {ask && step === null && (
        <div
          ref={cardRef}
          tabIndex={-1}
          role="dialog"
          aria-labelledby="guide-ask-title"
          className="fixed bottom-5 right-4 z-[70] w-[min(22rem,calc(100vw-2rem))] rounded-2xl border border-[#191716]/20 bg-card p-5 shadow-[0_24px_60px_-24px_rgba(25,23,22,0.5)] outline-none"
          style={{ animation: reduced ? undefined : "nirbandha-rise 220ms ease-out" }}
        >
          <div className="flex items-start justify-between gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-[#191716]/15 bg-[#7BD3C2]/30 text-foreground">
              <Sparkles className="size-4" aria-hidden="true" />
            </span>
            <button
              type="button"
              onClick={close}
              aria-label="Close the guide"
              className="flex size-7 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
          <h2 id="guide-ask-title" className="mt-3 font-serif text-lg text-foreground">
            New here? Let me show you around
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-stone-600 dark:text-stone-400">
            A short tour of seven points. About 30 seconds. You can stop at any time.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={start}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#191716] bg-[#7BD3C2] px-4 py-2 text-xs font-semibold text-[#141817] shadow-[2px_2px_0px_#141817] transition-transform hover:-translate-y-0.5"
            >
              Start the tour
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={close}
              className="rounded-full px-3 py-2 text-xs font-semibold text-stone-600 underline hover:text-foreground dark:text-stone-400"
            >
              No thanks
            </button>
          </div>
        </div>
      )}

      {/* Tour card */}
      {current && (
        <div
          ref={cardRef}
          tabIndex={-1}
          role="dialog"
          aria-labelledby="guide-step-title"
          aria-live="polite"
          className="fixed bottom-5 left-1/2 z-[70] w-[min(26rem,calc(100vw-2rem))] -translate-x-1/2 rounded-2xl border border-[#191716]/20 bg-card p-5 shadow-[0_24px_60px_-24px_rgba(25,23,22,0.5)] outline-none"
          style={{ transition }}
        >
          <div className="flex items-center justify-between gap-3">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-stone-500">
              <Compass className="size-3.5" aria-hidden="true" />
              Step {step! + 1} of {STEPS.length}
            </p>
            <button
              type="button"
              onClick={close}
              aria-label="Close the guide"
              className="flex size-7 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
          <h2 id="guide-step-title" className="mt-2 font-serif text-xl text-foreground">
            {current.title}
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-stone-600 dark:text-stone-400">
            {current.body}
          </p>
          <div className="mt-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-1" aria-hidden="true">
              {STEPS.map((_, i) => (
                <span
                  key={i}
                  className={`h-1.5 rounded-full ${i === step ? "w-5 bg-[#7BD3C2]" : "w-1.5 bg-border"}`}
                  style={{ transition }}
                />
              ))}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={close}
                className="rounded-full px-2 py-1.5 text-xs font-semibold text-stone-600 underline hover:text-foreground dark:text-stone-400"
              >
                Skip
              </button>
              <button
                type="button"
                onClick={() => (last ? close() : setStep((s) => (s ?? 0) + 1))}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#191716] bg-[#7BD3C2] px-4 py-2 text-xs font-semibold text-[#141817] shadow-[2px_2px_0px_#141817] transition-transform hover:-translate-y-0.5"
              >
                {last ? "Finish" : "Next"}
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Idle nudge */}
      {nudge && step === null && !ask && (
        <button
          type="button"
          onClick={start}
          className="fixed bottom-5 right-4 z-[65] inline-flex items-center gap-2 rounded-full border border-[#191716]/20 bg-card px-4 py-2.5 text-xs font-semibold text-foreground shadow-[0_10px_30px_-12px_rgba(25,23,22,0.5)]"
          style={{
            animation: reduced ? undefined : "nirbandha-breathe 2.4s ease-in-out infinite",
          }}
        >
          <Sparkles className="size-4 text-[#3D8B6E]" aria-hidden="true" />
          Need help? Show me what to do
        </button>
      )}
    </>
  );
}
