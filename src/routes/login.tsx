import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { KeyRound, ShieldAlert, CheckCircle2, MailCheck, RotateCw } from "lucide-react";
import { useEffect, useState } from "react";

import { useAuth } from "@/lib/auth-context";
import { AuthFeatureGrid, AuthHero, AuthMobileHeader, FeatureIcon } from "@/components/auth-screen";
import { FaceAuthCard } from "@/components/face-auth-card";

import {
  requestPasswordReset,
  confirmPasswordReset,
  requestEmailVerification,
  verifyEmail,
  beginPasskeyLogin,
  finishPasskeyLogin,
  beginPasskeyRegistration,
  finishPasskeyRegistration,
  type AccountRole,
} from "@/lib/auth.functions";

export type LoginSearch = {
  role?: "candidate" | "employer" | undefined;
  redirect?: string | undefined;
  token?: string | undefined;
  email?: string | undefined;
  mode?: "login" | "register" | "forgot_password" | "verify_email" | undefined;
};

type BiometricChoice = "fingerprint" | "skip";

function getRequestError(error: unknown, fallback: string) {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === "object" && error && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message) return message;
  }
  return fallback;
}

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>): LoginSearch => ({
    role: search["role"] === "employer" ? "employer" : "candidate",
    redirect: isSafeReturnTo(search["redirect"]) ? search["redirect"] : undefined,
    token: typeof search["token"] === "string" ? search["token"] : undefined,
    email: typeof search["email"] === "string" ? search["email"] : undefined,
    mode:
      search["mode"] === "verify_email"
        ? "verify_email"
        : search["mode"] === "forgot_password"
          ? "forgot_password"
          : search["mode"] === "register"
            ? "register"
            : undefined,
  }),
  component: LoginPage,
});

function isSafeReturnTo(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.startsWith("/") &&
    !value.startsWith("//") &&
    !value.startsWith("/login")
  );
}

function FingerprintMark({ size = 24 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 11v3c0 2.5-.6 4.6-1.8 6.5" />
      <path d="M8.5 20c1.4-2 2-4 2-6.2v-2a1.5 1.5 0 013 0v2.3c0 2.2.6 4 1.9 5.9" />
      <path d="M5 17c.7-1.7 1-3.4 1-5.2a6 6 0 0112 0c0 1-.1 2-.3 3" />
      <path d="M3.5 9.5A9 9 0 0120.5 10" />
    </svg>
  );
}

function TabCheck() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="10" />
      <path d="M8 12l3 3 5-6" />
    </svg>
  );
}

function TabUser() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" />
    </svg>
  );
}

function TabEmployer() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="7" width="18" height="13" rx="2" />
      <path d="M9 7V5a2 2 0 012-2h2a2 2 0 012 2v2M3 13h18" />
    </svg>
  );
}

