import { useServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useRef, useState } from "react";
import { closeCamera, loadFaceEngine, openCamera, type FaceFrame } from "./face-engine";
import { cosineSimilarity, FACE_MATCH_THRESHOLD } from "./face-match";
import { getFaceStore, type FaceTemplate } from "./face-store";
import { readDeviceAttempts, writeDeviceAttempts, lockoutMessage } from "./face-attempts";
import { averageEmbedding, evaluateCapture, matchesCapture, passiveEvidence, recordFailure, captureProgress, verificationBudgetExpired, withFaceTimeout, FACE_MODEL_TIMEOUT_MS, FACE_FRAME_TIMEOUT_MS, CAPTURE_INTERVAL_MS, CAPTURE_WINDOW_LIMIT, STEP_TIMEOUT_MS, type CaptureSample, type AttemptState } from "./face-capture";
import { faceChallenge, faceEnrollDevice, faceRegister, faceSignIn } from "@/lib/face-auth.functions";
import { createDeviceProofKey, signDeviceChallenge } from "./device-proof";
import type { AuthUser } from "@/lib/auth.functions";

export type FaceScanMode = "sign-in" | "sign-up" | "enroll";
export type FaceScanPhase = "idle" | "starting" | "positioning" | "capturing" | "checking" | "saving" | "success" | "error" | "exhausted" | "not-enrolled" | "upgrade-required" | "already-enrolled";
export type FaceScanDone =
  | { mode: "sign-in"; user: AuthUser }
  | { mode: "sign-up"; user: AuthUser }
  | { mode: "enroll"; userId: string | number };

const pause = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));
const emptyDebug = { similarity: null as number | null, meanSimilarity: null as number | null, brightness: null as number | null, sharpness: null as number | null, face: false, real: null as number | null, realAverage: null as number | null, realMin: null as number | null, realMax: null as number | null, realCount: 0, live: null as number | null, liveAverage: null as number | null, liveCount: 0, pairedCount: 0, livenessRoute: "not-verified" as "not-verified" | "both" | "strong-live", frames: 0, quality: 0, elapsedMs: 0, inferenceMs: 0 };

function frameIssue(frame: FaceFrame) {
  if ((frame.faces ?? 0) > 1) return "Only one person in the camera, please.";
  if (!frame.face || !frame.embedding?.length || frame.embedding.some((v) => !Number.isFinite(v)) || !frame.embedding.some(v => v !== 0)) return "No face seen. Make sure the camera can see you.";
  if (typeof frame.widthRatio === "number" && frame.widthRatio < 0.20) return "Move a little closer to the camera.";
  if (typeof frame.brightness === "number" && frame.brightness < 35) return "Find a little more light.";
  if (typeof frame.brightness === "number" && frame.brightness > 235) return "Move away from bright light.";
  if (typeof frame.sharpness === "number" && frame.sharpness < 2) return "The image is blurry. Try better lighting.";
  return null;
}

