import { useEffect, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  Hand,
  Keyboard,
  Mic,
  MousePointer2,
  ShieldCheck,
} from "lucide-react";
import { prefersReducedMotion } from "@/lib/motion";

type ModeId = "hand" | "eye" | "voice" | "keyboard";

const MODES: {
  id: ModeId;
  label: string;
  icon: typeof Hand;
  title: string;
  body: string;
  steps: string[];
}[] = [
  {
    id: "hand",
    label: "Hand",
    icon: Hand,
    title: "Point with one finger",
    body: "Your webcam follows your finger. A ring shows the button it will press. Hold still to click. Make a fist to pause.",
    steps: [
      "Raise one finger to the camera",
      "Move the ring to a button",
      "Hold still until it clicks",
    ],
  },
  {
    id: "eye",
    label: "Eye",
    icon: Eye,
    title: "Look where you want to go",
    body: "Nirbandha follows your gaze. Rest your eyes on a control and hold for a moment. No blink needed, no head strap.",
    steps: ["Run the 5-point calibration", "Look at a control", "Hold your gaze to select"],
  },
  {
    id: "voice",
    label: "Voice",
    icon: Mic,
    title: "Say what you want",
    body: 'Say "Hey Janvi" to wake the assistant. Then say a command, such as "open jobs", "read the passport" or "click Save".',
    steps: ['Say "Hey Janvi"', "Speak one short command", "Nirbandha reads the answer back"],
  },
  {
    id: "keyboard",
    label: "Keyboard",
    icon: Keyboard,
    title: "Every control, from the keyboard",
    body: "Tab moves the focus ring. Enter and Space press. Alt + H opens the hands-free menu from any page. A switch device that acts as a keyboard uses the same path.",
    steps: [
      "Press Tab to move the focus ring",
      "Press Enter to choose",
      "Press Alt + H for the menu",
    ],
  },
];

const ORDER: ModeId[] = ["hand", "eye", "voice", "keyboard"];

function DemoRows() {
  return (
    <ul className="space-y-2">
      {["Search jobs", "Read the passport", "Save this role"].map((label) => (
        <li
          key={label}
          className="flex items-center justify-between rounded-xl border border-border bg-card px-3 py-2.5 text-xs font-medium text-foreground"
        >
          {label}
          <span className="size-1.5 rounded-full bg-stone-300" />
        </li>
      ))}
    </ul>
  );
}

function HandDemo() {
  return (
    <div className="relative">
      <DemoRows />
      <span
        aria-hidden="true"
        className="nb-target pointer-events-none absolute left-1/2 top-1.5 z-10 flex size-11 -translate-x-1/2 items-center justify-center rounded-full border-2 border-[#7BD3C2] bg-[#7BD3C2]/20"
        style={{ boxShadow: "0 0 0 6px rgb(123 211 194 / 0.24)" }}
      >
        <MousePointer2 className="size-4 text-[#191716] dark:text-white" />
      </span>
    </div>
  );
}

function EyeDemo() {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-border bg-background p-3">
      <div className="absolute inset-0 overflow-hidden" aria-hidden="true">
        <div className="nb-eye-scan h-full w-1/2 bg-gradient-to-r from-transparent via-[#7BD3C2]/40 to-transparent" />
      </div>
      <div className="relative">
        <DemoRows />
      </div>
      <span
        aria-hidden="true"
        className="nb-pulse absolute left-6 top-4 size-3 rounded-full bg-[#7BD3C2] ring-2 ring-white dark:ring-stone-900"
      />
    </div>
  );
}

function VoiceDemo() {
  const bars = [0, 1, 2, 3, 4, 5, 6];
  return (
    <div className="space-y-3">
      <div className="flex h-20 items-center justify-center gap-1.5 rounded-2xl border border-border bg-background">
        {bars.map((bar) => (
          <span
            key={bar}
            aria-hidden="true"
            className="nb-wave-bar w-1.5 rounded-full bg-[#7BD3C2]"
            style={{ height: `${18 + (bar % 3) * 12}px`, animationDelay: `${bar * 90}ms` }}
          />
        ))}
      </div>
      <div className="rounded-xl border border-border bg-card px-3 py-2.5">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">Heard</p>
        <p className="mt-0.5 text-xs font-medium text-foreground">
          “Open jobs” → <span className="text-[#3D8B6E]">Jobs page</span>
        </p>
      </div>
      <p className="text-[11px] text-muted-foreground">
        <CheckCircle2 className="mr-1 inline size-3 text-[#3D8B6E]" aria-hidden="true" />
        Spoken answers: “3 roles found. First is Data Analyst at Infosys.”
      </p>
    </div>
  );
}

function KeyboardDemo() {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-center gap-2">
        <kbd className="nb-key rounded-lg border border-border bg-card px-3 py-2 text-xs font-semibold text-foreground shadow-sm">
          Alt
        </kbd>
        <span className="text-xs text-muted-foreground">+</span>
        <kbd className="nb-key rounded-lg border border-border bg-card px-3 py-2 text-xs font-semibold text-foreground shadow-sm">
          H
        </kbd>
      </div>
      <div className="rounded-xl border-2 border-[#7BD3C2] bg-card px-3 py-2.5 text-xs font-semibold text-foreground shadow-[0_0_0_4px_rgb(123_211_194/0.25)]">
        Hands-free menu — focus ring visible
      </div>
      <p className="text-[11px] text-muted-foreground">
        Tab, Shift + Tab, Enter, Space and Escape work on every control.
      </p>
    </div>
  );
}

