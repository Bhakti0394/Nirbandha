import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { ACCESSIBILITY_OPEN_EVENT } from "@/lib/voice/events";

type FeatureId = "passport" | "hand" | "eye" | "voice" | "resume";

export type AuthFeature = {
  id: FeatureId;
  title: string;
  short: string;
  body: string;
  href: "/jobs" | "/welcome" | "/resume-builder";
};

export const AUTH_FEATURES: readonly AuthFeature[] = [
  {
    id: "passport",
    title: "Accessibility Passport",
    short: "Needs, job by job",
    body: "See what each job supports, need by need, before you apply. Every answer shows its source and date.",
    href: "/jobs",
  },
  {
    id: "hand",
    title: "Hand control",
    short: "Point and click",
    body: "Point, click and scroll with your hand. Your camera video stays on your device.",
    href: "/welcome",
  },
  {
    id: "eye",
    title: "Eye control",
    short: "Look to click",
    body: "Look at a button and hold your gaze to click. Set up takes about 30 seconds.",
    href: "/welcome",
  },
  {
    id: "voice",
    title: "Voice control",
    short: "Just speak",
    body: 'Say "Hey Janvi", then a command like "open job".',
    href: "/welcome",
  },
  {
    id: "resume",
    title: "Resume Builder",
    short: "Speak your resume",
    body: "Speak it, type it or upload it. See which jobs fit your resume.",
    href: "/resume-builder",
  },
];

/** Inline icons copied from the sign-in design HTML. */
export function FeatureIcon({
  id,
  size = 26,
}: {
  id: FeatureId | "sliders" | "lock";
  size?: number;
}) {
  if (id === "passport") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M12 3l7 3v5c0 5-3 8.5-7 10-4-1.5-7-5-7-10V6z" />
        <path d="M9 12l2.2 2.2L15.5 10" />
      </svg>
    );
  }
  if (id === "hand") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M9 11V5a2 2 0 014 0v6" />
        <path d="M13 10V8.5a2 2 0 014 0V12" />
        <path d="M17 11.5a2 2 0 014 0V15a7 7 0 01-7 7h-1.5A6.5 6.5 0 017.7 18L4.4 13a2 2 0 013.3-2.2L9 12" />
      </svg>
    );
  }
  if (id === "eye") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" />
        <circle cx="12" cy="12" r="3" />
      </svg>
    );
  }
  if (id === "voice") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <rect x="9" y="3" width="6" height="12" rx="3" />
        <path d="M5 11a7 7 0 0014 0M12 18v3" />
      </svg>
    );
  }
  if (id === "resume") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M7 3h8l4 4v14H7z" />
        <path d="M15 3v4h4M10 12h6M10 16h6" />
      </svg>
    );
  }
  if (id === "sliders") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
        <circle cx="16" cy="7" r="2" />
        <circle cx="8" cy="17" r="2" />
      </svg>
    );
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 018 0v3" />
    </svg>
  );
}

export function AuthLogo() {
  return (
    <span className="auth-logo">
      <svg width="44" height="44" viewBox="0 0 48 48" role="img" aria-label="Nirbandha logo">
        <defs>
          <linearGradient id="authLogoGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="var(--auth-logo-from)" />
            <stop offset="1" stopColor="var(--auth-logo-to)" />
          </linearGradient>
        </defs>
        <rect width="48" height="48" rx="14" fill="url(#authLogoGrad)" />
        <path
          d="M14 35V22a10 10 0 0 1 20 0v13"
          fill="none"
          stroke="var(--auth-logo-mark)"
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="24" cy="29.5" r="3.4" fill="var(--auth-logo-dot)" />
      </svg>
      <span>Nirbandha</span>
    </span>
  );
}

