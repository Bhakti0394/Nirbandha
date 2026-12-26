import { useNavigate } from "@tanstack/react-router";
import { Mic, ScanFace } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { DwellClicker } from "@/lib/gestures/dwell-clicker";
import { useAuth } from "@/lib/auth-context";
import { useFaceScan } from "@/lib/face/use-face-scan";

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
    <button type="button" className="face-voice-btn" onClick={listen} aria-pressed={listening}>
      <Mic className="size-4" aria-hidden="true" />
      {listening ? "Stop listening" : "Say your name"}
    </button>
  );
}

export function FaceAuthCard({
  mode,
  redirect,
}: {
  mode: "login" | "register";
  redirect?: string | undefined;
}) {
  const navigate = useNavigate();
  const { setAuthUser } = useAuth();
  const [fullName, setFullName] = useState("");
  const [voiceMsg, setVoiceMsg] = useState("");
  const [dwell, setDwell] = useState(0);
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
      window.setTimeout(() => document.getElementById("email")?.focus(), 0);
    },
  });

  const { start, busy, phase } = scan;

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
              : mode === "login"
                ? "Scan your face to sign in"
                : "Scan your face to create your profile";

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
      <p className="face-eyebrow">FACE SIGN-IN ON THIS DEVICE</p>
      <h1 id="face-card-heading" className="face-title">
        {title}
      </h1>

      {mode === "register" && (
        <div className="face-name-field">
          <label htmlFor="face-name">Your name (optional)</label>
          <div className="face-name-row">
            <input
              id="face-name"
              className="face-name-input"
              autoComplete="name"
              placeholder="Type your name, or say it"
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
        <button
          type="button"
          className="face-scan-btn"
          onClick={() => void start()}
          disabled={busy}
          aria-describedby="face-status face-privacy"
          style={{ ["--face-dwell" as string]: `${Math.round(dwell * 100)}%` }}
        >
          <span className="face-ring" aria-hidden="true">
            <ScanFace className="size-9" />
          </span>
          <span className="face-scan-label">{buttonLabel}</span>
        </button>
        <video
          ref={scan.videoRef}
          className="face-video"
          data-face-active={scan.active ? "true" : "false"}
          muted
          playsInline
          aria-hidden="true"
        />
      </div>

      <p
        id="face-status"
        className="face-status"
        role="status"
        aria-live="polite"
        data-face-message="true"
      >
        {scan.message}
      </p>

      {(phase === "error" || phase === "exhausted") && (
        <button
          type="button"
          className="face-retry-btn"
          onClick={() => {
            scan.reset();
            void start();
          }}
        >
          Try face sign-in again
        </button>
      )}

      <p className="face-privacy-line">{PRIVACY_LINE}</p>
      <p className="face-small" id="face-privacy">
        {DEVICE_LINE}
      </p>
    </section>
  );
}
