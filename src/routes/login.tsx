import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { KeyRound, ShieldAlert, CheckCircle2, MailCheck, RotateCw } from "lucide-react";
import { useEffect, useState } from "react";

import { useAuth } from "@/lib/auth-context";
import { FeatureIcon } from "@/components/auth-screen";
import { AuthStage } from "@/components/auth-stage";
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
  const [method, setMethod] = useState<"face" | "email">("face");
  const [faceExhausted, setFaceExhausted] = useState(false);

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
  const [biometricChoice] = useState<BiometricChoice>("skip");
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
      ? method === "face"
        ? "Step inside."
        : "Make it yours."
      : mode === "forgot_password"
        ? "Reset your password."
        : mode === "verify_email"
          ? "Verify your email."
          : "Welcome back.";
  const errorId = error ? "auth-error" : undefined;
  const switchMode = (next: "login" | "register") => {
    setFaceExhausted(false);
    setMode(next);
    setError("");
    setSuccessMsg("");
  };

  const showRoleTabs = mode === "login" || mode === "register";
  const methodTabs = showRoleTabs ? (
    <div className="auth-method" role="group" aria-label="Sign in method">
      <button
        type="button"
        className="auth-method-btn"
        aria-pressed={method === "face"}
        onClick={() => {
          setFaceExhausted(false);
          setMethod("face");
        }}
      >
        Use my face
      </button>
      <button
        type="button"
        className="auth-method-btn"
        aria-pressed={method === "email"}
        onClick={() => {
          setFaceExhausted(false);
          setMethod("email");
        }}
      >
        Use email
      </button>
    </div>
  ) : null;

  const roleTabs = (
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
        <TabUser />
        {mode === "register" ? "Looking for work" : "User portal"}
      </button>
      <button
        type="button"
        className="auth-tab"
        aria-pressed={role === "employer"}
        onClick={() => setRole("employer")}
      >
        <TabEmployer />
        {mode === "register" ? "I'm hiring" : "Employer portal"}
      </button>
    </div>
  );

  const footer =
    mode === "forgot_password" || mode === "verify_email" ? (
      <button
        type="button"
        className="auth-doorway-link"
        onClick={() => {
          setMode("login");
          setError("");
          setSuccessMsg("");
          setResetSent(false);
        }}
      >
        Back to sign in
      </button>
    ) : pendingBiometricSetup ? null : (
      <button
        type="button"
        className="auth-doorway-link"
        onClick={() => switchMode(mode === "register" ? "login" : "register")}
      >
        {mode === "register" ? "I already have an account" : "New here? Create an account"}
      </button>
    );

  const topAction =
    mode === "register" ? (
      <button type="button" className="auth-stage-small" onClick={() => switchMode("login")}>
        Sign in
      </button>
    ) : (
      <a className="auth-stage-small" href={`/login?role=${role}`}>
        Sign in
      </a>
    );

  const passwordField = (
    <div className="auth-field">
      <div className="auth-inline-row">
        <label htmlFor="password" className="sr-only">
          Password
        </label>
        {mode === "login" && (
          <button
            type="button"
            onClick={() => {
              setMode("forgot_password");
              setError("");
              setSuccessMsg("");
            }}
            className="auth-link auth-link--small auth-forgot"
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
          placeholder={mode === "register" ? "Choose a password" : "Password"}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          minLength={8}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "auth-error" : undefined}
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
    </div>
  );

  const emailForm = (
    <form
      className="auth-form auth-form-fields auth-form-fields--stage"
      onSubmit={submitAuth}
      noValidate
    >
      {mode === "register" && (
        <div className="auth-field">
          <label htmlFor="full-name" className="sr-only">
            Full name
          </label>
          <div className="auth-input-box">
            <input
              id="full-name"
              className="auth-input"
              autoComplete="name"
              placeholder="Full name"
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              required
            />
          </div>
        </div>
      )}
      {roleTabs}
      {mode === "register" && role === "employer" && (
        <div className="auth-field">
          <label htmlFor="company-name" className="sr-only">
            Company name
          </label>
          <div className="auth-input-box">
            <input
              id="company-name"
              className="auth-input"
              autoComplete="organization"
              placeholder="Company name"
              value={companyName}
              onChange={(event) => setCompanyName(event.target.value)}
              required
            />
          </div>
          <p className="auth-helper auth-employer-note">
            Employer accounts are reviewed. You can prepare job drafts until your company is
            approved.
          </p>
        </div>
      )}
      <div className="auth-field">
        <label htmlFor="email" className="sr-only">
          Email address
        </label>
        <div className="auth-input-box">
          <input
            id="email"
            className="auth-input"
            type="email"
            autoComplete={mode === "register" ? "email" : "username"}
            placeholder="Email address"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={errorId}
            required
          />
        </div>
      </div>

      {passwordField}

      {error && (
        <p id="auth-error" role="alert" className="auth-error">
          <ShieldAlert className="size-4" aria-hidden="true" />
          <span>{error}</span>
        </p>
      )}

      <button type="submit" className="auth-submit auth-primary-btn" disabled={isSubmitting}>
        {isSubmitting
          ? "Please wait…"
          : mode === "register"
            ? "Create my profile"
            : role === "candidate"
              ? "Sign in"
              : "Sign in as employer"}
      </button>

      {mode === "login" && (
        <>
          <p className="auth-helper auth-center">
            Fingerprint sign-in is set up after your first sign-in.
          </p>
          <button
            type="button"
            className="auth-secondary-btn"
            disabled={isSubmitting || !email.trim()}
            onClick={signInWithBiometric}
          >
            <FingerprintMark />
            Sign in with fingerprint
          </button>
        </>
      )}

      <p className="auth-note auth-note--stage">
        <FeatureIcon id="lock" size={18} />
        <span>We never ask about your disability to sign in or create a profile.</span>
      </p>
    </form>
  );

  return (
    <AuthStage heading={heading} topAction={topAction} footer={footer}>
      {methodTabs}

      {pendingBiometricSetup && (
        <section className="auth-bio-setup" aria-labelledby="biometric-setup-heading">
          <div className="auth-bio-box">
            <h3 id="biometric-setup-heading" className="auth-bio-heading">
              <FingerprintMark size={20} />
              Finish biometric setup
            </h3>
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

      {showRoleTabs && !pendingBiometricSetup && method === "face" && (
        <FaceAuthCard
          mode={mode === "register" ? "register" : "login"}
          redirect={redirect}
          onExhausted={() => setFaceExhausted(true)}
        />
      )}

      {showRoleTabs &&
        !pendingBiometricSetup &&
        (method === "email" || faceExhausted) &&
        emailForm}

      {/* Password Reset Workflow */}
      {mode === "forgot_password" && (
        <div className="auth-form-fields auth-form-fields--stage">
          {!resetSent ? (
            <form onSubmit={submitPasswordResetRequest} className="auth-form-fields" noValidate>
              <div className="auth-field">
                <label htmlFor="reset-email" className="sr-only">
                  Account email
                </label>
                <div className="auth-input-box">
                  <input
                    id="reset-email"
                    className="auth-input"
                    type="email"
                    autoComplete="email"
                    placeholder="Account email"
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
                <label htmlFor="reset-token" className="sr-only">
                  Reset token or code
                </label>
                <div className="auth-input-box">
                  <input
                    id="reset-token"
                    className="auth-input auth-input--mono"
                    value={resetToken}
                    onChange={(e) => setResetToken(e.target.value)}
                    placeholder="Reset token or code"
                    required
                  />
                </div>
              </div>

              <div className="auth-field">
                <label htmlFor="new-password" className="sr-only">
                  New password
                </label>
                <div className="auth-input-box">
                  <input
                    id="new-password"
                    className="auth-input"
                    type={showNewPassword ? "text" : "password"}
                    autoComplete="new-password"
                    minLength={8}
                    placeholder="New password"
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
                {isSubmitting ? "Updating password…" : "Set new password"}
              </button>
            </form>
          )}
        </div>
      )}

      {/* Email Verification Workflow */}
      {mode === "verify_email" && (
        <div className="auth-form-fields auth-form-fields--stage">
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
              <label htmlFor="verify-email" className="sr-only">
                Email address
              </label>
              <div className="auth-input-box">
                <input
                  id="verify-email"
                  className="auth-input"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email address"
                  required
                />
              </div>
            </div>

            <div className="auth-field">
              <div className="auth-inline-row">
                <label htmlFor="verify-code" className="sr-only">
                  6-digit verification code
                </label>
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
                  placeholder="6-digit code"
                  value={verificationCode}
                  onChange={(e) => setVerificationCode(e.target.value.replace(/\D/g, ""))}
                  autoComplete="one-time-code"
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

            <button type="submit" className="auth-submit auth-primary-btn" disabled={isSubmitting}>
              <MailCheck className="size-4" aria-hidden="true" />
              {isSubmitting ? "Verifying code…" : "Verify email"}
            </button>
          </form>
        </div>
      )}
    </AuthStage>
  );
}