function Demo({ mode }: { mode: ModeId }) {
  if (mode === "hand") return <HandDemo />;
  if (mode === "eye") return <EyeDemo />;
  if (mode === "voice") return <VoiceDemo />;
  return <KeyboardDemo />;
}

/**
 * Interactive showcase of the four input modes. It cycles on its own, stops
 * when the user touches it, and stays still with reduced motion. Presentation
 * only: the real modes live in the hands-free menu.
 */
export function HandsFreeShowcase() {
  const [mode, setMode] = useState<ModeId>("hand");
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused || prefersReducedMotion()) return;
    const timer = window.setInterval(() => {
      setMode((current) => ORDER[(ORDER.indexOf(current) + 1) % ORDER.length]!);
    }, 6000);
    return () => window.clearInterval(timer);
  }, [paused, mode]);

  const active = MODES.find((item) => item.id === mode) ?? MODES[0]!;

  const openMenu = () => {
    window.dispatchEvent(new Event("ableo:hands-free-open-settings"));
  };

  return (
    <section
      aria-labelledby="hands-free-heading"
      className="mx-auto max-w-7xl px-5 py-16 sm:px-8 sm:py-20"
    >
      <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">
            Hands-free by design
          </span>
          <h2
            id="hands-free-heading"
            className="mt-4 font-serif text-3xl font-normal leading-tight text-foreground sm:text-4xl"
          >
            Four ways in. No mouse needed.
          </h2>
          <p className="mt-4 text-base leading-relaxed text-stone-600 sm:text-lg dark:text-stone-400">
            Pick the input that fits your body today. Hand, eye, voice and keyboard all reach the
            same controls.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 self-start rounded-full border border-border bg-card px-3 py-1.5 text-[11px] font-medium text-muted-foreground lg:self-end">
          <ShieldCheck className="size-3.5 text-[#3D8B6E]" aria-hidden="true" />
          Camera and microphone stay on your device
        </span>
      </div>

      <div
        className="mt-10 grid gap-5 lg:grid-cols-[1.15fr_0.85fr]"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onFocusCapture={() => setPaused(true)}
        onBlurCapture={() => setPaused(false)}
      >
        <div className="rounded-[1.5rem] border border-border bg-[#F7F3EC] p-5 dark:bg-card sm:p-7">
          <div role="tablist" aria-label="Input mode" className="flex flex-wrap gap-2">
            {MODES.map((item) => {
              const selected = item.id === mode;
              return (
                <button
                  key={item.id}
                  role="tab"
                  type="button"
                  id={`mode-tab-${item.id}`}
                  aria-selected={selected}
                  aria-controls={`mode-panel-${item.id}`}
                  onClick={() => setMode(item.id)}
                  className={`inline-flex min-h-10 items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold transition-all sm:text-sm ${
                    selected
                      ? "border-[#191716] bg-[#7BD3C2] text-[#141817] shadow-[2px_2px_0px_#191716]"
                      : "border-border bg-card text-foreground hover:-translate-y-0.5 hover:border-[#191716]/40"
                  }`}
                >
                  <item.icon className="size-4" aria-hidden="true" />
                  {item.label}
                </button>
              );
            })}
          </div>

          <div
            role="tabpanel"
            id={`mode-panel-${active.id}`}
            aria-labelledby={`mode-tab-${active.id}`}
            className="mt-6 min-h-[15rem]"
          >
            <h3 className="font-serif text-2xl font-normal text-foreground">{active.title}</h3>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-stone-600 dark:text-stone-400">
              {active.body}
            </p>
            <ol className="mt-5 space-y-2">
              {active.steps.map((step, index) => (
                <li key={step} className="flex items-start gap-3 text-sm text-foreground">
                  <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border border-[#191716]/20 bg-card text-[10px] font-bold">
                    {index + 1}
                  </span>
                  {step}
                </li>
              ))}
            </ol>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={openMenu}
                className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[#191716] bg-[#7BD3C2] px-5 py-2.5 text-sm font-semibold text-[#141817] shadow-[2px_2px_0px_#191716] transition-all hover:-translate-y-0.5 hover:bg-[#6ec2b1] active:translate-y-0"
              >
                Open hands-free menu
                <ArrowRight className="size-4" aria-hidden="true" />
              </button>
              <span className="text-xs text-stone-500">
                or press{" "}
                <kbd className="rounded border border-border bg-card px-1.5 py-0.5 font-sans text-[10px] font-semibold">
                  Alt + H
                </kbd>
              </span>
            </div>
          </div>
        </div>

        <div className="relative flex flex-col overflow-hidden rounded-[1.5rem] border border-border bg-card p-5 shadow-[0_24px_60px_-38px_rgba(25,23,22,0.5)] sm:p-6">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-16 -top-16 size-44 rounded-full bg-[#7BD3C2]/20 blur-2xl"
          />
          <p className="relative text-[11px] font-semibold uppercase tracking-[0.14em] text-stone-500">
            Live demo
          </p>
          <div className="relative mt-4 min-h-[12rem] flex-1">
            <Demo mode={mode} />
          </div>
          <p className="relative mt-auto border-t border-border/60 pt-3 text-[11px] text-muted-foreground">
            Demo only. Turn a mode on to use it on real pages.
          </p>
        </div>
      </div>
    </section>
  );
}