/** The demo illustration, copied from the design HTML. Decorative only. */
export function AuthIllustration({ gate = false }: { gate?: boolean }) {
  return (
    <svg
      className="auth-art-svg"
      width={gate ? 640 : 580}
      height={gate ? 548 : 497}
      viewBox="0 0 560 480"
      preserveAspectRatio="xMidYMid meet"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id="authArchGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--auth-art-arch-from)" />
          <stop offset=".65" stopColor="var(--auth-art-arch-mid)" />
          <stop offset="1" stopColor="var(--auth-art-arch-to)" />
        </linearGradient>
      </defs>
      <path d="M95 480V200a185 185 0 01370 0v280z" fill="url(#authArchGrad)" />
      <circle cx="280" cy="14" r="9" fill="var(--auth-art-amber)" />
      <circle cx="280" cy="14" r="18" fill="var(--auth-art-amber)" opacity=".3" />
      <ellipse cx="270" cy="478" rx="230" ry="9" fill="var(--auth-art-shadow)" opacity=".35" />
      <rect x="236" y="346" width="250" height="16" rx="8" fill="var(--auth-art-desk)" />
      <rect x="462" y="362" width="12" height="118" fill="var(--auth-art-desk)" />
      <rect x="296" y="208" width="176" height="130" rx="12" fill="var(--auth-art-ink)" />
      <rect x="304" y="216" width="160" height="114" rx="7" fill="var(--auth-art-screen)" />
      <rect x="304" y="216" width="160" height="18" rx="7" fill="var(--auth-art-bar)" />
      <circle cx="316" cy="225" r="3" fill="var(--auth-art-mint)" />
      <rect
        x="326"
        y="222"
        width="46"
        height="6"
        rx="3"
        fill="var(--auth-art-white)"
        opacity=".8"
      />
      <rect x="318" y="244" width="70" height="8" rx="4" fill="var(--auth-art-ink)" />
      <rect x="318" y="257" width="44" height="6" rx="3" fill="var(--auth-art-muted)" />
      <g>
        <circle cx="326" cy="278" r="8" fill="var(--auth-art-okbg)" />
        <path
          d="M322 278l3 3 5-6"
          stroke="var(--auth-art-ok)"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <rect
          x="340"
          y="274"
          width="82"
          height="7"
          rx="3.5"
          fill="var(--auth-art-ink)"
          opacity=".75"
        />
        <rect x="436" y="275" width="18" height="5" rx="2.5" fill="var(--auth-art-ok)" />
        <circle cx="326" cy="298" r="8" fill="var(--auth-art-okbg)" />
        <path
          d="M322 298l3 3 5-6"
          stroke="var(--auth-art-ok)"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <rect
          x="340"
          y="294"
          width="64"
          height="7"
          rx="3.5"
          fill="var(--auth-art-ink)"
          opacity=".75"
        />
        <rect x="436" y="295" width="18" height="5" rx="2.5" fill="var(--auth-art-ok)" />
        <circle cx="326" cy="318" r="8" fill="var(--auth-art-warnbg)" />
        <text
          x="326"
          y="322"
          fontSize="11"
          fontWeight="700"
          textAnchor="middle"
          fill="var(--auth-art-warn)"
          fontFamily="Inter,sans-serif"
        >
          ?
        </text>
        <rect
          x="340"
          y="314"
          width="74"
          height="7"
          rx="3.5"
          fill="var(--auth-art-ink)"
          opacity=".75"
        />
        <rect x="430" y="315" width="24" height="5" rx="2.5" fill="var(--auth-art-warnbar)" />
      </g>
      <rect x="284" y="338" width="200" height="9" rx="4.5" fill="var(--auth-art-desk2)" />
      <circle cx="196" cy="424" r="52" stroke="var(--auth-art-ink)" strokeWidth="8" />
      <circle cx="196" cy="424" r="38" stroke="var(--auth-art-ink)" strokeWidth="2" opacity=".35" />
      <circle cx="196" cy="424" r="6" fill="var(--auth-art-ink)" />
      <path
        d="M146 402H264M150 402V286M264 402l24 36h20"
        stroke="var(--auth-art-ink)"
        strokeWidth="8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="330" cy="464" r="13" stroke="var(--auth-art-ink)" strokeWidth="6" />
      <path
        d="M262 404l60 50"
        stroke="var(--auth-art-ink)"
        strokeWidth="5"
        strokeLinecap="round"
        opacity=".0"
      />
      <path
        d="M262 394l22 52"
        stroke="var(--auth-art-jeans)"
        strokeWidth="24"
        strokeLinecap="round"
      />
      <rect x="278" y="436" width="38" height="14" rx="7" fill="var(--auth-art-ink)" />
      <rect x="164" y="378" width="108" height="26" rx="13" fill="var(--auth-art-jeans)" />
      <rect x="150" y="290" width="64" height="116" rx="30" fill="var(--auth-art-shirt)" />
      <path d="M178 300l-4 -18h24l-4 18z" fill="var(--auth-art-skin)" />
      <circle cx="186" cy="262" r="27" fill="var(--auth-art-skin)" />
      <path d="M159 262a27 27 0 0154-6c-10-14-40-16-54 6z" fill="var(--auth-art-hair)" />
      <path
        d="M158 264c-3 12 2 24 12 28"
        stroke="var(--auth-art-ink)"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <path
        d="M158 258a28 28 0 0156 -2"
        stroke="var(--auth-art-ink)"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <circle cx="170" cy="294" r="5" fill="var(--auth-art-ink)" />
      <circle cx="196" cy="266" r="3" fill="var(--auth-art-ink)" />
      <path
        d="M168 318l34 52 38 8"
        stroke="var(--auth-art-shirt)"
        strokeWidth="18"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="246" cy="380" r="9" fill="var(--auth-art-skin)" />
      <path
        d="M200 318l40-20 34-48"
        stroke="var(--auth-art-shirt)"
        strokeWidth="19"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="278" cy="240" r="13" fill="var(--auth-art-skin)" />
      <path d="M282 234l8-20" stroke="var(--auth-art-skin)" strokeWidth="8" strokeLinecap="round" />
      <path
        d="M292 210C318 196 346 214 374 266"
        stroke="var(--auth-art-amber)"
        strokeWidth="3"
        strokeDasharray="2 8"
        strokeLinecap="round"
      />
      <circle cx="378" cy="276" r="13" fill="var(--auth-art-amber)" opacity=".35" />
      <circle cx="378" cy="276" r="6" fill="var(--auth-art-amber)" />
    </svg>
  );
}