export function useFaceScan({ mode, fullName, accountId, onDone, onExhausted }: {
  mode: FaceScanMode;
  fullName?: string;
  accountId?: string | number | undefined;
  onDone: (result: FaceScanDone) => void;
  onExhausted?: () => void;
}) {
  const signInFn = useServerFn(faceSignIn);
  const challengeFn = useServerFn(faceChallenge);
  const registerFn = useServerFn(faceRegister);
  const enrollFn = useServerFn(faceEnrollDevice);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const generation = useRef(0);
  const running = useRef(false);
  const deadline = useRef(0);
  const refining = useRef(false);
  const attempts = useRef<AttemptState>({ failures: 0, until: 0 });
  const attemptTemplate = useRef<FaceTemplate | null>(null);
  const onDoneRef = useRef(onDone);
  const onExhaustedRef = useRef(onExhausted);
  onDoneRef.current = onDone;
  onExhaustedRef.current = onExhausted;
  const [phase, setPhase] = useState<FaceScanPhase>("idle");
  const [message, setMessage] = useState("");
  const [failures, setFailures] = useState(0);
  const [lockoutUntil, setLockoutUntil] = useState(0);
  const [active, setActive] = useState(false);
  const [landmarks, setLandmarks] = useState<{ x: number; y: number }[]>([]);
  const [debug, setDebug] = useState(emptyDebug);

  const closeResources = useCallback(() => {
    const video = videoRef.current;
    const stream = streamRef.current ?? (typeof MediaStream !== "undefined" && video?.srcObject instanceof MediaStream ? video.srcObject : null);
    closeCamera(stream, video);
    streamRef.current = null;
  }, []);

  const stop = useCallback(() => {
    ++generation.current;
    running.current = false;
    refining.current = false;
    closeResources();
    setActive(false);
    setLandmarks([]);
    setPhase("idle");
    setMessage("Camera off. You can start again.");
  }, [closeResources]);

  useEffect(() => {
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape" && running.current) stop(); };
    const hide = () => { if (document.hidden && running.current) stop(); };
    const pageHide = () => { if (running.current) stop(); };
    window.addEventListener("keydown", escape);
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", pageHide);
    return () => {
      ++generation.current;
      running.current = false;
      refining.current = false;
      closeResources();
      window.removeEventListener("keydown", escape);
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", pageHide);
    };
  }, [closeResources, stop]);

  const saveAttempts = useCallback((next: AttemptState) => {
    attempts.current = next;
    setFailures(next.failures);
    setLockoutUntil(next.until);
    try { if (attemptTemplate.current) writeDeviceAttempts(localStorage, attemptTemplate.current, next); } catch { /* memory fallback */ }
  }, []);

  useEffect(() => {
    if (phase !== "exhausted" || !lockoutUntil) return;
    const tick = () => {
      if (Date.now() >= lockoutUntil) {
        saveAttempts({ failures: 0, until: 0 });
        setPhase("idle");
        setMessage("Face unlock is ready. You can scan again.");
      } else setMessage(lockoutMessage(lockoutUntil, Date.now()));
    };
    tick();
    const interval = window.setInterval(tick, 1000);
    return () => window.clearInterval(interval);
  }, [phase, lockoutUntil, saveAttempts]);

  const moreTime = useCallback(() => {
    if (!running.current) return;
    if (refining.current) { setMessage("Capture complete. Finishing verification; no extra movement needed."); return; }
    deadline.current = Date.now() + STEP_TIMEOUT_MS;
    setMessage("More time added. Look at the camera when ready.");
  }, []);

  const start = useCallback(async () => {
    if (running.current || !videoRef.current) return;
    const video = videoRef.current;
    const id = ++generation.current;
    running.current = true;
    refining.current = false;
    const current = () => generation.current === id && running.current;
    setDebug(emptyDebug);
    setLandmarks([]);
    setPhase("starting");
    setMessage("Checking Face unlock on this device.");
    const finishCamera = () => {
      closeResources();
      setActive(false);
      setLandmarks([]);
    };
    const finish = (next: FaceScanPhase, text: string) => {
      if (!current()) return;
      finishCamera();
      running.current = false;
      refining.current = false;
      setPhase(next);
      setMessage(text);
    };
    const mismatch = () => {
      if (mode !== "sign-in") {
        finish("error", "The capture was inconsistent. Let’s try another scan with even lighting.");
        return;
      }
      const next = recordFailure(attempts.current, Date.now());
      saveAttempts(next);
      if (next.until > Date.now()) {
        finish("exhausted", lockoutMessage(next.until, Date.now()));
        onExhaustedRef.current?.();
      } else finish("error", "This face did not match. Try again or use email.");
    };

    let stage = "storage";
    try {
      if (typeof indexedDB === "undefined") { finish("error", "This browser cannot save Face unlock. Use email instead."); return; }
      const store = getFaceStore();
      const template = await store.get();
      if (!current()) return;
      if (mode === "sign-in") {
        if (!template?.deviceKey || !template.embedding.length) {
          finish("not-enrolled", "No Face unlock is saved on this device yet.");
          return;
        }
        attemptTemplate.current = template;
        try { attempts.current = readDeviceAttempts(localStorage, template, Date.now()); } catch { /* memory fallback */ }
        setFailures(attempts.current.failures);
        setLockoutUntil(attempts.current.until);
        if (attempts.current.until > Date.now()) {
          finish("exhausted", lockoutMessage(attempts.current.until, Date.now()));
          onExhaustedRef.current?.();
          return;
        }
      }
      if (mode === "sign-in" && !template?.privateKey) {
        finish("upgrade-required", "Your existing account needs a one-time Face unlock upgrade. Sign in with your email and password, then enable Face unlock in your profile. If you have no recovery email, do not delete this enrollment.");
        return;
      }
      // The current storage is single-account. Never silently overwrite an existing account.
      if (mode === "enroll" && template?.deviceKey && String(template.userId) !== String(accountId)) {
        finish("error", "Face unlock belongs to another account on this device. Sign in to that account to remove it first.");
        return;
      }
      // Load the models while the camera opens, not after camera startup.
      // A model failure is captured even if the user has not answered the permission prompt.
      const engineTask = loadFaceEngine().then(engine => ({ engine, error: null }), error => ({ engine: null, error }));
      stage = "camera";
      setMessage("Allow camera access to begin.");
      const stream = await openCamera(video, current, (value) => { streamRef.current = value; if (current()) setActive(true); });
      if (!current()) { closeCamera(stream); return; }
      streamRef.current = stream;
      setActive(true);
      stage = "model";
      setMessage("Preparing the on-device face scanner.");
      const { engine, error: engineError } = await withFaceTimeout(engineTask, FACE_MODEL_TIMEOUT_MS);
      if (!current()) return;
      if (!engine) throw engineError ?? new Error("Face engine failed to load.");
      const scanner = engine;

      // Every capture uses fresh frames with its own deadline. Tremor and position
      // are not penalized; only clearly unusable frames are skipped.
      async function capture(label: string, expected?: number[]): Promise<CaptureSample[] | null> {
        deadline.current = Date.now() + STEP_TIMEOUT_MS;
        refining.current = false;
        setDebug(emptyDebug);
        setPhase("positioning");
        setMessage(label);
        let samples: CaptureSample[] = [];
        let lastVideoTime = -1;
        let lastSampleAt = 0;
        let lastInferenceAt = 0;
        let verificationStartedAt: number | null = null;
        let verificationFrames = 0;
        let issue = "We couldn't see a clear face. Adjust the camera and try again.";
        let lastEvaluation: ReturnType<typeof evaluateCapture> = "collecting";
        const rejectCapture = () => {
          if (lastEvaluation === "identity") mismatch();
          else finish("error", issue);
        };
        while (current()) {
          if (Date.now() > deadline.current || verificationBudgetExpired(verificationStartedAt, Date.now(), verificationFrames)) {
            rejectCapture();
            return null;
          }
          if (video.currentTime === lastVideoTime || video.readyState < 2 || Date.now() - lastInferenceAt < CAPTURE_INTERVAL_MS) { await pause(40); continue; }
          lastVideoTime = video.currentTime;
          lastInferenceAt = Date.now();
          let frame: FaceFrame;
          try { frame = await withFaceTimeout(scanner.detect(video), FACE_FRAME_TIMEOUT_MS); } catch {
            finish("error", "The face scanner could not read the camera in time. Try again, or refresh the page if it continues.");
            return null;
          }
          if (!current()) return null;
          const hint = frameIssue(frame);
          setLandmarks(hint ? [] : frame.landmarks ?? []);
          if (hint) {
            issue = hint;
            // A different person or missing face invalidates the current capture.
            if (!frame.face || (frame.faces ?? 0) > 1) { samples = []; lastSampleAt = 0; lastEvaluation = "collecting"; setDebug(emptyDebug); }
            setDebug(prev => ({ ...prev, brightness: frame.brightness ?? null, sharpness: frame.sharpness ?? null }));
            setMessage(hint);
            setPhase("positioning");
          } else if (frame.embedding && Date.now() - lastSampleAt >= CAPTURE_INTERVAL_MS) {
            lastSampleAt = Date.now();
            samples.push({ embedding: frame.embedding, blinking: frame.blinking, real: frame.real, live: frame.live, capturedAt: lastSampleAt });
            if (samples.length > CAPTURE_WINDOW_LIMIT) samples.shift();
            const evaluation = evaluateCapture(samples, expected);
            lastEvaluation = evaluation;
            const evidence = passiveEvidence(samples);
            const elapsed = lastSampleAt - (samples[0]?.capturedAt ?? lastSampleAt);
            setPhase(evaluation === "collecting" ? "capturing" : "checking");
            const progress = captureProgress(samples.length, elapsed);
            const mean = averageEmbedding(samples);
            const reference = expected ?? template?.embedding;
            setDebug({ face: true, brightness: frame.brightness ?? null, sharpness: frame.sharpness ?? null, meanSimilarity: mean && reference ? cosineSimilarity(mean, reference) : null, frames: samples.length, quality: progress, elapsedMs: elapsed, inferenceMs: lastSampleAt - lastInferenceAt,
              real: frame.real ?? null, realAverage: evidence.antispoof, realMin: evidence.min, realMax: evidence.max, realCount: evidence.scoreCount, live: frame.live ?? null, liveAverage: evidence.liveness, liveCount: evidence.liveCount, pairedCount: evidence.pairedCount, livenessRoute: evidence.route, similarity: expected ? cosineSimilarity(frame.embedding, expected) : template ? cosineSimilarity(frame.embedding, template.embedding) : null });
            if (evaluation === "ready") { refining.current = false; return samples; }
            if (evaluation !== "collecting") {
              refining.current = true;
              if (verificationStartedAt === null) verificationStartedAt = lastSampleAt;
              else verificationFrames += 1;
            }
            if (evaluation === "liveness") {
              issue = !evidence.liveCount || !evidence.scoreCount
                ? "The scanner did not receive both verification signals. Refresh and try again, or use email."
                : "Live face verification was inconclusive. Adjust the camera or use email to sign in.";
              setMessage("Capture complete. Verifying a live face…");
            } else if (evaluation === "identity") {
              issue = "This face did not match your saved enrollment.";
              setMessage("Live face verified. Checking your saved face…");
            } else if (evaluation === "quality") {
              issue = "We couldn't collect a consistent scan. Adjust the camera position and try again.";
              setMessage("Capture complete. Checking scan consistency…");
            } else {
              issue = "We couldn't collect enough clear frames. Try again.";
              setMessage(label);
            }
          }
          if (verificationBudgetExpired(verificationStartedAt, Date.now(), verificationFrames)) {
            rejectCapture();
            return null;
          }
          await pause(40);
        }
        return null;
      }

      stage = "capture";
      const first = await capture("Look toward the camera whenever you're ready.", mode === "sign-in" ? template!.embedding : undefined);
      if (!first || !current()) return;
      let embedding = averageEmbedding(first);
      if (!embedding) { mismatch(); return; }
      setPhase("checking");
      setMessage("Live face verified. Checking identity.");
      if (mode === "sign-in") {
        // The same rolling window must satisfy both identity and liveness.
        if (!matchesCapture(first, template!.embedding)) { mismatch(); return; }
      } else {
        if (mode === "sign-up" && template?.deviceKey) {
          const existing = cosineSimilarity(embedding, template.embedding) >= FACE_MATCH_THRESHOLD;
          finish("already-enrolled", existing ? "This face is already linked to an account. Sign in instead." : "This device already has Face unlock. Use email or sign in to the existing account.");
          return;
        }
        // Include all independently verified windows in the final enrollment template.
        const enrollmentSamples = [...first];
        for (let i = 1; i <= 2; i += 1) {
          const verification = await capture("Confirming your face (" + i + " of 2).", embedding);
          if (!verification || !current()) return;
          enrollmentSamples.push(...verification);
        }
        embedding = averageEmbedding(enrollmentSamples);
        if (!embedding) { mismatch(); return; }
      }
      if (!current()) return;
      finishCamera();
      setPhase("saving");
      setMessage(mode === "sign-up" ? "Creating your account." : "Finishing Face unlock.");
      stage = "server";
      if (mode === "sign-in") {
        const deviceKey = template!.deviceKey!;
        setMessage("Face matched. Verifying this device securely…");
        const request = await challengeFn({ data: { deviceKey } });
        if (!current()) return;
        if (!request.ok || !request.challenge) { finish("error", request.error || "Device verification is unavailable. Use email and re-enroll."); return; }
        const signature = await signDeviceChallenge(template!.privateKey!, request.challenge);
        if (!current()) return;
        setMessage("Device proof ready. Signing you in…");
        const res = await signInFn({ data: { deviceKey, challenge: request.challenge, signature } });
        if (!current()) return;
        if (!res.ok || !res.user) { finish("error", res.error || "Face unlock is unavailable. Sign in with email."); return; }
        const user = res.user;
        saveAttempts({ failures: 0, until: 0 });
        finish("success", "Welcome back, " + user.fullName + ".");
        onDoneRef.current({ mode: "sign-in", user });
        return;
      }
      const proof = await createDeviceProofKey();
      if (!current()) return;
      if (mode === "sign-up") {
        const res = await registerFn({ data: { fullName: fullName?.trim() || "Nirbandha member", publicKey: proof.publicKey } });
        if (!current()) return;
        if (!res.ok || !res.user || !res.deviceKey) { finish("error", "Could not create your account. Use email."); return; }
        const enrollment = { embedding, userId: res.user.id, deviceKey: res.deviceKey, privateKey: proof.privateKey, createdAt: new Date().toISOString() };
        await store.set(enrollment);
        attemptTemplate.current = enrollment;
        saveAttempts({ failures: 0, until: 0 });
        if (!current()) return;
        finish("success", "Your account is ready. Add email and password in your profile to recover it.");
        onDoneRef.current({ mode: "sign-up", user: res.user });
        return;
      }
      const res = await enrollFn({ data: { publicKey: proof.publicKey } });
      if (!current()) return;
      if (!res.ok || !res.deviceKey || res.userId === undefined) { finish("error", "Could not turn on Face unlock. Try again."); return; }
      const enrollment = { embedding, userId: res.userId, deviceKey: res.deviceKey, privateKey: proof.privateKey, createdAt: new Date().toISOString() };
      await store.set(enrollment);
      attemptTemplate.current = enrollment;
      saveAttempts({ failures: 0, until: 0 });
      if (!current()) return;
      finish("success", "Face unlock is on for this device.");
      onDoneRef.current({ mode: "enroll", userId: res.userId });
    } catch (error) {
      if (!current()) return;
      const name = error instanceof Error ? error.name : "";
      const message = error instanceof Error ? error.message : "";
      finish("error", stage === "camera"
        ? /NotAllowed|Permission|denied|blocked/i.test(name + " " + message)
          ? "Camera access is blocked. Allow camera access in your browser or use email."
          : "No camera is available. Connect a camera or use email."
        : stage === "storage" ? "Local face storage is unavailable. Use email instead."
          : stage === "model" ? "The face scanner could not load. Try again or use email."
            : "Face unlock could not finish. Try again or use email.");
    }
  }, [accountId, challengeFn, closeResources, enrollFn, fullName, mode, registerFn, saveAttempts, signInFn]);

  return { videoRef, phase, message, failures, active, landmarks, debug, start, stop, moreTime,
    busy: ["starting", "positioning", "capturing", "checking", "saving", "success"].includes(phase) && running.current };
}
