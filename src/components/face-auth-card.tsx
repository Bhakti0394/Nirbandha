import { useNavigate } from "@tanstack/react-router";
import { Mic, ScanFace } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { DwellClicker } from "@/lib/gestures/dwell-clicker";
import { useAuth } from "@/lib/auth-context";
import { useFaceScan } from "@/lib/face/use-face-scan";
import { preloadFaceTracker } from "@/lib/face/face-tracker";
import { FACE_MATCH_THRESHOLD } from "@/lib/face/face-match";

export const FACE_DWELL_MS = 2000;

const PRIVACY_LINE = "Your face stays on this device. Nirbandha's server never sees it.";
const DEVICE_LINE =
  "Face sign-in works on this device. On another device, add an email and password in your profile.";

function VoiceNameButton({
  onName,
  onMessage,
}: {
  onName: (name: string) => void;
  onMessage: (text: string) => void;
}) {
  const recRef = useRef<{ stop: () => void; abort: () => void } | null>(null);
  const [listening, setListening] = useState(false);

  useEffect(() => () => recRef.current?.abort(), []);

  const listen = () => {
    if (listening) {
      recRef.current?.stop();
      setListening(false);
      return;
    }
    const w = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (event: { results?: ArrayLike<ArrayLike<{ transcript?: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
        abort: () => void;
      };
      webkitSpeechRecognition?: new () => never;
    };
    const Ctor =
      w.SpeechRecognition ?? (w.webkitSpeechRecognition as unknown as typeof w.SpeechRecognition);
    if (!Ctor) {
      onMessage("Voice typing is not available in this browser. Type your name instead.");
      return;
    }
    const rec = new Ctor();
    rec.lang = "en-IN";
    rec.interimResults = false;
    rec.onresult = (event) => {
      const text = event.results?.[0]?.[0]?.transcript?.trim();
      if (text) onName(text);
    };
    rec.onerror = () => onMessage("We could not hear a name. Type your name instead.");
    rec.onend = () => setListening(false);
    recRef.current = rec;
    setListening(true);
    onMessage("Listening for your name.");
    rec.start();
  };

  return (
    <button
      type="button"
      className="face-voice-btn"
      onClick={listen}
      aria-pressed={listening}
      aria-label={listening ? "Stop listening for your name" : "Say your name"}
    >
      <Mic className="size-4" aria-hidden="true" />
    </button>
  );
}

export function FaceAuthCard({
  mode,
  redirect,
  onExhausted,
  onCreateAccount,
}: {
  mode: "login" | "register";
  redirect?: string | undefined;
  onExhausted?: () => void;
  onCreateAccount?: () => void;
}) {
  const navigate = useNavigate();
  const { setAuthUser } = useAuth();
  const [fullName, setFullName] = useState("");
  const [voiceMsg, setVoiceMsg] = useState("");
  const [dwell, setDwell] = useState(0);
  const [showDebug, setShowDebug] = useState(false);
  const [muted, setMuted] = useState(false);
  const scanBtnRef = useRef<HTMLButtonElement | null>(null);
  const dwellRef = useRef(new DwellClicker({ dwellMs: FACE_DWELL_MS, radiusPx: 18 }));
  const pointerRef = useRef<{ x: number; y: number; inside: boolean }>({
    x: 0,
    y: 0,
    inside: false,
  });

  const scanMode = mode === "login" ? "sign-in" : "sign-up";
  const scan = useFaceScan({
    mode: scanMode,
    fullName,
    onDone: (result) => {
      if (result.mode === "enroll") return;
      setAuthUser(result.user);
      if (redirect) {
        window.location.assign(redirect);
        return;
      }
      navigate({ to: mode === "login" ? "/dashboard" : "/welcome" });
    },
    onExhausted: () => {
      onExhausted?.();
      window.setTimeout(() => document.getElementById("email")?.focus(), 0);
    },
  });

  const { start, busy, phase, continueEnrolment } = scan;

  // Debug overlay is opt-in only: ?debug=face in the page URL.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setShowDebug(params.get("debug") === "face");
  }, []);

  // Camera denied or unavailable: reveal the email form below.
  useEffect(() => {
    if (phase === "error" && /camera|permission|denied|blocked/i.test(scan.message)) {
      onExhausted?.();
    }
  }, [phase, scan.message, onExhausted]);

  // Preload the face tracker (MediaPipe) on page load.
  useEffect(() => {
    void preloadFaceTracker();
  }, []);

  // Speak status changes aloud unless muted.
  useEffect(() => {
    if (muted) return;
    if (!scan.message) return;
    try {
      const synth = window.speechSynthesis;
      if (!synth) return;
      synth.cancel();
      const utter = new SpeechSynthesisUtterance(scan.message);
      synth.speak(utter);
    } catch {
      // ignore
    }
  }, [scan.message, muted]);

  // Focus the face card on load so one Enter or Space starts the scan.
  // No key trap: Tab moves on into the email and password form.
  useEffect(() => {
    const timer = window.setTimeout(() => scanBtnRef.current?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, []);

  // 2 second dwell on the face card starts the camera, using the existing dwell click.
  useEffect(() => {
    if (busy || phase === "success") return;
    const id = window.setInterval(() => {
      const pointer = pointerRef.current;
      const now = performance.now();
      if (!pointer.inside) {
        dwellRef.current.update(null, 0, 0, now);
        return;
      }
      const update = dwellRef.current.update("face-card", pointer.x, pointer.y, now, {
        dwellMs: FACE_DWELL_MS,
      });
      setDwell(update.progress);
      if (update.activate) {
        setDwell(0);
        void start();
      }
    }, 100);
    return () => window.clearInterval(id);
  }, [busy, phase, start]);

  useEffect(() => {
    if (phase === "idle" || phase === "success") setDwell(0);
  }, [phase]);

  const title =
    mode === "login" ? "Scan your face to sign in" : "Scan your face to create your profile";
  const idleLabel = mode === "login" ? "Scan my face and sign in" : "Scan my face and step in";
  const buttonLabel =
    phase === "starting"
      ? "Turning on the camera"
      : phase === "scanning"
        ? "Looking for your face"
        : phase === "blink"
          ? "Waiting for one blink"
          : phase === "saving"
            ? "Finishing"
            : phase === "success"
              ? mode === "login"
                ? "Signed in"
                : "Profile ready"
              : idleLabel;

  return (
    <section
      className="face-card"
      aria-labelledby="face-card-heading"
      data-face-card={mode}
      data-face-phase={phase}
      onPointerMove={(event) => {
        pointerRef.current = { x: event.clientX, y: event.clientY, inside: true };
      }}
      onPointerLeave={() => {
        pointerRef.current.inside = false;
      }}
    >
      <h2 id="face-card-heading" className="sr-only">
        {title}
      </h2>

      {mode === "register" && (
        <div className="face-name-field">
          <label htmlFor="face-name" className="sr-only">
            Your name (optional)
          </label>
          <div className="face-name-row">
            <input
              id="face-name"
              className="face-name-input"
              autoComplete="name"
              placeholder="Your name (optional)"
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
            />
            <VoiceNameButton
              onName={(name) => {
                setFullName(name);
                setVoiceMsg(`Name set to ${name}.`);
              }}
              onMessage={setVoiceMsg}
            />
          </div>
          {voiceMsg && (
            <p className="face-small" role="status" aria-live="polite">
              {voiceMsg}
            </p>
          )}
        </div>
      )}

      <div className="face-stage">
        <div
          className="face-ring-visual"
          data-face-scanning={phase === "scanning" || phase === "blink" ? "true" : "false"}
          aria-hidden="true"
          style={{ ["--face-dwell" as string]: `${Math.round(dwell * 100)}%` }}
        >
          <span className="face-ring-core">
            <ScanFace size={54} aria-hidden="true" />
          </span>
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

      {phase === "name" && (
        <div className="face-name-field">
          <label htmlFor="face-name-capture" className="sr-only">
            Your name
          </label>
          <div className="face-name-row">
            <input
              id="face-name-capture"
              className="face-name-input"
              autoComplete="name"
              placeholder="Your name"
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
            />
          </div>
          <div className="face-not-enrolled-actions" role="group" aria-label="Name confirmation">
            <button
              type="button"
              className="auth-submit auth-primary-btn"
              onClick={() => continueEnrolment()}
            >
              Continue
            </button>
            <button
              type="button"
              className="auth-secondary-btn"
              onClick={() => {
                setFullName("");
                continueEnrolment();
              }}
            >
              Skip
            </button>
          </div>
        </div>
      )}

      <button
        type="button"
        ref={scanBtnRef}
        className="auth-submit auth-primary-btn face-scan-btn"
        onClick={() => void start()}
        disabled={busy || phase === "name"}
        aria-describedby="face-status face-privacy"
        style={{ ["--face-dwell" as string]: `${Math.round(dwell * 100)}%` }}
      >
        {buttonLabel}
      </button>

      <p
        id="face-status"
        className="face-status"
        role={phase === "error" || phase === "exhausted" ? "alert" : "status"}
        aria-live="polite"
        data-face-message="true"
      >
        {scan.message}
      </p>

      {phase === "exhausted" && scan.message.startsWith("No face sign-in is set up") && (
        <div className="face-not-enrolled-actions" role="group" aria-label="Next steps">
          <button
            type="button"
            className="auth-submit auth-primary-btn"
            onClick={() => void start()}
          >
            Create an account
          </button>
          <button
            type="button"
            className="auth-secondary-btn"
            onClick={() => onExhausted?.()}
          >
            Use email
          </button>
        </div>
      )}

      {(phase === "error" || phase === "exhausted") &&
        !scan.message.startsWith("No face sign-in is set up") && (
        <button
          type="button"
          className="auth-secondary-btn face-retry-btn"
          onClick={() => {
            scan.reset();
            void start();
          }}
        >
          Try face sign-in again
        </button>
      )}

      <button type="button" className="auth-secondary-btn" onClick={() => setMuted((m) => !m)} aria-pressed={muted}>
        {muted ? "Unmute voice" : "Mute voice"}
      </button>
      <p className="face-privacy-line">{PRIVACY_LINE}</p>
      <p className="face-small" id="face-privacy">
        {DEVICE_LINE}
      </p>

      {showDebug && (
        <div className="face-debug" data-face-debug="true" aria-hidden="true">
          <span data-face-debug-similarity="true">
            similarity: {scan.debug.similarity === null ? "n/a" : scan.debug.similarity.toFixed(3)}
          </span>
          <span data-face-debug-blink="true">
            blink: {scan.debug.blink ? "closed (blink seen)" : "open"}
          </span>
          <span>face: {scan.debug.face ? "yes" : "no"}</span>
          <span>anti-spoof: {scan.debug.real === null ? "n/a" : scan.debug.real.toFixed(3)}</span>
          <span>threshold: {FACE_MATCH_THRESHOLD.toFixed(2)}</span>
          <span>blink: {scan.debug.blinkScore.toFixed(2)}</span>
          <span>fps: {scan.debug.fps}</span>
        </div>
      )}
    </section>
  );
}
