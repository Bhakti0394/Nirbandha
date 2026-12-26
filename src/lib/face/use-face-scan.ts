import { useServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useRef, useState } from "react";
import { closeCamera, loadFaceEngine, openCamera } from "./face-engine";
import { cosineSimilarity, isFaceMatch } from "./face-match";
import { getFaceStore } from "./face-store";
import { faceEnrollDevice, faceRegister, faceSignIn } from "@/lib/face-auth.functions";
import type { AuthUser } from "@/lib/auth.functions";

export type FaceScanMode = "sign-in" | "sign-up" | "enroll";
export type FaceScanPhase =
  "idle" | "starting" | "scanning" | "blink" | "saving" | "success" | "error" | "exhausted" | "name";

export type FaceScanDone =
  | { mode: "sign-in"; user: AuthUser }
  | { mode: "sign-up"; user: AuthUser }
  | { mode: "enroll"; userId: string | number };

const FACING_TIMEOUT_MS = 25_000;
const BLINK_TIMEOUT_MS = 12_000;
const MISMATCH_COOLDOWN_MS = 1_200;

function messageFor(phase: FaceScanPhase, mode: FaceScanMode): string {
  switch (phase) {
    case "starting":
      return "Turning on the camera.";
    case "scanning":
      return "Look at the camera and keep your whole face in the ring.";
    case "blink":
      return "Blink once to confirm you are a person.";
    case "saving":
      return mode === "sign-up" ? "Creating your profile." : "Finishing face sign-in.";
    case "success":
      return mode === "sign-up"
        ? "Your profile is ready. Face sign-in is on for this device."
        : mode === "enroll"
          ? "Face sign-in is on for this device."
          : "Signed in. Continuing to your page.";
    case "name":
      return "What should we call you?";
    case "exhausted":
      return "Face sign-in did not work 3 times. Use your email and password below.";
    case "error":
      return "";
    default:
      return "";
  }
}

