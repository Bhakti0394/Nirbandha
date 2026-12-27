import { useServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useRef, useState } from "react";
import { closeCamera, loadFaceEngine, openCamera, type FaceFrame } from "./face-engine";
import { cosineSimilarity, FACE_MATCH_THRESHOLD } from "./face-match";
import { getFaceStore } from "./face-store";
import { averageEmbedding, captureComplete, matchesCapture, passiveEvidence, readAttempts, recordFailure, STEP_TIMEOUT_MS, type CaptureSample, type AttemptState } from "./face-capture";
import { faceChallenge, faceEnrollDevice, faceRegister, faceSignIn } from "@/lib/face-auth.functions";
import { createDeviceProofKey, signDeviceChallenge } from "./device-proof";
import type { AuthUser } from "@/lib/auth.functions";

export type FaceScanMode = "sign-in" | "sign-up" | "enroll";
export type FaceScanPhase = "idle" | "starting" | "positioning" | "capturing" | "checking" | "saving" | "success" | "error" | "exhausted" | "not-enrolled" | "upgrade-required" | "already-enrolled";
export type FaceScanDone =
  | { mode: "sign-in"; user: AuthUser }
  | { mode: "sign-up"; user: AuthUser }
  | { mode: "enroll"; userId: string | number };

const LOCKOUT_KEY = "nirbandha:face-attempts";
const pause = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));
const emptyDebug = { similarity: null as number | null, face: false, real: null as number | null, frames: 0, quality: 0 };

