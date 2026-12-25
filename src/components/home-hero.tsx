import { useEffect, useState, type CSSProperties } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Camera, Captions, Keyboard, Lock, ShieldCheck, VolumeX } from "lucide-react";

/** "Good morning", "Good afternoon" or "Good evening" for the real local time. */
export function greetingFor(date: Date): string {
  const hour = date.getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

/** The first name to show in the greeting. Empty when signed out. */
export function greetingName(fullName: string | undefined, email: string | undefined): string {
  const name = (fullName || "").trim().split(/\s+/)[0];
  if (name) return name;
  const local = (email || "").split("@")[0];
  return local || "";
}

const TRUST_LINES = [
  { Icon: Camera, label: "Camera stays on your device" },
  { Icon: Lock, label: "Your needs stay private" },
  { Icon: ShieldCheck, label: 'Nothing is called "verified"' },
] as const;

const SAMPLE_NEEDS = [
  {
    key: "captions",
    Icon: Captions,
    label: "Captioned meetings",
    note: "Employer statement · 14 Dec",
    state: "met",
  },
  {
    key: "keyboard",
    Icon: Keyboard,
    label: "Keyboard-friendly application",
    note: "Employer answered · today",
    state: "met",
  },
  {
    key: "quiet",
    Icon: VolumeX,
    label: "Quiet workspace",
    note: "Not stated yet",
    state: "unknown",
  },
] as const;

/**
 * The hero: the logo's arch ("doorway") as the main motif, the headline, and
 * one sample Passport card on the arch. The arch visual is decorative and
 * labelled Sample; the floating chips are static example copy, aria-hidden.
 */
export function HomeHero({ name, onSetNeeds }: { name: string; onSetNeeds: () => void }) {
  const [greeting, setGreeting] = useState(() => greetingFor(new Date()));

  useEffect(() => {
    setGreeting(greetingFor(new Date()));
    const timer = window.setInterval(() => setGreeting(greetingFor(new Date())), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <section
      data-home-hero="true"
      data-home-dark="true"
      aria-labelledby="home-hero-heading"
      className="relative mx-3 mt-2 overflow-hidden rounded-[32px] bg-[var(--home-hero-bg)] px-5 pb-10 pt-9 text-[color:var(--home-hero-fg)] sm:mx-6 sm:px-10 sm:pb-12 sm:pt-12 lg:min-h-[760px] lg:rounded-[48px] lg:px-[72px] lg:pb-[80px] lg:pt-[72px]"
    >
      <div
        aria-hidden="true"
        data-home-gradient="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            "radial-gradient(700px 520px at 78% 40%, color-mix(in oklab, var(--home-hero-glow) 42%, transparent), transparent 70%), radial-gradient(500px 360px at 8% 100%, color-mix(in oklab, var(--home-hero-warm) 16%, transparent), transparent 70%)",
        }}
      />
      <svg
        aria-hidden="true"
        viewBox="0 0 900 900"
        fill="none"
        className="pointer-events-none absolute -right-[260px] -top-[180px] size-[900px] max-w-none"
      >
        <circle cx="450" cy="450" r="440" stroke="var(--home-hero-ring)" strokeWidth="1.5" />
        <circle cx="450" cy="450" r="350" stroke="var(--home-hero-ring)" strokeWidth="1.5" />
        <circle cx="450" cy="450" r="260" stroke="var(--home-hero-ring)" strokeWidth="1.5" />
      </svg>

      <div className="relative grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,580px)] lg:gap-10">
        <div className="min-w-0">
          <p className="inline-flex items-center gap-2.5 rounded-full border border-[color:var(--home-hero-pill-border)] bg-[var(--home-hero-pill-bg)] px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--home-hero-soft)] sm:text-[13px]">
            <span
              aria-hidden="true"
              className="size-2.5 shrink-0 rounded-full bg-[var(--home-hero-warm)]"
            />
            Work, without barriers
          </p>

          <p
            data-home-greeting="true"
            className="mt-4 text-base font-semibold text-[color:var(--home-hero-accent)] sm:mt-5 sm:text-[17px]"
          >
            {greeting}
            {name ? `, ${name}` : ""}
          </p>

          <h1
            id="home-hero-heading"
            className="mt-2 font-display text-[clamp(3.5rem,8.6vw,6.5rem)] font-semibold leading-[0.96] tracking-[-0.035em]"
          >
            Know before
            <br />
            you <em className="font-medium text-[color:var(--home-hero-accent)]">apply.</em>
          </h1>

          <p className="mt-4 max-w-[560px] text-[17px] leading-[1.55] text-[color:var(--home-hero-muted)] sm:mt-5 sm:text-[19px] lg:text-[21px]">
            Every job shows which of your access needs it meets, who said so, and when. Nothing is
            guessed. Ask the employer, and the answer is public.
          </p>

          <div className="mt-7 flex flex-wrap gap-3.5 sm:mt-8">
            <Link
              to="/jobs"
              search={{ q: "" }}
              data-home-cta="jobs"
              className="inline-flex min-h-[64px] items-center justify-center gap-3 rounded-full bg-[var(--home-hero-accent)] px-7 text-[17px] font-bold text-[color:var(--home-hero-accent-fg)] transition-transform hover:-translate-y-0.5 lg:min-h-[68px] lg:px-9 lg:text-[19px]"
            >
              Find accessible jobs
              <ArrowRight aria-hidden="true" className="size-5" strokeWidth={2.4} />
            </Link>
            <button
              type="button"
              onClick={onSetNeeds}
              data-home-cta="needs"
              className="inline-flex min-h-[64px] items-center justify-center rounded-full border-[1.5px] border-[color:var(--home-hero-outline)] px-6 text-[17px] font-semibold text-[color:var(--home-hero-fg)] transition-colors hover:bg-[var(--home-hero-pill-bg)] lg:min-h-[68px] lg:px-8 lg:text-[18px]"
            >
              Set my access needs
            </button>
          </div>

          <ul className="mt-7 flex flex-wrap gap-x-6 gap-y-3 text-[13px] text-[color:var(--home-hero-soft)] sm:text-sm">
            {TRUST_LINES.map(({ Icon, label }) => (
              <li key={label} className="inline-flex items-center gap-2">
                <Icon
                  aria-hidden="true"
                  className="size-5 shrink-0 text-[color:var(--home-hero-accent)]"
                />
                {label}
              </li>
            ))}
          </ul>
        </div>

        <div
          aria-hidden="true"
          data-home-visual="true"
          data-sample-visual="true"
          className="relative mx-auto aspect-[580/680] w-[80%] max-w-[580px] lg:w-full"
        >
          {/* Outer arch */}
          <div
            data-home-gradient="true"
            className="home-arch absolute left-[5%] top-0 h-full w-[90%]"
            style={{
              backgroundImage:
                "linear-gradient(180deg, var(--home-arch-from) 0%, var(--home-arch-mid) 55%, var(--home-arch-to) 100%)",
              backgroundColor: "var(--home-arch-mid)",
              boxShadow: "0 40px 90px var(--home-arch-shadow)",
            }}
          />
          <div className="home-arch home-arch-inner absolute inset-x-[11%] top-[5%] h-[95%]" />
          <div className="home-arch home-arch-inner home-arch-inner-2 absolute inset-x-[16.5%] top-[10%] h-[90%]" />
          <span className="absolute left-[48.5%] top-[9%] size-4 -translate-x-1/2 rounded-full bg-[var(--home-hero-warm)] shadow-[0_0_0_6px_color-mix(in_oklab,var(--home-hero-warm)_30%,transparent),0_0_24px_var(--home-hero-warm)] lg:size-[22px]" />

          {/* Sample Passport card */}
          <div className="absolute left-[13%] top-[22%] w-[74%] -rotate-[2.5deg] rounded-[18px] bg-[var(--home-card-bg)] p-[5%] text-[color:var(--home-card-fg)] shadow-[0_28px_60px_var(--home-arch-shadow)] lg:rounded-[30px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[8px] font-semibold uppercase leading-tight tracking-[0.14em] text-[color:var(--home-card-label)] sm:text-[10px] md:text-[11px]">
                Accessibility Passport
              </span>
              <span className="shrink-0 rounded-full border border-[color:var(--home-card-border)] px-2 py-0.5 text-[9px] font-semibold text-[color:var(--home-card-muted)] md:text-[12px]">
                Sample
              </span>
            </div>

            <div className="mt-[4%] flex items-center gap-3 md:gap-3.5">
              <span
                className="home-ring flex size-12 shrink-0 items-center justify-center rounded-full sm:size-16 md:size-[84px]"
                style={
                  {
                    "--home-ring-fill": "var(--home-card-label)",
                    "--home-ring-track": "var(--home-card-track)",
                    "--home-ring-value": "60%",
                  } as CSSProperties
                }
              >
                <span className="flex size-[80%] flex-col items-center justify-center rounded-full bg-[var(--home-card-bg)]">
                  <strong className="text-[13px] leading-none md:text-[22px]">3/5</strong>
                  <span className="text-[8px] text-[color:var(--home-card-muted)] md:text-[11px]">
                    confirmed
                  </span>
                </span>
              </span>
              <div className="min-w-0">
                <div className="font-display text-[15px] font-semibold leading-tight sm:text-lg md:text-[25px]">
                  UI/UX Designer
                </div>
                <div className="mt-1 text-[10px] text-[color:var(--home-card-muted)] md:text-[14px]">
                  Pixelmint Design · Hybrid
                </div>
                <div className="mt-1 text-[10px] font-semibold text-[color:var(--home-wait-fg)] md:text-[14px]">
                  3 confirmed · 2 unknown
                </div>
              </div>
            </div>

            <ul className="mt-[4%] flex flex-col gap-1.5 md:gap-2">
              {SAMPLE_NEEDS.map(({ key, Icon, label, note, state }) => {
                const met = state === "met";
                return (
                  <li
                    key={key}
                    className={`flex items-center gap-2 rounded-[10px] border px-2 py-1.5 md:gap-3 md:rounded-[16px] md:px-3.5 md:py-2.5 ${
                      met
                        ? "border-[color:var(--home-ok-border)] bg-[var(--home-ok-bg)] text-[color:var(--home-ok-fg)]"
                        : "border-[color:var(--home-wait-border)] bg-[var(--home-wait-bg)] text-[color:var(--home-wait-fg)]"
                    }`}
                  >
                    <Icon aria-hidden="true" className="size-3.5 shrink-0 md:size-[22px]" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[10px] font-semibold md:text-[15px]">
                        {label}
                      </span>
                      <span className="block truncate text-[8px] text-[color:var(--home-card-muted)] md:text-[12px]">
                        {note}
                      </span>
                    </span>
                    {met ? (
                      <span className="shrink-0 text-[9px] font-bold md:text-[12px]">Met</span>
                    ) : (
                      <span className="shrink-0 rounded-full bg-[var(--home-ink)] px-2 py-1 text-[8px] font-semibold text-[color:var(--home-ink-fg)] md:px-3 md:text-[12px]">
                        Ask employer
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Floating example chips: static copy, decorative only. */}
          <div
            data-hero-chip="answered"
            className="absolute left-0 top-[8%] flex items-center gap-2 rounded-full border border-[color:var(--home-hero-pill-border)] bg-[var(--home-hero-bg)] px-3 py-2 text-[9px] font-semibold text-[color:var(--home-hero-fg)] shadow-[0_14px_30px_var(--home-arch-shadow)] sm:text-[11px] lg:-left-2 lg:px-4 lg:py-3 lg:text-sm"
          >
            <span className="size-2 shrink-0 rounded-full bg-[var(--home-hero-accent)]" />
            Example · Employer answered 2 min ago
          </div>

          <div
            data-hero-chip="heard"
            className="absolute right-0 top-[84%] hidden items-center gap-2 rounded-full bg-[var(--home-card-bg)] px-3.5 py-2.5 text-[13px] font-semibold text-[color:var(--home-card-fg)] shadow-[0_14px_30px_var(--home-arch-shadow)] lg:-right-2 lg:flex lg:px-[18px] lg:py-3 lg:text-sm"
          >
            <MicIcon />
            Example · Heard: “open job”
            <span className="flex h-5 items-center gap-[3px]" aria-hidden="true">
              <span className="h-2 w-[3px] rounded-sm bg-[var(--home-card-label)]" />
              <span className="h-4 w-[3px] rounded-sm bg-[var(--home-card-label)]" />
              <span className="h-[11px] w-[3px] rounded-sm bg-[var(--home-card-label)]" />
              <span className="h-[18px] w-[3px] rounded-sm bg-[var(--home-card-label)]" />
            </span>
          </div>

          <div
            data-hero-chip="gaze"
            className="absolute left-0 top-[87%] flex items-center gap-2 rounded-full bg-[var(--home-card-bg)] py-1.5 pl-1.5 pr-3 text-[9px] font-semibold text-[color:var(--home-card-fg)] shadow-[0_14px_30px_var(--home-arch-shadow)] sm:text-[11px] lg:gap-3 lg:py-2.5 lg:pl-2.5 lg:pr-5 lg:text-sm"
          >
            <span
              className="home-ring flex size-6 shrink-0 items-center justify-center rounded-full lg:size-[38px]"
              style={
                {
                  "--home-ring-fill": "var(--home-card-label)",
                  "--home-ring-track": "var(--home-card-track)",
                  "--home-ring-value": "70%",
                } as CSSProperties
              }
            >
              <span className="block size-[70%] rounded-full bg-[var(--home-card-bg)]" />
            </span>
            Example · Gaze click in 0.4s
          </div>
        </div>
      </div>
    </section>
  );
}

function MicIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="var(--home-card-label)"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-5 shrink-0"
    >
      <rect x="9" y="3" width="6" height="12" rx="3" />
      <path d="M5 11a7 7 0 0014 0M12 18v3" />
    </svg>
  );
}
