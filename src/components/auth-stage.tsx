import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { ArrowRight, CheckCircle2, Sparkles } from "lucide-react";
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
 * Shared presentation for sign-in, registration and recovery. Authentication
 * and accessibility controllers remain in their existing components.
 */
export function AuthStage({
  heading,
  topAction,
  footer,
  headingInContent = false,
  children,
}: {
  heading: ReactNode;
  topAction?: ReactNode;
  footer?: ReactNode;
  headingInContent?: boolean;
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
          <span className="auth-stage-brand-mark" aria-hidden="true">&#8745;</span> Nirbandha
        </Link>
        <nav className="auth-stage-nav" aria-label="Main navigation">
          <Link to="/" aria-current="page">Home</Link>
          <Link to="/jobs">Jobs</Link>
          <Link to="/resume-builder">Resume Builder</Link>
        </nav>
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
          <p className="auth-stage-kicker"><Sparkles size={15} aria-hidden="true" /> Work, without barriers.</p>
          <h1 id="stage-headline" className="auth-stage-title">
            Know before<br />you <em>apply.</em>
          </h1>
          <p className="auth-stage-intro">A smarter, more accessible way to explore jobs, check fit, and apply with confidence.</p>
          <ul className="auth-stage-benefits">
            <li><CheckCircle2 size={20} aria-hidden="true" /> Accessibility insights per job</li>
            <li><CheckCircle2 size={20} aria-hidden="true" /> Inclusive &amp; assistive experience</li>
            <li><CheckCircle2 size={20} aria-hidden="true" /> Explore remote &amp; hybrid roles</li>
          </ul>
        </section>

        <section className="auth-doorway" aria-labelledby="auth-heading">
          <span className="auth-doorway-dot" aria-hidden="true" />
          <div className="auth-doorway-inner">
            {!headingInContent && <h2 id="auth-heading" className="auth-title">{heading}</h2>}
            {children}
          </div>
          {footer && <div className="auth-doorway-foot">{footer}</div>}
        </section>

        <ul className="auth-orbs" aria-label="Accessibility features">
          {ORBS.map((orb) => (
            <li key={orb.id} className={`auth-orb auth-orb--${orb.id}`}>
              <span className="auth-orb-badge" aria-hidden="true">
                <FeatureIcon id={orb.id} size={40} />
              </span>
              <span className="auth-orb-text">
                <b>{orb.label}</b>
                <span>{orb.hint}</span>
              </span>
              <span className="auth-orb-art" aria-hidden="true"><i/><i/><i/><i/><i/><i/><i/></span>
            </li>
          ))}
          <li className="auth-orb auth-orb--resume">
            <Link to="/resume-builder" className="auth-resume-link">
              <span className="auth-orb-badge" aria-hidden="true"><FeatureIcon id="resume" size={32}/></span>
              <span className="auth-orb-text"><b>Resume Builder</b><span>Speak it, type it or upload it.</span></span>
              <ArrowRight size={20} aria-hidden="true" className="auth-resume-arrow"/>
            </Link>
          </li>
        </ul>
      </div>
    </div>
  );
}
