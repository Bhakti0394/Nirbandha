import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useAppState } from "@/lib/app-state";
import { ACCESSIBILITY_OPEN_EVENT } from "@/lib/voice/events";
import { FeatureIcon } from "./auth-screen";

const THEME_NAMES = {
  light: "Sand",
  dark: "Midnight",
  contrast: "Contrast",
} as const;

const ORBS = [
  { id: "hand" as const, label: "Hand", hint: "Point and hold" },
  { id: "eye" as const, label: "Eye", hint: "Look to select" },
  { id: "voice" as const, label: "Voice", hint: "\u201cHey Janvi\u201d" },
];

/**
 * Full-screen dark stage shared by sign in and sign up: headline and example
 * Passport chips on the left, the glowing doorway in the middle and the three
 * mode labels on the right.
 */
export function AuthStage({
  heading,
  topAction,
  footer,
  children,
}: {
  heading: ReactNode;
  topAction?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const { theme, highContrast, setTheme, setHighContrast } = useAppState();
  const themeName = highContrast ? THEME_NAMES.contrast : THEME_NAMES[theme];
  const nextThemeName = highContrast
    ? THEME_NAMES.light
    : theme === "light"
      ? THEME_NAMES.dark
      : THEME_NAMES.contrast;
  const cycleTheme = () => {
    if (highContrast) {
      setHighContrast(false);
      setTheme("light");
      return;
    }
    if (theme === "light") {
      setHighContrast(false);
      setTheme("dark");
      return;
    }
    setHighContrast(true);
    setTheme("dark");
  };

  return (
    <div className="auth-page auth-stage-page" data-auth-page="true" data-auth-theme={themeName.toLowerCase()}>
      <div className="auth-stage-light" aria-hidden="true" />
      <div className="auth-stage-beam" aria-hidden="true" />

      <header className="auth-stage-top">
        <Link to="/" className="auth-stage-brand" aria-label="Nirbandha home">
          <span aria-hidden="true">&#8745;</span> Nirbandha
        </Link>
        <div className="auth-stage-actions">
          <button
            type="button"
            className="auth-stage-small"
            onClick={() => window.dispatchEvent(new Event(ACCESSIBILITY_OPEN_EVENT))}
          >
            <FeatureIcon id="sliders" size={18} />
            Make it work for me
          </button>
          <button
            type="button"
            className="auth-stage-small"
            onClick={cycleTheme}
            aria-label={`Colour theme: ${themeName}. Change to ${nextThemeName}.`}
          >
            Theme: {themeName}
          </button>
          {topAction}
        </div>
      </header>

      <div className="auth-stage-grid">
        <section className="auth-stage-hero" aria-labelledby="stage-headline">
          <h1 id="stage-headline" className="auth-stage-title">
            Know
            <br />
            before
            <br />
            you <em>apply.</em>
          </h1>
          <div className="auth-stage-chips" aria-hidden="true">
            <span className="auth-passport-chip auth-passport-chip--a">
              Captions
              <b className="auth-passport-met">&#10003; Met</b>
            </span>
            <span className="auth-passport-chip auth-passport-chip--b">
              Flexible hours
              <b className="auth-passport-met">&#10003; Met</b>
            </span>
            <span className="auth-passport-chip auth-passport-chip--c">
              Quiet room
              <b className="auth-passport-ask">? Ask</b>
            </span>
          </div>
          <p className="auth-stage-caption">
            Example Passport &middot; see each job&rsquo;s access before applying
          </p>
        </section>

        <section className="auth-doorway" aria-labelledby="auth-heading">
          <span className="auth-doorway-dot" aria-hidden="true" />
          <div className="auth-doorway-inner">
            <h2 id="auth-heading" className="auth-title">
              {heading}
            </h2>
            {children}
          </div>
          {footer && <div className="auth-doorway-foot">{footer}</div>}
        </section>

        <ul className="auth-orbs" aria-hidden="true">
          {ORBS.map((orb) => (
            <li key={orb.id} className={`auth-orb auth-orb--${orb.id}`}>
              <span className="auth-orb-badge" aria-hidden="true">
                <FeatureIcon id={orb.id} size={40} />
              </span>
              <span className="auth-orb-text">
                <b>{orb.label}</b>
                <span>{orb.hint}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