const CHIP_DELAYS = ["1.8s", "2.15s", "2.5s"];

function chipDelay(index: number) {
  const value = CHIP_DELAYS[index] ?? "1.8s";
  return `${value}, ${value}`;
}

/** The three floating demo chips. Decorative, hidden from assistive tech. */
export function AuthChips({ gate = false }: { gate?: boolean }) {
  return (
    <div className="auth-chips" aria-hidden="true">
      <span
        className={`auth-chip auth-chip--dark ${gate ? "auth-chip-gate-heard" : "auth-chip-panel-heard"}`}
        style={{ animationDelay: chipDelay(0) }}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="var(--auth-chip-icon)"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect x="9" y="3" width="6" height="12" rx="3" />
          <path d="M5 11a7 7 0 0014 0M12 18v3" />
        </svg>
        Heard: "open job"
      </span>
      <span
        className={`auth-chip auth-chip--light ${gate ? "auth-chip-gate-gaze" : "auth-chip-panel-gaze"}`}
        style={{ animationDelay: chipDelay(1) }}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="var(--auth-chip-light-icon)"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
        Gaze click in 0.4s
      </span>
      <span
        className={`auth-chip auth-chip--dark ${gate ? "auth-chip-gate-pointer" : "auth-chip-panel-pointer"}`}
        style={{ animationDelay: chipDelay(2) }}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="var(--auth-chip-icon)"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M9 11V5a2 2 0 014 0v6" />
          <path d="M13 10V8.5a2 2 0 014 0V12" />
          <path d="M17 11.5a2 2 0 014 0V15a7 7 0 01-7 7h-1.5A6.5 6.5 0 017.7 18L4.4 13a2 2 0 013.3-2.2L9 12" />
        </svg>
        Pointer on "Apply"
      </span>
    </div>
  );
}

