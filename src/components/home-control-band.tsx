import type { CSSProperties } from "react";
import { Eye, Hand, Mic } from "lucide-react";
import { useAppState, type HandsFreeInputs } from "@/lib/app-state";
import { cn } from "@/lib/utils";

type ModeKey = keyof HandsFreeInputs;

const MODES: {
  key: ModeKey;
  name: string;
  cta: string;
  description: string;
  note: string;
  Icon: typeof Hand;
}[] = [
  {
    key: "gesture",
    name: "Hand",
    cta: "Try hand control",
    description: "Point with one finger. Hold to click. Two fingers to scroll.",
    note: "Camera, on your device",
    Icon: Hand,
  },
  {
    key: "eye",
    name: "Eye",
    cta: "Try eye control",
    description: "Look at a button and hold your gaze to click.",
    note: "Camera, on your device",
    Icon: Eye,
  },
  {
    key: "voice",
    name: "Voice",
    cta: "Try voice control",
    description: 'Say "Hey Janvi", then a command like "open job".',
    note: "Browser speech service",
    Icon: Mic,
  },
];

/**
 * "No mouse? No problem." Each card turns on one existing hands-free input
 * through the same app-state toggles the Ally drawer uses. One mode runs at a
 * time: picking another turns the first off (applyInputExclusivity).
 */
export function HomeControlBand() {
  const { handsFreeEnabled, setHandsFreeEnabled, handsFreeInputs, setHandsFreeInput } =
    useAppState();

  const toggleMode = (key: ModeKey) => {
    const on = handsFreeEnabled && handsFreeInputs[key];
    if (on) {
      setHandsFreeInput(key, false);
      return;
    }
    if (!handsFreeEnabled) setHandsFreeEnabled(true);
    setHandsFreeInput(key, true);
  };

  return (
    <section
      aria-labelledby="home-band-heading"
      data-home-band="true"
      data-home-dark="true"
      className="relative mx-3 mt-14 overflow-hidden rounded-[32px] bg-[var(--home-band-bg)] px-5 py-12 text-[color:var(--home-band-fg)] sm:mx-6 sm:px-10 sm:py-14 md:mt-20 lg:rounded-[48px] lg:px-16 lg:pb-[72px] lg:pt-[76px]"
    >
      <div
        aria-hidden="true"
        data-home-gradient="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            "radial-gradient(640px 420px at 50% 0, color-mix(in oklab, var(--home-hero-glow) 35%, transparent), transparent 70%)",
        }}
      />
      <div className="relative mx-auto max-w-[820px] text-center">
        <p className="text-[13px] font-bold uppercase tracking-[0.16em] text-[color:var(--home-band-accent)]">
          Control it your way
        </p>
        <h2
          id="home-band-heading"
          className="mt-3 font-display text-[clamp(2.25rem,6vw,4.25rem)] font-semibold leading-[1.02] tracking-[-0.02em]"
        >
          No mouse?{" "}
          <em className="font-medium text-[color:var(--home-band-accent)]">No problem.</em>
        </h2>
        <p className="mx-auto mt-3.5 max-w-[640px] text-base leading-[1.55] text-[color:var(--home-band-muted)] sm:text-lg lg:text-xl">
          Use your hand, your eyes or your voice to move through Nirbandha. Pick one. One mode runs
          at a time.
        </p>
      </div>

      <div className="relative mt-9 grid gap-6 md:grid-cols-2 lg:mt-12 lg:grid-cols-3">
        {MODES.map(({ key, name, cta, description, note, Icon }) => {
          const on = handsFreeEnabled && handsFreeInputs[key];
          return (
            <article
              key={key}
              data-mode-card={key}
              className="flex flex-col items-center rounded-t-[999px] rounded-b-[32px] border border-[color:var(--home-band-card-border)] bg-[var(--home-band-card)] px-6 pb-7 pt-10 text-center text-[color:var(--home-band-fg)] sm:px-7 lg:px-7"
            >
              <div
                className="home-ring flex size-28 items-center justify-center rounded-full md:size-[132px] lg:size-[150px]"
                style={
                  {
                    "--home-ring-fill": "var(--home-band-accent)",
                    "--home-ring-track": "var(--home-band-track)",
                    "--home-ring-value": "72%",
                  } as CSSProperties
                }
                aria-hidden="true"
              >
                <span className="flex size-[80%] items-center justify-center rounded-full bg-[var(--home-band-card)]">
                  <Icon className="size-12 text-[color:var(--home-band-accent)] lg:size-[58px]" />
                </span>
              </div>

              <h3 className="mt-5 font-display text-2xl font-semibold lg:text-[34px]">{name}</h3>
              <p className="mt-2 min-h-12 text-base leading-[1.5] text-[color:var(--home-band-muted)]">
                {description}
              </p>
              <p className="mt-2 text-[13px] text-[color:var(--home-band-soft)]">{note}</p>

              <p
                data-mode-status={key}
                aria-live="polite"
                className={cn(
                  "mt-4 inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-bold uppercase tracking-[0.12em]",
                  on
                    ? "border-[color:var(--home-band-accent)] bg-[var(--home-band-accent)] text-[color:var(--home-band-accent-fg)]"
                    : "border-[color:var(--home-band-card-border)] bg-[var(--home-band-bg)] text-[color:var(--home-band-soft)]",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "size-2 rounded-full",
                    on ? "bg-[var(--home-band-accent-fg)]" : "bg-[var(--home-band-soft)]",
                  )}
                />
                {on ? "On" : "Off"}
              </p>

              <button
                type="button"
                onClick={() => toggleMode(key)}
                aria-pressed={on}
                data-mode-button={key}
                className="mt-5 inline-flex min-h-[52px] items-center justify-center rounded-full bg-[var(--home-band-accent)] px-7 text-base font-bold text-[color:var(--home-band-accent-fg)] transition-transform hover:-translate-y-0.5"
              >
                {on ? `Turn off ${name.toLowerCase()} control` : cta}
              </button>
            </article>
          );
        })}
      </div>

      <p className="relative mt-8 text-center text-sm text-[color:var(--home-band-soft)]">
        Camera video is processed on your device and never uploaded.
      </p>
    </section>
  );
}