export function useFaceScan({
  mode,
  fullName,
  onDone,
  onExhausted,
}: {
  mode: FaceScanMode;
  fullName?: string;
  onDone: (result: FaceScanDone) => void;
  onExhausted?: () => void;
}) {
  const signInFn = useServerFn(faceSignIn);
  const registerFn = useServerFn(faceRegister);
  const enrollFn = useServerFn(faceEnrollDevice);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const cancelledRef = useRef(false);
  const failuresRef = useRef(0);
  const runningRef = useRef(false);
  const nameResolverRef = useRef<(() => void) | null>(null);
  const fullNameRef = useRef(fullName);
  const onDoneRef = useRef(onDone);
  const onExhaustedRef = useRef(onExhausted);
  fullNameRef.current = fullName;
  onDoneRef.current = onDone;
  onExhaustedRef.current = onExhausted;

  const [phase, setPhase] = useState<FaceScanPhase>("idle");
  const [message, setMessage] = useState("");
  const [failures, setFailures] = useState(0);
  const [active, setActive] = useState(false);
  const [debug, setDebug] = useState<{
    similarity: number | null;
    blink: boolean;
    face: boolean;
    real: number | null;
  }>({ similarity: null, blink: false, face: false, real: null });

  const stop = useCallback(() => {
    runningRef.current = false;
    closeCamera(streamRef.current, videoRef.current);
    streamRef.current = null;
    setActive(false);
  }, []);

  useEffect(
    () => () => {
      cancelledRef.current = true;
      runningRef.current = false;
      closeCamera(streamRef.current, videoRef.current);
    },
    [],
  );

  const fail = useCallback(
    (text: string, next: FaceScanPhase = "error") => {
      stop();
      setPhase(next);
      setMessage(text);
    },
    [stop],
  );

  const start = useCallback(async () => {
    if (runningRef.current) return;
    const video = videoRef.current;
    if (!video) return;
    runningRef.current = true;
    cancelledRef.current = false;
    let stageLabel = "click";
    console.log("face: click", mode);
    setPhase("starting");
    setMessage(messageFor("starting", mode));
    setActive(true);

    let stream: MediaStream | null = null;
    try {
      const store = getFaceStore();
      const template = mode === "sign-in" ? await store.get() : null;
      stageLabel = "camera";
      // The camera opens only here, after the user activated the face card.
      stream = await openCamera(video);
      console.log("face: camera granted");
      streamRef.current = stream;
      if (cancelledRef.current) {
        stop();
        return;
      }
      stageLabel = "model";
      const engine = await loadFaceEngine();
      console.log("face: model loaded");

      setPhase("scanning");
      setMessage(messageFor("scanning", mode));
      let stage: "scanning" | "blink" = "scanning";
      let liveEmbedding: number[] | null = null;
      let faceDetectedLogged = false;
      let stageSince = Date.now();
      let lastMismatchAt = 0;

      while (runningRef.current && !cancelledRef.current) {
        let frame;
        try {
          frame = await engine.detect(video);
        } catch {
          frame = { face: false, blinking: false };
        }
        if (!runningRef.current || cancelledRef.current) break;
        const now = Date.now();
        const similarity =
          mode === "sign-in" && template && frame.embedding?.length
            ? cosineSimilarity(frame.embedding, template.embedding)
            : null;

        setDebug({
          similarity,
          blink: Boolean(frame.blinking),
          face: Boolean(frame.face),
          real: typeof frame.real === "number" ? frame.real : null,
        });

        if (stage === "scanning") {
          stageLabel = "scanning";
          if (frame.face && frame.embedding?.length && !faceDetectedLogged) {
            faceDetectedLogged = true;
            console.log("face: face detected");
          }
          if (!frame.face || !frame.embedding?.length) {
            if (now - stageSince > FACING_TIMEOUT_MS) {
              setFailures(failuresRef.current);
              fail(
                "We could not see a face. Select the face card and try again, and keep your whole face in the ring.",
              );
              return;
            }
          } else if (mode === "sign-in" && template) {
            if (isFaceMatch(frame.embedding, template.embedding)) {
              liveEmbedding = frame.embedding;
              stage = "blink";
              stageSince = now;
              console.log("face: blink");
              setPhase("blink");
              setMessage(messageFor("blink", mode));
            } else if (now - lastMismatchAt > MISMATCH_COOLDOWN_MS) {
              lastMismatchAt = now;
              failuresRef.current += 1;
              setFailures(failuresRef.current);
              if (failuresRef.current >= 3) {
                setPhase("exhausted");
                setMessage(messageFor("exhausted", mode));
                stop();
                onExhaustedRef.current?.();
                return;
              }
              setMessage("That face does not match this device. Look at the camera and try again.");
            }
          } else {
            liveEmbedding = frame.embedding;
            stage = "blink";
            stageSince = now;
            setPhase("blink");
            setMessage(messageFor("blink", mode));
          }
        } else if (stage === "blink") {
          if (frame.face && frame.blinking) {
            if (typeof frame.real === "number" && frame.real < 0.5) {
              setMessage("A photo or screen may be in front of the camera. Use the real camera.");
            } else {
              setPhase("saving");
              setMessage(messageFor("saving", mode));
              break;
            }
          }
          if (now - stageSince > BLINK_TIMEOUT_MS) {
            stage = "scanning";
            stageSince = now;
            liveEmbedding = null;
            setPhase("scanning");
            setMessage("We did not see a blink. Look at the camera, then blink once.");
          }
        }
        await new Promise((resolve) => setTimeout(resolve, 120));
      }

      if (!runningRef.current || cancelledRef.current || !liveEmbedding) {
        stop();
        return;
      }

      stop();
      // Enrolment path: no device key on this device (covers sign-up and
      // first-time face sign-in). Creates a face account and binds this device.
      const isEnrolment =
        mode === "sign-up" || (mode === "sign-in" && !template?.deviceKey);
      if (isEnrolment) {
        // Ask for a name after capture if one was not given.
        if (!fullNameRef.current?.trim()) {
          setPhase("name");
          setMessage(messageFor("name", mode));
          await new Promise<void>((resolve) => {
            nameResolverRef.current = resolve;
          });
          nameResolverRef.current = null;
        }
        const enrolName = fullNameRef.current?.trim() || "Face account";
        stageLabel = "server";
        const res = await registerFn({ data: { fullName: enrolName } });
        console.log("face: server response", res);
        if (!res.ok || !res.user || !res.deviceKey) {
          stageLabel = "server";
          fail(res.error ?? "We could not create your profile. Try again.");
          return;
        }
        stageLabel = "embedding-save";
        await store.set({
          embedding: liveEmbedding,
          userId: res.user.id,
          deviceKey: res.deviceKey,
          createdAt: new Date().toISOString(),
        });
        console.log("face: embedding saved");
        failuresRef.current = 0;
        setFailures(0);
        setPhase("success");
        setMessage(messageFor("success", mode));
        onDoneRef.current({ mode: "sign-up", user: res.user });
        return;
      }

      if (mode === "sign-in") {
        stageLabel = "server";
        const res = await signInFn({ data: { deviceKey: template!.deviceKey! } });
        console.log("face: server response", res);
        if (!res.ok || !res.user) {
          fail(res.error ?? "Face sign-in did not work. Use your email and password below.");
          return;
        }
        failuresRef.current = 0;
        setFailures(0);
        setPhase("success");
        setMessage(messageFor("success", mode));
        onDoneRef.current({ mode: "sign-in", user: res.user });
        return;
      }

      const res = await enrollFn({ data: {} });
      console.log("face: server response", res);
      if (!res.ok || !res.deviceKey || res.userId === undefined) {
        fail(res.error ?? "We could not turn on face sign-in. Try again.");
        return;
      }
      stageLabel = "embedding-save";
      await store.set({
        embedding: liveEmbedding,
        userId: res.userId,
        deviceKey: res.deviceKey,
        createdAt: new Date().toISOString(),
      });
      console.log("face: embedding saved");
      setPhase("success");
      setMessage(messageFor("success", mode));
      onDoneRef.current({ mode: "enroll", userId: res.userId });
    } catch (error) {
      const details = error instanceof Error ? error.message : String(error);
      console.error("face: failure at", stageLabel, details);
      if (/permission|denied|notallowed/i.test(details)) {
        fail(
          `Stage "${stageLabel}" failed: Camera access is blocked. Allow the camera in your browser, or use email and password below. (${details})`,
        );
      } else {
        fail(`Stage "${stageLabel}" failed: ${details || "Face sign-in could not start."}`);
      }
    }
  }, [enrollFn, fail, mode, registerFn, signInFn, stop]);

  const reset = useCallback(() => {
    failuresRef.current = 0;
    setFailures(0);
    setPhase("idle");
    setMessage("");
  }, []);

  const continueEnrolment = useCallback(() => {
    nameResolverRef.current?.();
    nameResolverRef.current = null;
  }, []);

  return {
    videoRef,
    phase,
    message,
    failures,
    active,
    debug,
    busy: phase === "starting" || phase === "scanning" || phase === "blink" || phase === "saving",
    start,
    stop,
    reset,
    continueEnrolment,
  };
}
