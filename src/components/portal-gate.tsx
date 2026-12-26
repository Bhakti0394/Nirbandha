import { Link, useRouterState } from "@tanstack/react-router";
import { useAuth } from "@/lib/auth-context";
import type { AccountRole } from "@/lib/auth.functions";
import {
  AUTH_FEATURES,
  AuthChips,
  AuthFeatureGrid,
  AuthIllustration,
  AuthMobileHeader,
  FeatureIcon,
  GatePreviewCards,
} from "./auth-screen";

export function PortalGate({ role, children }: { role: AccountRole; children: React.ReactNode }) {
  const { user, isLoading } = useAuth();
  const returnTo = useRouterState({ select: (state) => state.location.href });

  if (isLoading)
    return (
      <div className="mx-auto max-w-5xl px-4 py-16 text-sm text-muted-foreground">
        Checking your session…
      </div>
    );
  if (user?.role === role || user?.isAdmin) return <>{children}</>;

  const eyebrow = role === "employer" ? "EMPLOYER PORTAL" : "CANDIDATE PORTAL";
  const primaryLabel =
    role === "employer" ? "Sign in or create an employer profile" : "Sign in or create a profile";
  const heading = (
    <>
      Your dashboard <br />
      is <em>waiting.</em>
    </>
  );
  const lead =
    "Sign in or create a profile to see your matches, saved jobs and applications. We will bring you straight back here.";

  return (
    <div className="auth-page auth-gate" data-auth-page="true" data-auth-gate="true">
      <section className="auth-gate-hero" aria-labelledby="gate-heading">
        <svg
          className="auth-gate-rings"
          width="700"
          height="700"
          viewBox="0 0 700 700"
          fill="none"
          aria-hidden="true"
        >
          <circle
            cx="350"
            cy="350"
            r="340"
            stroke="var(--auth-hero-line)"
            strokeOpacity=".12"
            strokeWidth="1.5"
          />
          <circle
            cx="350"
            cy="350"
            r="260"
            stroke="var(--auth-hero-line)"
            strokeOpacity=".16"
            strokeWidth="1.5"
          />
          <circle
            cx="350"
            cy="350"
            r="180"
            stroke="var(--auth-hero-line)"
            strokeOpacity=".22"
            strokeWidth="1.5"
          />
        </svg>
        <p className="auth-eyebrow auth-gate-eyebrow">
          <i aria-hidden="true" />
          {eyebrow}
        </p>
        <h1 id="gate-heading" className="auth-gate-title auth-m-h">
          {heading}
        </h1>
        <p className="auth-gate-lead">{lead}</p>
        <div className="auth-gate-actions">
          <Link
            to="/login"
            search={{ role, redirect: returnTo }}
            className="auth-gate-primary auth-primary-btn"
          >
            {primaryLabel}
          </Link>
          <Link to="/jobs" className="auth-gate-secondary">
            Try without an account
          </Link>
        </div>
        <div className="auth-gate-art auth-m-scene">
          <AuthIllustration gate />
        </div>
        <AuthChips gate />
      </section>

      <div className="auth-gate-mobile-head">
        <AuthMobileHeader eyebrow={eyebrow} title={heading}>
          <p className="auth-mobile-lead">{lead}</p>
        </AuthMobileHeader>
        <div className="auth-card auth-gate-mobile-card">
          <Link
            to="/login"
            search={{ role, redirect: returnTo }}
            className="auth-gate-primary auth-primary-btn"
          >
            {primaryLabel}
          </Link>
          <Link to="/jobs" className="auth-gate-secondary auth-gate-secondary--dark">
            Try without an account
          </Link>
        </div>
      </div>

      <section className="auth-gate-features" aria-labelledby="gate-features-heading">
        <p className="auth-gate-kicker">MADE FOR HOW YOU USE THE WEB</p>
        <h2 id="gate-features-heading" className="auth-gate-features-title">
          Built in, <em>not bolted on.</em>
        </h2>
        <ul className="auth-gate-feature-list">
          {AUTH_FEATURES.map((feature, index) => (
            <li key={feature.id} className="auth-gate-feature">
              <Link to={feature.href} className="auth-gate-feature-link">
                <span className="auth-gate-feature-icon" aria-hidden="true">
                  <FeatureIcon id={feature.id} size={32} />
                </span>
                <b>{feature.title}</b>
                <span className="auth-gate-feature-body">{feature.body}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <GatePreviewCards />

      <div className="auth-gate-footer">
        <span>No account yet?</span>{" "}
        <Link to="/jobs" className="auth-gate-footer-link">
          You can still browse every job and its Accessibility Passport.
        </Link>
      </div>

      <div className="auth-mobile-features-wrap auth-gate-mobile-features">
        <AuthFeatureGrid />
      </div>
    </div>
  );
}