function frameIssue(frame: FaceFrame) {
  if ((frame.faces ?? 0) > 1) return "Only one person in the camera, please.";
  if (!frame.face || !frame.embedding?.length || frame.embedding.some((v) => !Number.isFinite(v))) return "No face seen. Make sure the camera can see you.";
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
  const timer = useRef<number | null>(null);
  const attempts = useRef<AttemptState>({ failures: 0, until: 0 });
  const onDoneRef = useRef(onDone);
  const onExhaustedRef = useRef(onExhausted);
  onDoneRef.current = onDone;
  onExhaustedRef.current = onExhausted;
  const [phase, setPhase] = useState<FaceScanPhase>("idle");
  const [message, setMessage] = useState("");
  const [failures, setFailures] = useState(0);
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
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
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
      if (timer.current !== null) window.clearTimeout(timer.current);
      closeResources();
      window.removeEventListener("keydown", escape);
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", pageHide);
    };
  }, [closeResources, stop]);

  const saveAttempts = useCallback((next: AttemptState) => {
    attempts.current = next;
    setFailures(next.failures);
    try { localStorage.setItem(LOCKOUT_KEY, JSON.stringify(next)); } catch { /* memory fallback */ }
  }, []);

  const moreTime = useCallback(() => {
    if (!running.current) return;
    deadline.current = Date.now() + STEP_TIMEOUT_MS;
    setMessage("More time added. Look at the camera when ready.");
  }, []);

  const start = useCallback(async () => {
    if (running.current || !videoRef.current) return;
    const video = videoRef.current;
    const id = ++generation.current;
    running.current = true;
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
      setPhase(next);
      setMessage(text);
    };
    const mismatch = () => {
      if (mode !== "sign-in") {
        finish("error", "Face unlock may not work well for you. Use email instead.");
        return;
      }
      const next = recordFailure(attempts.current, Date.now());
      saveAttempts(next);
      if (next.until > Date.now()) {
        finish("exhausted", "Face unlock is paused for 10 minutes after three unsuccessful attempts. Use email instead.");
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
        try { attempts.current = readAttempts(localStorage.getItem(LOCKOUT_KEY), Date.now()); } catch { /* memory fallback */ }
        setFailures(attempts.current.failures);
        if (attempts.current.until > Date.now()) {
          finish("exhausted", "Face unlock is paused. Use email instead.");
          onExhaustedRef.current?.();
          return;
        }
        if (!template?.deviceKey || !template.embedding.length) {
          finish("not-enrolled", "No Face unlock is saved on this device yet.");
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
      stage = "camera";
      setMessage("Allow camera access to begin.");
      const stream = await openCamera(video, current, (value) => { streamRef.current = value; if (current()) setActive(true); });
      if (!current()) { closeCamera(stream); return; }
      streamRef.current = stream;
      setActive(true);
      stage = "model";
      setMessage("Preparing the on-device face scanner.");
      const engine = await loadFaceEngine();
      if (!current()) return;

      // Every capture uses fresh frames with its own deadline. Tremor and position
      // are not penalized; only clearly unusable frames are skipped.
      async function capture(label: string): Promise<CaptureSample[] | null> {
        deadline.current = Date.now() + STEP_TIMEOUT_MS;
        setPhase("positioning");
        setMessage(label);
        let samples: CaptureSample[] = [];
        let firstAt = 0;
        let lastVideoTime = -1;
        let issue = "No face seen. Try again or use email.";
        while (current()) {
          if (Date.now() > deadline.current) {
            finish("error", issue + " Try again or use email.");
            return null;
          }
          if (video.currentTime === lastVideoTime || video.readyState < 2) { await pause(75); continue; }
          lastVideoTime = video.currentTime;
          let frame: FaceFrame;
          try { frame = await engine.detect(video); } catch {
            finish("error", "The face scanner could not read the camera. Try again or use email.");
            return null;
          }
          if (!current()) return null;
          const hint = frameIssue(frame);
          setLandmarks(hint ? [] : frame.landmarks ?? []);
          if (hint) {
            issue = hint;
            if ((frame.faces ?? 0) > 1) { samples = []; firstAt = 0; }
            setMessage(hint);
            setPhase("positioning");
          } else if (frame.embedding) {
            if (!firstAt) { firstAt = Date.now(); deadline.current = firstAt + STEP_TIMEOUT_MS; }
            const points = frame.landmarks ?? [];
            const center = points.length ? {
              x: points.reduce((s, pt) => s + pt.x, 0) / points.length,
              y: points.reduce((s, pt) => s + pt.y, 0) / points.length,
            } : undefined;
            const sample = { embedding: frame.embedding, blinking: frame.blinking, real: frame.real, center };
            // Keep the set bounded; accept the earliest reliable frames and fresh
            // later samples rather than forcing the person to hold a fixed pose.
            if (samples.length >= 16) samples.shift();
            samples.push(sample);
            setPhase("capturing");
            setMessage(label);
            issue = "We could not collect enough clear frames.";
            setDebug({ face: true, frames: samples.length, quality: Math.min(100, samples.length / 8 * 100),
              real: frame.real ?? null, similarity: template ? cosineSimilarity(frame.embedding, template.embedding) : null });
            if (captureComplete(samples, Date.now() - firstAt)) return samples;
          }
          await pause(75);
        }
        return null;
      }

      stage = "capture";
      const first = await capture("Look at the camera. No special movement needed.");
      if (!first || !current()) return;
      const embedding = averageEmbedding(first);
      if (!embedding) { mismatch(); return; }
      setPhase("checking");
      if (!passiveEvidence(first).positive) {
        if (mode === "sign-in") { mismatch(); return; }
        finish("error", "We could not confirm a live face. Try better lighting or use email.");
        return;
      }
      if (mode === "sign-in") {
        if (!matchesCapture(first, template!.embedding)) { mismatch(); return; }
      } else {
        if (mode === "sign-up" && template?.deviceKey) {
          const existing = cosineSimilarity(embedding, template.embedding) >= FACE_MATCH_THRESHOLD;
          finish("already-enrolled", existing ? "This face is already linked to an account. Sign in instead." : "This device already has Face unlock. Use email or sign in to the existing account.");
          return;
        }
        for (let i = 1; i <= 2; i += 1) {
          const verification = await capture("Checking your scan (" + i + " of 2).");
          if (!verification || !current()) return;
          const evidence = passiveEvidence(verification);
          if (!evidence.positive || !matchesCapture(verification, embedding)) { mismatch(); return; }
        }
      }
      if (!current()) return;
      finishCamera();
      setPhase("saving");
      setMessage(mode === "sign-up" ? "Creating your account." : "Finishing Face unlock.");
      stage = "server";
      if (mode === "sign-in") {
        const deviceKey = template!.deviceKey!;
        const request = await challengeFn({ data: { deviceKey } });
        if (!current()) return;
        if (!request.ok || !request.challenge) { finish("error", request.error || "Device verification is unavailable. Use email and re-enroll."); return; }
        const signature = await signDeviceChallenge(template!.privateKey!, request.challenge);
        if (!current()) return;
        const res = await signInFn({ data: { deviceKey, challenge: request.challenge, signature } });
        if (!current()) return;
        if (!res.ok || !res.user) { finish("error", res.error || "Face unlock is unavailable. Sign in with email."); return; }
        const user = res.user;
        saveAttempts({ failures: 0, until: 0 });
        setPhase("success");
        setMessage("Welcome back, " + user.fullName + ".");
        timer.current = window.setTimeout(() => {
          if (!current()) return;
          running.current = false;
          timer.current = null;
          onDoneRef.current({ mode: "sign-in", user });
        }, 900);
        return;
      }
      const proof = await createDeviceProofKey();
      if (!current()) return;
      if (mode === "sign-up") {
        const res = await registerFn({ data: { fullName: fullName?.trim() || "Nirbandha member", publicKey: proof.publicKey } });
        if (!current()) return;
        if (!res.ok || !res.user || !res.deviceKey) { finish("error", "Could not create your account. Use email."); return; }
        await store.set({ embedding, userId: res.user.id, deviceKey: res.deviceKey, privateKey: proof.privateKey, createdAt: new Date().toISOString() });
        if (!current()) return;
        finish("success", "Your account is ready. Add email and password in your profile to recover it.");
        onDoneRef.current({ mode: "sign-up", user: res.user });
        return;
      }
      const res = await enrollFn({ data: { publicKey: proof.publicKey } });
      if (!current()) return;
      if (!res.ok || !res.deviceKey || res.userId === undefined) { finish("error", "Could not turn on Face unlock. Try again."); return; }
      await store.set({ embedding, userId: res.userId, deviceKey: res.deviceKey, createdAt: new Date().toISOString() });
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