function LoginPage() {
  const {
    role: searchRole,
    redirect,
    token: searchToken,
    email: searchEmail,
    mode: searchMode,
  } = Route.useSearch();
  const initialRole: AccountRole = searchRole === "employer" ? "employer" : "candidate";
  const navigate = useNavigate();
  const { login, register } = useAuth();
  const requestResetFn = useServerFn(requestPasswordReset);
  const confirmResetFn = useServerFn(confirmPasswordReset);
  const requestVerificationFn = useServerFn(requestEmailVerification);
  const verifyEmailFn = useServerFn(verifyEmail);
  const beginPasskeyLoginFn = useServerFn(beginPasskeyLogin);
  const finishPasskeyLoginFn = useServerFn(finishPasskeyLogin);
  const beginPasskeyRegistrationFn = useServerFn(beginPasskeyRegistration);
  const finishPasskeyRegistrationFn = useServerFn(finishPasskeyRegistration);
  const [role, setRole] = useState<AccountRole>(initialRole);
  const [mode, setMode] = useState<"login" | "register" | "forgot_password" | "verify_email">(
    searchMode || (searchToken ? "forgot_password" : "login"),
  );
  const [fullName, setFullName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [email, setEmail] = useState(searchEmail || "");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [resetToken, setResetToken] = useState(searchToken || "");
  const [resetSent, setResetSent] = useState(Boolean(searchToken));
  const [verificationCode, setVerificationCode] = useState("");
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);

  // Auto-fill remembered email
  useEffect(() => {
    if (!searchEmail) {
      try {
        const saved = localStorage.getItem("ableo:remember_email");
        if (saved) {
          setEmail(saved);
        }
      } catch {
        // ignore
      }
    }
  }, [searchEmail]);

  // Biometric sign-in is opt-in: never interrupt a new account with a device prompt.
  const [biometricChoice, setBiometricChoice] = useState<BiometricChoice>("skip");
  const [setUpBiometricAfterPassword, setSetUpBiometricAfterPassword] = useState(false);
  const [pendingBiometricSetup, setPendingBiometricSetup] = useState(false);
  const [pendingRole, setPendingRole] = useState<AccountRole>(initialRole);

  const enrollPasskey = async () => {
    if (!window.PublicKeyCredential) return false;
    const begin = (await beginPasskeyRegistrationFn({ data: {} })) as {
      ok: boolean;
      error: string | null;
      optionsJson: string | null;
    };
    if (!begin.ok) return false;
    const { startRegistration } = await import("@simplewebauthn/browser");
    const response = await startRegistration({ optionsJSON: JSON.parse(begin.optionsJson!) });
    const finish = await finishPasskeyRegistrationFn({ data: { response } });
    return finish.ok;
  };

  const finishBiometricSetup = async () => {
    if (!window.PublicKeyCredential) {
      setError(
        "This browser does not support device biometric sign-in. Use a current browser or choose Do this later.",
      );
      return;
    }
    let supportsPlatformBiometric: boolean | undefined;
    try {
      supportsPlatformBiometric =
        await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable?.();
    } catch {
      setError(
        "This browser could not check device biometric support. Try a current version of Chrome, Edge, Safari, or Firefox.",
      );
      return;
    }
    if (supportsPlatformBiometric === false) {
      setError(
        "No device biometric unlock is set up. Configure Windows Hello, Face ID, or a fingerprint in your device settings, then try again.",
      );
      return;
    }
    setError("");
    setIsSubmitting(true);
    try {
      const enrolled = await enrollPasskey();
      if (!enrolled) {
        setError(
          "Your device could not create a passkey. You can continue and set it up later from a supported device.",
        );
        return;
      }
      if (redirect) {
        window.location.assign(redirect);
        return;
      }
      navigate({ to: pendingRole === "employer" ? "/employer" : "/welcome" });
    } catch (passkeyError) {
      const details = getRequestError(passkeyError, "").toLowerCase();
      setError(
        details.includes("timed out") || details.includes("not allowed")
          ? "The device biometric prompt expired or was dismissed. Select Continue again, then approve the Windows Hello, Face ID, or fingerprint prompt within two minutes."
          : "Biometric setup could not be completed. Select Continue to try again, or choose Do this later.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const signInWithBiometric = async () => {
    setError("");
    setIsSubmitting(true);
    try {
      const begin = (await beginPasskeyLoginFn({ data: { email: email.trim() } })) as {
        ok: boolean;
        error: string | null;
        optionsJson: string | null;
      };
      if (!begin.ok) {
        setError(
          begin.error ??
            "No biometric sign-in is set up for this email. Sign in with your password to set up fingerprint sign-in on this device.",
        );
        setSetUpBiometricAfterPassword(true);
        return;
      }
      const { startAuthentication } = await import("@simplewebauthn/browser");
      const response = await startAuthentication({ optionsJSON: JSON.parse(begin.optionsJson!) });
      const finish = await finishPasskeyLoginFn({ data: { email: email.trim(), role, response } });
      if (!finish.ok || !finish.user) {
        setError(finish.error ?? "Biometric sign-in failed.");
        return;
      }
      if (setUpBiometricAfterPassword) {
        try {
          localStorage.setItem("ableo:remember_email", email.trim());
        } catch {
          // ignore
        }
      }
      if (redirect) {
        window.location.assign(redirect);
        return;
      }
      navigate({ to: finish.user.role === "employer" ? "/employer" : "/dashboard" });
    } catch (biometricError) {
      const details = getRequestError(biometricError, "");
      setError(
        details.includes("timed out") || details.includes("not allowed")
          ? "No completed biometric prompt was available. Sign in with your password, then choose biometric setup to enroll this device."
          : "Biometric sign-in was cancelled or is unavailable on this device.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const submitAuth = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setSuccessMsg("");
    setIsSubmitting(true);
    try {
      const result =
        mode === "register"
          ? await register({ fullName, email, password, role, companyName })
          : await login({ email, password, role, rememberMe: true });

      if (result.requiresVerification) {
        setMode("verify_email");
        setError("");
        setSuccessMsg(
          result.message ||
            result.error ||
            "Please enter the 6-digit verification code sent to your email.",
        );
        return;
      }

      if (!result.ok || !result.user) {
        setError(result.error ?? "We couldn't sign you in.");
        return;
      }
      try {
        localStorage.setItem("ableo:remember_email", email.trim());
      } catch {
        // ignore
      }

      if ((mode === "register" || setUpBiometricAfterPassword) && biometricChoice !== "skip") {
        setPendingRole(result.user.role);
        setPendingBiometricSetup(true);
        setSuccessMsg(
          mode === "register"
            ? "Account created. Complete the selected biometric setup to finish."
            : "Signed in. Complete the selected biometric setup to enroll this device.",
        );
        return;
      }
      if (redirect) {
        window.location.assign(redirect);
        return;
      }
      navigate({
        to:
          result.user.role === "employer"
            ? "/employer"
            : mode === "register"
              ? "/welcome"
              : "/dashboard",
      });
    } catch (requestError) {
      setError(
        getRequestError(requestError, "We couldn't complete your request. Please try again."),
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const submitVerification = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setSuccessMsg("");
    setIsSubmitting(true);
    try {
      const res = await verifyEmailFn({
        data: {
          email: email.trim(),
          code: verificationCode.trim(),
        },
      });
      if (!res.ok) {
        setError(res.error ?? "Invalid or expired verification code.");
        return;
      }
      if (biometricChoice !== "skip") {
        setPendingRole(res.user?.role ?? role);
        setPendingBiometricSetup(true);
        setSuccessMsg("Email verified. Complete the selected biometric setup to finish.");
        return;
      }
      setSuccessMsg("Email verified successfully! Redirecting...");
      setTimeout(() => {
        if (redirect) {
          window.location.assign(redirect);
          return;
        }
        window.location.assign(res.user?.role === "employer" ? "/employer" : "/welcome");
      }, 600);
    } catch {
      setError("Failed to verify email code. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const resendVerification = async () => {
    if (!email) {
      setError("Please enter your email address to receive a code.");
      return;
    }
    setError("");
    setSuccessMsg("");
    setIsSubmitting(true);
    try {
      const res = await requestVerificationFn({ data: { email: email.trim() } });
      if (res.ok) {
        setSuccessMsg(res.message || "A fresh 6-digit verification code has been sent.");
      }
    } catch {
      setError("Could not resend verification code. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const submitPasswordResetRequest = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setSuccessMsg("");
    setIsSubmitting(true);
    try {
      const res = await requestResetFn({ data: { email } });
      if (res.ok) {
        setResetSent(true);
        setSuccessMsg(res.message);
      }
    } catch {
      setError("Unable to process password reset request. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const submitPasswordResetConfirm = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setSuccessMsg("");
    setIsSubmitting(true);
    try {
      const res = await confirmResetFn({
        data: {
          token: resetToken.trim(),
          newPassword,
        },
      });
      if (!res.ok || !res.user) {
        setError(res.error ?? "Could not reset password. Token may be invalid or expired.");
        return;
      }
      setSuccessMsg("Password reset successfully! Redirecting...");
      setTimeout(() => {
        window.location.assign(res.user.role === "employer" ? "/employer" : "/dashboard");
      }, 600);
    } catch {
      setError("Failed to confirm password reset. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const heading =
    mode === "register"
      ? "Create your profile."
      : mode === "forgot_password"
        ? "Reset your password."
        : mode === "verify_email"
          ? "Verify your email."
          : "Welcome back.";
  const subcopy =
    mode === "register"
      ? "It takes a minute. You can add the rest later."
      : mode === "forgot_password"
        ? "Enter your account email to receive a password reset code."
        : mode === "verify_email"
          ? "Enter the 6-digit verification code sent to your email address."
          : "Sign in to see your matches and the jobs you saved.";
  const errorId = error ? "auth-error" : undefined;
  const switchMode = (next: "login" | "register") => {
    setMode(next);
    setError("");
    setSuccessMsg("");
  };

  const card = (
    <section className="auth-card" aria-labelledby="auth-heading">
      {(mode === "login" || mode === "register") && (
        <FaceAuthCard mode={mode === "register" ? "register" : "login"} redirect={redirect} />
      )}
      <div className="auth-form auth-m-form auth-stagger">
        <h1 id="auth-heading" className="auth-title">
          {heading}
        </h1>
        {(mode === "login" || mode === "register") && (
          <h2 className="face-alt-heading">
            {mode === "register"
              ? "Or sign up with email and password"
              : "Or use email and password"}
          </h2>
        )}
        <p className="auth-sub">{subcopy}</p>

        {mode !== "forgot_password" && mode !== "verify_email" && (
          <div
            className="auth-tabs"
            role="group"
            aria-label={mode === "register" ? "Account type" : "Choose a portal"}
          >
            <button
              type="button"
              className="auth-tab"
              aria-pressed={role === "candidate"}
              onClick={() => setRole("candidate")}
            >
              {role === "candidate" && <TabCheck />}
              <TabUser />
              {mode === "register" ? "Looking for work" : "User portal"}
            </button>
            <button
              type="button"
              className="auth-tab"
              aria-pressed={role === "employer"}
              onClick={() => setRole("employer")}
            >
              {role === "employer" && <TabCheck />}
              <TabEmployer />
              {mode === "register" ? "I'm hiring" : "Employer portal"}
            </button>
          </div>
        )}

        {pendingBiometricSetup && (
          <section className="auth-bio-setup" aria-labelledby="biometric-setup-heading">
            <div className="auth-bio-box">
              <h2 id="biometric-setup-heading" className="auth-bio-heading">
                <FingerprintMark size={20} />
                Finish biometric setup
              </h2>
              <p className="auth-helper">
                {successMsg ||
                  "Select Continue to open your device's fingerprint or screen-lock prompt."}
              </p>
            </div>

            {error && (
              <p id="auth-error" role="alert" className="auth-error">
                <ShieldAlert className="size-4" aria-hidden="true" />
                <span>{error}</span>
              </p>
            )}

            <button
              type="button"
              className="auth-submit auth-primary-btn"
              onClick={finishBiometricSetup}
              disabled={isSubmitting}
            >
              {isSubmitting ? "Opening secure prompt…" : "Continue to device biometric prompt"}
            </button>
            <button
              type="button"
              className="auth-switch-link"
              onClick={() => {
                setPendingBiometricSetup(false);
                if (redirect) window.location.assign(redirect);
                else navigate({ to: pendingRole === "employer" ? "/employer" : "/dashboard" });
              }}
            >
              Do this later
            </button>
          </section>
        )}

        {mode !== "forgot_password" && mode !== "verify_email" && !pendingBiometricSetup && (
          <form className="auth-form-fields" onSubmit={submitAuth} noValidate>
            {mode === "register" && (
              <div className="auth-field">
                <label htmlFor="full-name">Full name</label>
                <div className="auth-input-box">
                  <input
                    id="full-name"
                    className="auth-input"
                    autoComplete="name"
                    placeholder="Your name"
                    value={fullName}
                    onChange={(event) => setFullName(event.target.value)}
                    required
                  />
                </div>
              </div>
            )}
            {mode === "register" && role === "employer" && (
              <div className="auth-field">
                <label htmlFor="company-name">Company name</label>
                <div className="auth-input-box">
                  <input
                    id="company-name"
                    className="auth-input"
                    autoComplete="organization"
                    placeholder="Your company"
                    value={companyName}
                    onChange={(event) => setCompanyName(event.target.value)}
                    required
                  />
                </div>
                <p className="auth-helper">
                  Employer accounts are reviewed by an Nirbandha administrator. You can prepare job
                  drafts, but nothing is published until your company is approved.
                </p>
              </div>
            )}
            <div className="auth-field">
              <label htmlFor="email">Email address</label>
              <div className="auth-input-box">
                <input
                  id="email"
                  className="auth-input"
                  type="email"
                  autoComplete={mode === "register" ? "email" : "username"}
                  placeholder={mode === "register" ? "you@example.com" : undefined}
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={errorId}
                  required
                />
              </div>
            </div>
            <div className="auth-field">
              <div className="auth-row">
                <label htmlFor="password">Password</label>
                {mode === "login" && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode("forgot_password");
                      setError("");
                      setSuccessMsg("");
                    }}
                    className="auth-link auth-link--small"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <div className="auth-input-box">
                <input
                  id="password"
                  className="auth-input"
                  type={showPassword ? "text" : "password"}
                  autoComplete={mode === "register" ? "new-password" : "current-password"}
                  placeholder={mode === "register" ? "Choose a password" : undefined}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  minLength={8}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={
                    error ? "auth-error" : mode === "register" ? "password-help" : undefined
                  }
                  required
                />
                <button
                  type="button"
                  className="auth-show"
                  aria-pressed={showPassword}
                  aria-controls="password"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  onClick={() => setShowPassword((value) => !value)}
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
              {mode === "register" && (
                <p id="password-help" className="auth-helper">
                  Use a long password you can remember.
                </p>
              )}
            </div>

            {error && (
              <p id="auth-error" role="alert" className="auth-error">
                <ShieldAlert className="size-4" aria-hidden="true" />
                <span>{error}</span>
              </p>
            )}

            {mode === "login" && !setUpBiometricAfterPassword && (
              <button
                type="button"
                onClick={() => setSetUpBiometricAfterPassword(true)}
                className="auth-link auth-link--small auth-bio-link"
              >
                Set up fingerprint sign-in after password sign-in
              </button>
            )}

            {(mode === "register" || setUpBiometricAfterPassword) && (
              <fieldset className="auth-bio-fieldset">
                <legend>Set up biometric sign-in</legend>
                <p className="auth-helper">
                  Enable fingerprint or device biometric to unlock this account quickly. You can
                  skip this and add it later.
                </p>
                <div className="auth-bio-option">
                  <FingerprintMark size={20} />
                  <div>
                    <span className="auth-bio-option-title">Fingerprint / device biometric</span>
                    <span className="auth-helper">
                      Use Touch ID, Face ID, Windows Hello, or your device&apos;s fingerprint
                      reader.
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setBiometricChoice(biometricChoice === "skip" ? "fingerprint" : "skip")
                  }
                  className="auth-link auth-link--small"
                >
                  {biometricChoice === "skip"
                    ? "Enable biometric sign-in"
                    : "Skip biometric sign-in for now"}
                </button>
                {mode === "login" && (
                  <button
                    type="button"
                    onClick={() => setSetUpBiometricAfterPassword(false)}
                    className="auth-link auth-link--small"
                  >
                    Cancel setup
                  </button>
                )}
                <p className="auth-helper">
                  Your device verifies your identity locally; Nirbandha never receives the biometric
                  data.
                </p>
              </fieldset>
            )}

            <button type="submit" className="auth-submit auth-primary-btn" disabled={isSubmitting}>
              {isSubmitting
                ? "Please wait…"
                : mode === "register"
                  ? `Create ${role} account`
                  : `Sign in as ${role === "candidate" ? "user" : "employer"}`}
            </button>

            {mode === "login" && (
              <>
                <div className="auth-or" aria-hidden="true">
                  <i />
                  or
                  <i />
                </div>
                <button
                  type="button"
                  className="auth-secondary-btn"
                  disabled={isSubmitting || !email.trim()}
                  onClick={signInWithBiometric}
                >
                  <FingerprintMark />
                  Sign in with fingerprint
                </button>
                <p className="auth-helper auth-center">
                  Fingerprint sign-in is set up after your first password sign-in.
                </p>
              </>
            )}
            {mode === "register" && (
              <p className="auth-helper auth-center auth-fingerprint-help">
                <FeatureIcon id="lock" size={20} />
                You can add fingerprint sign-in after this.
              </p>
            )}
            {mode === "register" && biometricChoice !== "skip" && (
              <p className="auth-helper auth-center">
                After account creation, your device will show its secure biometric prompt for
                fingerprint or screen-lock.
              </p>
            )}
          </form>
        )}

        {/* Password Reset Workflow */}
        {mode === "forgot_password" && (
          <div className="auth-form-fields">
            {!resetSent ? (
              <form onSubmit={submitPasswordResetRequest} className="auth-form-fields" noValidate>
                <div className="auth-field">
                  <label htmlFor="reset-email">Account email</label>
                  <div className="auth-input-box">
                    <input
                      id="reset-email"
                      className="auth-input"
                      type="email"
                      autoComplete="email"
                      placeholder="you@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />
                  </div>
                </div>

                {error && (
                  <p id="auth-error" role="alert" className="auth-error">
                    <ShieldAlert className="size-4" aria-hidden="true" />
                    <span>{error}</span>
                  </p>
                )}

                <button
                  type="submit"
                  className="auth-submit auth-primary-btn"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? "Sending reset link…" : "Send reset email"}
                </button>
              </form>
            ) : (
              <form onSubmit={submitPasswordResetConfirm} className="auth-form-fields" noValidate>
                {successMsg && (
                  <div className="auth-success">
                    <CheckCircle2 className="size-4" aria-hidden="true" />
                    <div>
                      <p className="auth-success-title">Check your email</p>
                      <p className="auth-helper">{successMsg}</p>
                    </div>
                  </div>
                )}

                <div className="auth-field">
                  <label htmlFor="reset-token">Reset token or code</label>
                  <div className="auth-input-box">
                    <input
                      id="reset-token"
                      className="auth-input auth-input--mono"
                      value={resetToken}
                      onChange={(e) => setResetToken(e.target.value)}
                      placeholder="64-character reset token"
                      required
                    />
                  </div>
                </div>

                <div className="auth-field">
                  <label htmlFor="new-password">New password</label>
                  <div className="auth-input-box">
                    <input
                      id="new-password"
                      className="auth-input"
                      type={showNewPassword ? "text" : "password"}
                      autoComplete="new-password"
                      minLength={8}
                      placeholder="At least 8 characters"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      required
                    />
                    <button
                      type="button"
                      className="auth-show"
                      aria-pressed={showNewPassword}
                      aria-controls="new-password"
                      aria-label={showNewPassword ? "Hide new password" : "Show new password"}
                      onClick={() => setShowNewPassword((value) => !value)}
                    >
                      {showNewPassword ? "Hide" : "Show"}
                    </button>
                  </div>
                </div>

                {error && (
                  <p id="auth-error" role="alert" className="auth-error">
                    <ShieldAlert className="size-4" aria-hidden="true" />
                    <span>{error}</span>
                  </p>
                )}

                <button
                  type="submit"
                  className="auth-submit auth-primary-btn"
                  disabled={isSubmitting}
                >
                  <KeyRound className="size-4" aria-hidden="true" />
                  {isSubmitting ? "Updating password…" : "Set new password & sign in"}
                </button>
              </form>
            )}

            <button
              type="button"
              className="auth-switch-link"
              onClick={() => {
                setMode("login");
                setError("");
                setSuccessMsg("");
                setResetSent(false);
              }}
            >
              Back to sign in
            </button>
          </div>
        )}

        {/* Email Verification Workflow */}
        {mode === "verify_email" && (
          <div className="auth-form-fields">
            {successMsg && (
              <div className="auth-success">
                <CheckCircle2 className="size-4" aria-hidden="true" />
                <div>
                  <p className="auth-success-title">Verification code sent</p>
                  <p className="auth-helper">{successMsg}</p>
                </div>
              </div>
            )}

            <form onSubmit={submitVerification} className="auth-form-fields" noValidate>
              <div className="auth-field">
                <label htmlFor="verify-email">Email address</label>
                <div className="auth-input-box">
                  <input
                    id="verify-email"
                    className="auth-input"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    required
                  />
                </div>
              </div>

              <div className="auth-field">
                <div className="auth-row">
                  <label htmlFor="verify-code">6-digit verification code</label>
                  <button
                    type="button"
                    onClick={resendVerification}
                    disabled={isSubmitting}
                    className="auth-link auth-link--small"
                  >
                    <RotateCw className="size-3" aria-hidden="true" />
                    Resend code
                  </button>
                </div>
                <div className="auth-input-box">
                  <input
                    id="verify-code"
                    className="auth-input auth-input--code"
                    maxLength={6}
                    placeholder="123456"
                    value={verificationCode}
                    onChange={(e) => setVerificationCode(e.target.value.replace(/\D/g, ""))}
                    autoComplete="one-time-code"
                    required
                  />
                </div>
                <p className="auth-helper">
                  Check your inbox (or server console in development) for the 6-digit code.
                </p>
              </div>

              {error && (
                <p id="auth-error" role="alert" className="auth-error">
                  <ShieldAlert className="size-4" aria-hidden="true" />
                  <span>{error}</span>
                </p>
              )}

              <button
                type="submit"
                className="auth-submit auth-primary-btn"
                disabled={isSubmitting}
              >
                <MailCheck className="size-4" aria-hidden="true" />
                {isSubmitting ? "Verifying code…" : "Verify email & sign in"}
              </button>
            </form>

            <button
              type="button"
              className="auth-switch-link"
              onClick={() => {
                setMode("login");
                setError("");
                setSuccessMsg("");
              }}
            >
              Back to sign in
            </button>
          </div>
        )}

        {/* Toggle between Register and Sign In */}
        {mode !== "forgot_password" && mode !== "verify_email" && !pendingBiometricSetup && (
          <p className="auth-switch">
            {mode === "register" ? "Already have an account?" : "New here?"}{" "}
            <button
              type="button"
              className="auth-link"
              onClick={() => switchMode(mode === "register" ? "login" : "register")}
            >
              {mode === "register" ? "Sign in" : "Create an account"}
            </button>
          </p>
        )}

        {(mode === "login" || mode === "register") && !pendingBiometricSetup && (
          <p className="auth-note">
            <FeatureIcon id="lock" size={20} />
            <span>We never ask about your disability to sign in or create a profile.</span>
          </p>
        )}
      </div>
    </section>
  );

  return (
    <div className="auth-page" data-auth-page="true">
      <div className="auth-layout">
        <div className="auth-hero-pane">
          <AuthHero />
        </div>
        <div className="auth-form-pane">
          <div className="auth-mobile-head-wrap">
            <AuthMobileHeader
              eyebrow={
                mode === "forgot_password" || mode === "verify_email"
                  ? "YOUR ACCOUNT"
                  : "WORK, WITHOUT BARRIERS."
              }
              title={
                mode === "forgot_password" || mode === "verify_email" ? (
                  <>{heading}</>
                ) : (
                  <>
                    Know before <br />
                    you <em>apply.</em>
                  </>
                )
              }
            />
          </div>
          {card}
        </div>
      </div>
      <div className="auth-mobile-features-wrap">
        <AuthFeatureGrid />
      </div>
    </div>
  );
}
