import { Check, CameraOff, LockKeyhole, Mic, ScanFace } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useAuth } from "@/lib/auth-context";
import { useFaceScan } from "@/lib/face/use-face-scan";
import { FACE_MATCH_THRESHOLD } from "@/lib/face/face-match";
import { MIN_REAL_CONFIDENCE, MIN_LIVE_CONFIDENCE, STRONG_LIVE_CONFIDENCE } from "@/lib/face/face-capture";
import "./face-unlock.css";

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


function FaceMesh({ landmarks }: { landmarks: { x: number; y: number }[] }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const frame = requestAnimationFrame(() => {
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "#baf9ae";
      for (const { x, y } of landmarks) {
        if (x < 0 || y < 0 || x > 1 || y > 1) continue;
        ctx.beginPath();
        ctx.arc(x * canvas.width, y * canvas.height, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [landmarks]);
  return <canvas ref={ref} width={640} height={480} className="face-live-mesh" aria-hidden="true" />;
}

export function FaceAuthCard({ mode, onExhausted, onCreateAccount, onUseEmail, onSignIn, intro }: {
  mode: "login" | "register";
  redirect?: string | undefined;
  onExhausted?: () => void;
  onCreateAccount?: () => void;
  onUseEmail?: () => void;
  onSignIn?: () => void;
  intro?: ReactNode;
}) {
  const { setAuthUser } = useAuth();
  const [fullName, setFullName] = useState("");
  const [voiceMsg, setVoiceMsg] = useState("");
  const [showDebug, setShowDebug] = useState(false);
  const [readSteps, setReadSteps] = useState(false);
  const scanBtnRef = useRef<HTMLButtonElement | null>(null);
  const scan = useFaceScan({
    mode: mode === "login" ? "sign-in" : "sign-up",
    fullName,
    onDone: (result) => { if (result.mode !== "enroll") setAuthUser(result.user); },
    onExhausted: () => onExhausted?.(),
  });

  useEffect(() => {
    setShowDebug(new URLSearchParams(window.location.search).get("debug") === "face");
    try { setReadSteps(localStorage.getItem("nirbandha:face-read-steps") === "true"); } catch { /* no storage */ }
    scanBtnRef.current?.focus();
  }, []);
  useEffect(() => {
    if (["error", "not-enrolled", "already-enrolled", "upgrade-required", "exhausted"].includes(scan.phase)) scanBtnRef.current?.focus();
  }, [scan.phase]);
  useEffect(() => {
    if (!readSteps || !scan.message || !window.speechSynthesis) return;
    try {
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(new SpeechSynthesisUtterance(scan.message));
    } catch { /* live text remains available */ }
    return () => window.speechSynthesis.cancel();
  }, [readSteps, scan.message]);

  const failure = ["error", "not-enrolled", "exhausted", "upgrade-required", "already-enrolled"].includes(scan.phase);
  const retryAllowed = scan.phase === "idle" || scan.phase === "error";
  const success = scan.phase === "success";
  const canStart = !scan.busy && !success && retryAllowed;
  const cameraPending = scan.phase === "starting";
  const cameraOn = scan.active || cameraPending;
  const checking = scan.phase === "saving";
  const status = scan.message || (mode === "login"
    ? "Use Face unlock on a device you have already set up."
    : "Your face is processed on this device. Add email and password later for recovery.");
  return (
    <section className="face-card face-unlock-panel" aria-labelledby="face-card-heading" data-face-card={mode} data-face-phase={scan.phase}>
      {intro && <div className="auth-face-intro">{intro}</div>}
      <h3 id="face-card-heading" className="sr-only">{mode === "login" ? "Face unlock" : "Create an account with Face unlock"}</h3>
      {mode === "register" && !scan.busy && (
        <div className="face-name-field">
          <label htmlFor="face-name">Name (optional)</label>
          <div className="face-name-row">
            <input id="face-name" className="face-name-input" autoComplete="name" placeholder="Your name" value={fullName} maxLength={100} onChange={(event) => setFullName(event.target.value)} />
            <VoiceNameButton onName={setFullName} onMessage={setVoiceMsg} />
          </div>
          {voiceMsg ? <p className="face-small" role="status">{voiceMsg}</p> : null}
        </div>
      )}

      <div className="face-portal" data-illustration={!scan.active && !success ? "true" : "false"} data-camera={scan.active ? "on" : "off"} data-complete={success ? "true" : "false"}>
        <video ref={scan.videoRef} className="face-preview-video face-video" muted playsInline aria-hidden="true" data-face-active={scan.active ? "true" : "false"} />
        {scan.active ? <FaceMesh landmarks={scan.landmarks} /> : (
          <div className="face-portal-icon" aria-hidden="true">{success ? <Check size={62} strokeWidth={1.5} /> : <><ScanFace className="face-illustration-fallback" size={68} strokeWidth={1.3} /><span className="face-illustration-art" /><span className="face-illustration-sweep" /></>}</div>
        )}
        <div className="face-corners" aria-hidden="true"><i/><i/><i/><i/></div>
        {scan.active ? <span className="face-scan-line" aria-hidden="true" /> : null}
        {!intro && <div className="face-portal-indicator">
          <span className="face-portal-dot" />{success ? "Complete" : scan.active ? "Camera on" : cameraPending ? "Starting camera" : "Camera off"}
        </div>}
      </div>
      <p id="face-status" className="face-status" role={failure ? "alert" : "status"} aria-live="polite" data-face-message="true">{status}</p>
      {intro && <div className="face-portal-indicator face-portal-indicator--stage" data-camera={scan.active ? "on" : "off"} data-complete={success ? "true" : "false"} aria-live="polite">
        <span className="face-portal-dot" />{success ? "Complete" : scan.active ? "Camera on" : cameraPending ? "Starting camera" : "Camera off"}
      </div>}
      {(scan.active || checking) && (
        scan.phase === "checking" || scan.phase === "saving" ? (
          <div className="face-capture-progress face-verification-progress" role="progressbar" aria-label={checking ? "Completing secure sign-in" : "Verifying face"} aria-valuetext={checking ? "Checking device proof and account" : "Capture complete; verification in progress"}>
            <span />
          </div>
        ) : (
          <div className="face-capture-progress" role="progressbar" aria-label="Face capture progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(scan.debug.quality)}>
            <span style={{ width: scan.debug.quality + "%" }} />
          </div>
        )
      )}

      {canStart ? (
        <div className="face-entry-actions" data-entry-paired={intro && onUseEmail && mode === "login" ? "true" : "false"}>
          <button type="button" ref={scanBtnRef} className="auth-submit auth-primary-btn face-scan-btn" onClick={() => void scan.start()} aria-describedby="face-status face-privacy" aria-label={!failure && mode === "login" && intro ? "Use my face — Start Face unlock" : undefined}>
            <ScanFace size={20} aria-hidden="true" />
            {failure ? "Try Face unlock again" : mode === "login" ? (intro ? "Use my face" : "Start Face unlock") : "Create account with Face unlock"}
          </button>
          {intro && onUseEmail ? <button type="button" className="auth-secondary-btn face-email-btn" onClick={onUseEmail}>Use email</button> : null}
        </div>
      ) : null}
      {intro && onUseEmail && !canStart && !success && !checking && (!failure || scan.phase === "already-enrolled") ? (
        <button type="button" className="auth-secondary-btn face-email-btn" onClick={onUseEmail}>Use email</button>
      ) : null}
      {cameraOn ? (
        <div className="face-scan-actions">
          <button type="button" className="auth-secondary-btn" onClick={scan.stop}><CameraOff size={18} aria-hidden="true" /> Turn camera off</button>
          {scan.active && (scan.phase === "positioning" || scan.phase === "capturing") ? <button type="button" className="auth-secondary-btn" onClick={scan.moreTime}>Need more time?</button> : null}
        </div>
      ) : null}
      
      {scan.phase === "not-enrolled" ? (
        <button type="button" ref={scanBtnRef} className="auth-submit auth-primary-btn" onClick={onCreateAccount}>Create an account</button>
      ) : null}
      {mode === "register" && scan.phase === "already-enrolled" ? <button type="button" ref={scan.phase === "already-enrolled" ? scanBtnRef : undefined} className={scan.phase === "already-enrolled" ? "auth-submit auth-primary-btn" : "auth-secondary-btn"} onClick={onSignIn}>Sign in instead</button> : null}
      {failure && scan.phase !== "already-enrolled" && scan.phase !== "error" ? <button type="button" ref={scan.phase === "upgrade-required" || scan.phase === "exhausted" ? scanBtnRef : undefined} className={scan.phase === "upgrade-required" ? "auth-submit auth-primary-btn" : "auth-secondary-btn face-fallback-btn"} onClick={onUseEmail}>{scan.phase === "upgrade-required" ? "Sign in with email to upgrade" : "Use email instead"}</button> : null}
      <label className="face-read-steps">
        <input type="checkbox" checked={readSteps} onChange={(event) => {
          const enabled = event.target.checked;
          setReadSteps(enabled);
          try { localStorage.setItem("nirbandha:face-read-steps", String(enabled)); } catch { /* optional */ }
        }} />
        Read steps aloud
      </label>
      <p className="face-privacy-line" id="face-privacy"><LockKeyhole size={15} aria-hidden="true" /> Face images and templates stay on this device.</p>
      {(showDebug || scan.phase === "error") && <details open={showDebug || undefined} className="face-diagnostic"><summary className="min-h-11 cursor-pointer text-sm">Scan diagnostics</summary><div className="face-debug" data-face-debug="true">
        <span data-face-debug-similarity="true">similarity: {scan.debug.similarity?.toFixed(3) ?? "n/a"}</span>
        <span>mean similarity: {scan.debug.meanSimilarity?.toFixed(3) ?? "n/a"}</span><span>face light: {scan.debug.brightness?.toFixed(0) ?? "n/a"}</span><span>face sharpness: {scan.debug.sharpness?.toFixed(1) ?? "n/a"}</span><span>PAD input: normalized real / BGR live</span><span>frames: {scan.debug.frames}</span><span>capture progress: {scan.debug.quality.toFixed(0)}%</span><span>capture time: {(scan.debug.elapsedMs / 1000).toFixed(1)}s</span><span>last inference: {scan.debug.inferenceMs}ms</span>
        <span>anti-spoof: {scan.debug.real?.toFixed(3) ?? "n/a"}</span><span>average: {scan.debug.realAverage?.toFixed(3) ?? "n/a"}</span><span>range: {scan.debug.realMin?.toFixed(3) ?? "n/a"}–{scan.debug.realMax?.toFixed(3) ?? "n/a"}</span><span>score samples: {scan.debug.realCount}</span><span>camera-liveness: {scan.debug.live?.toFixed(3) ?? "n/a"}</span><span>live average: {scan.debug.liveAverage?.toFixed(3) ?? "n/a"}</span><span>paired samples: {scan.debug.pairedCount}</span><span>verification: {scan.debug.livenessRoute}</span><span>real strong: {MIN_REAL_CONFIDENCE.toFixed(2)}</span><span>live threshold: {MIN_LIVE_CONFIDENCE.toFixed(2)} / {STRONG_LIVE_CONFIDENCE.toFixed(2)}</span><span>match threshold: {FACE_MATCH_THRESHOLD.toFixed(2)}</span>
      </div></details>}
    </section>
  );
}