/** Desktop dark arch hero shared by sign in and sign up. */
export function AuthHero() {
  return (
    <section className="auth-hero" aria-label="About Nirbandha">
      <svg
        className="auth-hero-rings"
        width="640"
        height="640"
        viewBox="0 0 640 640"
        fill="none"
        aria-hidden="true"
      >
        <circle
          cx="320"
          cy="320"
          r="310"
          stroke="var(--auth-hero-line)"
          strokeOpacity=".12"
          strokeWidth="1.5"
        />
        <circle
          cx="320"
          cy="320"
          r="230"
          stroke="var(--auth-hero-line)"
          strokeOpacity=".16"
          strokeWidth="1.5"
        />
        <circle
          cx="320"
          cy="320"
          r="150"
          stroke="var(--auth-hero-line)"
          strokeOpacity=".22"
          strokeWidth="1.5"
        />
      </svg>
      <p className="auth-eyebrow auth-hero-eyebrow">
        <i aria-hidden="true" />
        WORK, WITHOUT BARRIERS.
      </p>
      <h2 className="auth-hero-title auth-m-h">
        Know before <br />
        you <em>apply.</em>
      </h2>
      <p className="auth-hero-sub">
        See what every job supports. Then use it your way: hands, eyes or voice.
      </p>
      <div className="auth-scene auth-m-scene">
        <AuthIllustration />
        <AuthChips />
      </div>
      <ul className="auth-tiles" aria-label="Features">
        {AUTH_FEATURES.map((feature, index) => (
          <li
            key={feature.id}
            className="auth-tile auth-m-feat"
            style={{ animationDelay: `${2.6 + index * 0.15}s` }}
          >
            <Link to={feature.href} className="auth-tile-link">
              <span className="auth-tile-icon" aria-hidden="true">
                <FeatureIcon id={feature.id} />
              </span>
              <b>{feature.title}</b>
              <span>{feature.short}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Compact dark header for small screens, used by sign in, sign up and the gate. */
export function AuthMobileHeader({
  eyebrow,
  title,
  children,
}: {
  eyebrow: string;
  title: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="auth-mobile-head">
      <div className="auth-mobile-bar">
        <AuthLogo />
        <button
          type="button"
          className="auth-work-for-me"
          onClick={() => window.dispatchEvent(new Event(ACCESSIBILITY_OPEN_EVENT))}
        >
          <FeatureIcon id="sliders" size={20} />
          Work for me
        </button>
      </div>
      <p className="auth-eyebrow auth-mobile-eyebrow">
        <i aria-hidden="true" />
        {eyebrow}
      </p>
      <h1 className="auth-mobile-title">{title}</h1>
      {children}
    </div>
  );
}

/** Two-column feature list shown under the form on small screens. */
export function AuthFeatureGrid() {
  return (
    <section className="auth-mobile-features" aria-labelledby="auth-mobile-features-heading">
      <h2 id="auth-mobile-features-heading" className="auth-mobile-features-heading">
        BUILT FOR HOW YOU USE THE WEB
      </h2>
      <ul className="auth-mobile-feature-grid">
        {AUTH_FEATURES.map((feature) => (
          <li key={feature.id}>
            <Link to={feature.href} className="auth-mobile-feature">
              <span className="auth-mobile-feature-icon" aria-hidden="true">
                <FeatureIcon id={feature.id} size={22} />
              </span>
              <b>{feature.title}</b>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Static locked preview cards for the signed-out gate. Not real data. */
export function GatePreviewCards() {
  const cards = [
    { title: "Best-fit jobs", icon: "passport" as const, chip: "Sign in to see your matches" },
    { title: "Saved jobs", icon: "eye" as const, chip: "Sign in to see what you saved" },
    { title: "Applications", icon: "resume" as const, chip: "Sign in to track applications" },
  ];
  return (
    <section
      className="auth-gate-after"
      aria-labelledby="auth-gate-after-heading"
      data-auth-locked-previews="true"
    >
      <h2 id="auth-gate-after-heading" className="auth-gate-after-heading">
        After you sign in
      </h2>
      <div className="auth-gate-preview-row">
        {cards.map((card) => (
          <div key={card.title} className="auth-gate-preview">
            <div className="auth-gate-preview-blur" aria-hidden="true">
              <div className="auth-gate-preview-top">
                <span className="auth-gate-preview-icon">
                  <FeatureIcon id={card.icon} />
                </span>
                <b>{card.title}</b>
              </div>
              <span className="auth-gate-skel auth-gate-skel-1" />
              <span className="auth-gate-skel auth-gate-skel-2" />
              <span className="auth-gate-skel auth-gate-skel-3" />
            </div>
            <span className="auth-gate-lock">
              <FeatureIcon id="lock" size={16} />
              {card.chip}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
