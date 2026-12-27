import { useServerFn } from "@tanstack/react-start";
import { ScanFace } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth-context";
import { addEmailPassword, faceRevokeDevice, faceStatus } from "@/lib/face-auth.functions";
import { getFaceStore, type FaceTemplate } from "@/lib/face/face-store";
import { turnOffFaceUnlock } from "@/lib/face/face-turn-off";
import { useFaceScan } from "@/lib/face/use-face-scan";

const PRIVACY_LINE = "Your face stays on this device. Nirbandha's server never sees it.";

/** "Face unlock on this device" settings, shared by the profile and Make it work for me panel. */
export function FaceSignInSettings() {
  const { user } = useAuth();
  const statusFn = useServerFn(faceStatus);
  const revokeFn = useServerFn(faceRevokeDevice);
  const [template, setTemplate] = useState<FaceTemplate | null>(null);
  const [activeKeys, setActiveKeys] = useState(0);
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const local = await getFaceStore().get();
      setTemplate(local);
    } catch {
      setTemplate(null);
    }
    try {
      const status = await statusFn({ data: {} });
      setActiveKeys(status.ok ? status.activeKeys : 0);
    } catch {
      setActiveKeys(0);
    }
    setLoading(false);
  }, [statusFn]);

  useEffect(() => {
    void load();
  }, [load]);

  const scan = useFaceScan({
    mode: "enroll",
    accountId: user?.id,
    onDone: () => {
      setNote("Face sign-in is on for this device.");
      void load();
    },
  });

  const onForDevice = Boolean(template?.embedding?.length && template.deviceKey && template.privateKey && String(template.userId) === String(user?.id) && activeKeys > 0);

  const turnOff = async () => {
    setNote("Turning off Face unlock.");
    await turnOffFaceUnlock({
      store: getFaceStore(),
      revoke: (deviceKey) => revokeFn({ data: { deviceKey } }),
    });
    setTemplate(null);
    setActiveKeys(0);
    setNote(
      "Face sign-in is off. The face template was deleted from this device and the device key was revoked.",
    );
  };

  if (!user) {
    return (
      <section className="face-settings" aria-labelledby="face-settings-heading">
        <h3 id="face-settings-heading" className="face-settings-title">
          Face unlock on this device
        </h3>
        <p className="face-small">Sign in, then turn on face sign-in in your profile.</p>
        <p className="face-small">{PRIVACY_LINE}</p>
      </section>
    );
  }

  return (
    <section
      className="face-settings"
      aria-labelledby="face-settings-heading"
      data-face-settings="true"
    >
      <div className="face-settings-head">
        <ScanFace className="size-5" aria-hidden="true" />
        <h3 id="face-settings-heading" className="face-settings-title">
          Face unlock on this device
        </h3>
        <span className="face-settings-state" data-face-state={onForDevice ? "on" : "off"}>
          {loading ? "Checking" : onForDevice ? "On" : "Off"}
        </span>
      </div>
      <p className="face-small">
        Look at the camera to sign in on this device. Matching runs in your browser. This
        is a convenience sign-in for this device, not a bank-grade check.
      </p>
      <p className="face-small">{PRIVACY_LINE}</p>
      <p className="face-small">
        Face sign-in works on this device. On another device, add an email and password in your
        profile.
      </p>

      {!scan.busy && (
        <div className="face-settings-actions">
          {!onForDevice ? (
            <button
              type="button"
              className="face-settings-btn face-settings-btn--primary"
              onClick={() => { setNote(""); void scan.start(); }}
            >
              Turn on Face unlock
            </button>
          ) : (
            <button
              type="button"
              className="face-settings-btn face-settings-btn--danger"
              onClick={() => void turnOff()}
            >
              Turn off face unlock and delete
            </button>
          )}
        </div>
      )}

      {
        <div className="face-stage" style={{ display: scan.busy ? "flex" : "none" }}>
          <div className="face-ring face-ring--static" aria-hidden="true">
            <ScanFace className="size-8" />
          </div>
          <video
            ref={scan.videoRef}
            className="face-video"
            data-face-active={scan.active ? "true" : "false"}
            muted
            playsInline
            aria-hidden="true"
          />
        </div>
      }
      {scan.active || scan.phase === "starting" ? <div className="face-settings-actions"><button type="button" className="face-settings-btn" onClick={scan.stop}>Turn camera off</button>{scan.active ? <button type="button" className="face-settings-btn" onClick={scan.moreTime}>Need more time?</button> : null}</div> : null}

      <p className="face-status" role="status" aria-live="polite" data-face-message="true">
        {scan.busy ? scan.message : note || scan.message}
      </p>
    </section>
  );
}

/** Prompt shown on the profile for a face-only account. */
export function FaceAccountEmailCard() {
  const { user, setAuthUser } = useAuth();
  const addFn = useServerFn(addEmailPassword);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (!user?.faceAccount) return null;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const res = await addFn({ data: { email, password } });
      if (!res.ok || !res.user) {
        setError(res.error ?? "We could not add your email and password.");
        return;
      }
      setAuthUser(res.user);
      setEmail("");
      setPassword("");
      toast.success(
        "Email and password added. Turn face sign-in on again if you still want it on this device.",
      );
    } catch {
      setError("We could not add your email and password. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      className="surface-card mt-6 p-5"
      aria-labelledby="face-account-email-heading"
      data-face-account-prompt="true"
    >
      <h2 id="face-account-email-heading" className="text-lg font-bold">
        Add email and password
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        This profile was made with a face scan only, so it has no email or password yet. Add both to
        sign in on another device. Adding a password turns off face sign-in on every device until
        you turn it on again.
      </p>
      <form className="mt-4 space-y-3" onSubmit={submit} noValidate>
        <div>
          <label htmlFor="face-account-email" className="text-sm font-medium">
            Email address
          </label>
          <input
            id="face-account-email"
            className="face-name-input mt-1.5"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </div>
        <div>
          <label htmlFor="face-account-password" className="text-sm font-medium">
            Password
          </label>
          <input
            id="face-account-password"
            className="face-name-input mt-1.5"
            type="password"
            autoComplete="new-password"
            minLength={8}
            placeholder="At least 8 characters"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <button
          type="submit"
          className="face-settings-btn face-settings-btn--primary"
          disabled={busy}
        >
          {busy ? "Adding…" : "Add email and password"}
        </button>
      </form>
    </section>
  );
}
