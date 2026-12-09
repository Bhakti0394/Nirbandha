import { useState, useEffect, useRef, useCallback } from "react";
import type {
  GestureConfig,
  HandControlStatus,
  HandPose,
  HandStatus,
  Landmark,
  PreferredHand,
} from "./types";
import { SMOOTHING_PROFILES } from "./types";
import { classifyHandPose, thumbIndexDistance } from "./hand-pose";
import { mapToScreen, midpoint } from "./pointer-mapping";
import { DwellClicker } from "./dwell-clicker";
import { PinchClickDetector, MIN_PINCH_MS } from "./pinch-click";
import {
  ScrollInertia,
  SCROLL_GAIN,
  findScrollableUnderPoint,
  scrollElementBy,
} from "./hand-scroll";
import { HandSnapResolver, setSnappedElement } from "./hand-snap";
import { getHandLandmarker, drawHandSkeleton } from "./hand-landmarker-wrapper";
import { pickHandIndex } from "./hand-selection";
import { OneEuroPointFilter, FixationDeadzone } from "@/lib/eye-tracking/one-euro-filter";
import { findGazeTarget } from "@/lib/eye-tracking/gaze-selection";
import { getScrollContainer } from "@/lib/hands-free/actions";

/** Inference is throttled to roughly 22 fps; rendering stays independent. */
const INFERENCE_INTERVAL_MS = 45;
/** How long a lost hand is tolerated before control pauses. */
const HAND_LOST_GRACE_MS = 350;
/** Pinch must be clearly pinched: this is the enter distance in settings. */
const PINCH_ENTER_DISTANCE = 0.06;
const CLICK_COOLDOWN_MS = 700;

export type HandCursorState = {
  visible: boolean;
  x: number;
  y: number;
  /** 0..1 fill of the dwell or pinch ring. */
  progress: number;
  pinching: boolean;
  frozen: boolean;
  snapped: boolean;
  label: string | null;
};

export type HandDebugInfo = {
  handDetected: boolean;
  /** Mirrored normalized fingertip, exactly as the camera sees it. */
  raw: { x: number; y: number } | null;
  mapped: { x: number; y: number } | null;
  smoothed: { x: number; y: number } | null;
  snapped: string | null;
  pose: HandPose;
  pinchDistance: number;
  pinching: boolean;
  controlStatus: HandControlStatus;
};

export type UseHandGesturesOptions = {
  config: GestureConfig;
};

export type UseHandGesturesReturn = {
  status: HandStatus;
  errorMessage: string | null;
  /** Mutable cursor, read by the overlay's animation frame. */
  cursorStateRef: React.RefObject<HandCursorState>;
  controlStatus: HandControlStatus;
  debugInfo: HandDebugInfo;
  announcement: string;
  restReminder: boolean;
  dismissRestReminder: () => void;
  isPaused: boolean;
  togglePause: () => void;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  stopHandMode: () => void;
  restartHandMode: () => void;
};

const EMPTY_CURSOR: HandCursorState = {
  visible: false,
  x: 0,
  y: 0,
  progress: 0,
  pinching: false,
  frozen: false,
  snapped: false,
  label: null,
};

export function useHandGestures({ config }: UseHandGesturesOptions): UseHandGesturesReturn {
  const [status, setStatus] = useState<HandStatus>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [isPaused, setIsPaused] = useState(false);
  const [controlStatus, setControlStatus] = useState<HandControlStatus>("paused");
  const [restReminder, setRestReminder] = useState(false);
  const [debugInfo, setDebugInfo] = useState<HandDebugInfo>({
    handDetected: false,
    raw: null,
    mapped: null,
    smoothed: null,
    snapped: null,
    pose: "none",
    pinchDistance: 0,
    pinching: false,
    controlStatus: "paused",
  });

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cursorStateRef = useRef<HandCursorState>({ ...EMPTY_CURSOR });

  const streamRef = useRef<MediaStream | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const lastVideoTime = useRef(-1);
  const lastInferenceRef = useRef(0);
  const lastDetectedRef = useRef(0);
  const lastHandIndexRef = useRef(-1);
  const slowFramesRef = useRef(0);

  const oneEuroRef = useRef(new OneEuroPointFilter());
  const deadzoneRef = useRef(new FixationDeadzone());
  const dwellRef = useRef(new DwellClicker());
  const pinchRef = useRef(new PinchClickDetector());
  const snapRef = useRef(new HandSnapResolver(220));
  const snappedElementRef = useRef<HTMLElement | null>(null);
  const scrollRef = useRef(new ScrollInertia());
  const twoFingerYRef = useRef<number | null>(null);
  const scrollContainerRef = useRef<HTMLElement | null>(null);
  const lastAnnouncedTargetRef = useRef<string | null>(null);
  const lastControlStatusRef = useRef<HandControlStatus>("paused");
  const lastDebugRef = useRef(0);
  const restStartRef = useRef(0);
  const restAnnouncedRef = useRef(false);
  const wasTwoFingerRef = useRef(false);
  const lastLandmarksRef = useRef<Landmark[] | null>(null);

  const configRef = useRef(config);
  configRef.current = config;
  const isPausedRef = useRef(isPaused);
  isPausedRef.current = isPaused;
  const statusRef = useRef(status);
  statusRef.current = status;

  // Enlarged targets and spacing are scoped to this attribute, so mouse and
  // keyboard layouts are untouched while Hand mode is off.
  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.dataset["handMode"] = config.enabled ? "true" : "false";
    return () => {
      document.documentElement.dataset["handMode"] = "false";
    };
  }, [config.enabled]);

  // Smoothing settings can change live; the filter and deadzone follow.
  useEffect(() => {
    const profile = SMOOTHING_PROFILES[config.smoothing] ?? SMOOTHING_PROFILES.medium;
    oneEuroRef.current.configure({ minCutoff: profile.minCutoff, beta: profile.beta });
    deadzoneRef.current.setRadius(profile.deadzonePx);
    dwellRef.current.configure({ dwellMs: config.dwellTimeMs });
  }, [config.smoothing, config.dwellTimeMs]);

  const clearCursor = useCallback(() => {
    cursorStateRef.current = { ...EMPTY_CURSOR };
    snappedElementRef.current = setSnappedElement(null, snappedElementRef.current);
    lastAnnouncedTargetRef.current = null;
  }, []);

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // A track can already be ended; nothing to do.
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (canvasRef.current) {
      const ctx = canvasRef.current.getContext("2d");
      ctx?.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
    }

    lastVideoTime.current = -1;
    lastInferenceRef.current = 0;
    lastDetectedRef.current = 0;
    lastHandIndexRef.current = -1;
    oneEuroRef.current.reset();
    deadzoneRef.current.reset();
    dwellRef.current.reset();
    pinchRef.current.reset();
    snapRef.current.invalidate();
    scrollRef.current.reset();
    twoFingerYRef.current = null;
    wasTwoFingerRef.current = false;
    restStartRef.current = 0;
    clearCursor();
    setControlStatus("paused");
    lastControlStatusRef.current = "paused";
  }, [clearCursor]);

  /** Clicks one control and honours the cooldown; returns its label. */
  const clickControl = useCallback((element: HTMLElement) => {
    const label =
      element.getAttribute("aria-label")?.trim() ||
      (element.innerText ?? element.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 40) ||
      element.tagName.toLowerCase();
    element.click();
    dwellRef.current.reset();
    scrollRef.current.reset();
    setAnnouncement(`Clicked: ${label}.`);
  }, []);

  const announceControlStatus = useCallback((next: HandControlStatus) => {
    if (lastControlStatusRef.current === next) return;
    lastControlStatusRef.current = next;
    setControlStatus(next);
    if (next === "scrolling") {
      setAnnouncement("Scrolling. Move two fingers up or down, then release.");
    } else if (next === "dwelling") {
      setAnnouncement("Dwelling. Hold still to click.");
    } else if (next === "tracking") {
      setAnnouncement("Tracking. Point at a control.");
    }
  }, []);

  const startDetectionLoop = useCallback(async () => {
    if (typeof window === "undefined" || !videoRef.current) return;

    try {
      setStatus("loading_model");
      const landmarker = await getHandLandmarker();
      setStatus(isPausedRef.current ? "paused" : "tracking");
      setErrorMessage(null);
      setAnnouncement(
        "Hand mode on. Point your index finger at the screen, hold still on a control to click, or use two fingers to scroll.",
      );

      const loop = () => {
        const video = videoRef.current;
        if (!video || video.paused || video.ended || !streamRef.current) {
          animFrameRef.current = requestAnimationFrame(loop);
          return;
        }

        const now = performance.now();
        const cfg = configRef.current;

        // Inertial glide from a finished two-finger scroll, independent of
        // whether a hand is still visible.
        if (scrollRef.current.isGliding) {
          const glide = scrollRef.current.step(now);
          scrollElementBy(scrollContainerRef.current, glide, getScrollContainer());
        }

        if (
          video.readyState >= 2 &&
          video.currentTime > 0 &&
          video.currentTime !== lastVideoTime.current &&
          now - lastInferenceRef.current >= INFERENCE_INTERVAL_MS
        ) {
          lastVideoTime.current = video.currentTime;
          lastInferenceRef.current = now;
          const inferenceStart = performance.now();

          try {
            const results = landmarker.detectForVideo(video, now);
            if (performance.now() - inferenceStart > 90) {
              slowFramesRef.current++;
              if (slowFramesRef.current > 12 && statusRef.current !== "low_performance") {
                setStatus("low_performance");
              }
            } else {
              slowFramesRef.current = Math.max(0, slowFramesRef.current - 1);
            }

            const hands = results.landmarks ?? [];
            const labels = (results.handednesses ?? []).map(
              (hand) => hand?.[0]?.categoryName ?? null,
            );
            const handIndex =
              hands.length === 0
                ? -1
                : hands.length === 1 || labels.length < 2
                  ? 0
                  : pickHandIndex(labels, cfg.preferredHand as PreferredHand);
            const landmarks =
              handIndex >= 0 ? (hands[handIndex] as Landmark[] | undefined) : undefined;

            if (landmarks && landmarks.length >= 21) {
              lastDetectedRef.current = now;
              lastLandmarksRef.current = landmarks;
              if (lastHandIndexRef.current !== handIndex) {
                lastHandIndexRef.current = handIndex;
                oneEuroRef.current.reset();
                deadzoneRef.current.reset();
              }
              if (!restStartRef.current) restStartRef.current = now;

              const indexTip = landmarks[8]!;
              const thumbTip = landmarks[4]!;
              const index2Tip = landmarks[12]!;

              const rawPinch = thumbIndexDistance(landmarks);
              const mapped = mapToScreen(
                { x: indexTip.x, y: indexTip.y },
                {
                  boxRatio: cfg.activeBoxRatio,
                  viewport: { width: window.innerWidth, height: window.innerHeight },
                },
              );

              // Pinch only takes over the cursor (freezing it for the click)
              // when pinch is the chosen click method. With dwell selected a
              // pinched hand still points normally.
              const usePinch = cfg.clickMethod === "pinch";
              if (!usePinch) pinchRef.current.reset();
              const pinch = usePinch
                ? pinchRef.current.update(rawPinch, now, {
                    enterThreshold: PINCH_ENTER_DISTANCE,
                    cursor: { x: mapped.x, y: mapped.y },
                    cooldownMs: CLICK_COOLDOWN_MS,
                  })
                : {
                    active: false,
                    started: false,
                    clicked: false,
                    distance: rawPinch,
                    point: null,
                    heldMs: 0,
                  };

              const pose = classifyHandPose(
                landmarks,
                usePinch ? { pinchActive: pinch.active } : {},
              );
              const handPaused = pose === "fist" || isPausedRef.current;

              // Filter the pointer. A frozen pinch keeps its click point, so
              // the ring stays exactly where the click will land.
              let cursorX = mapped.x;
              let cursorY = mapped.y;
              if (!pinch.active) {
                const filtered = oneEuroRef.current.filter(mapped.x, mapped.y, now);
                const steadied = deadzoneRef.current.update(filtered.x, filtered.y);
                cursorX = steadied.x;
                cursorY = steadied.y;
              }

              const frozenPoint = usePinch && pinch.active ? pinchRef.current.frozenPoint : null;
              if (frozenPoint) {
                cursorX = frozenPoint.x;
                cursorY = frozenPoint.y;
              }

              // Two-finger scroll pose. It owns the frame: no snapping, dwell
              // or pinch click while scrolling.
              const twoFinger = pose === "two_finger";
              if (twoFinger) {
                deadzoneRef.current.reset({ x: cursorX, y: cursorY });
                const midY = midpoint(
                  { x: indexTip.x, y: indexTip.y },
                  { x: index2Tip.x, y: index2Tip.y },
                ).y;
                const container = findScrollableUnderPoint(cursorX, cursorY);
                scrollContainerRef.current =
                  container ?? (getScrollContainer() as HTMLElement | null);
                if (twoFingerYRef.current !== null) {
                  const deltaNorm = midY - twoFingerYRef.current;
                  const deltaPx =
                    -(deltaNorm / Math.max(0.3, cfg.activeBoxRatio)) * window.innerHeight;
                  if (Math.abs(deltaNorm) > 0.0008) {
                    const applied = scrollRef.current.push(deltaPx * SCROLL_GAIN, now);
                    scrollElementBy(scrollContainerRef.current, applied, getScrollContainer());
                  }
                }
                twoFingerYRef.current = midY;
                wasTwoFingerRef.current = true;
                dwellRef.current.reset();
                snappedElementRef.current = setSnappedElement(null, snappedElementRef.current);
                lastAnnouncedTargetRef.current = null;
                announceControlStatus("scrolling");
                cursorStateRef.current = {
                  visible: !handPaused,
                  x: cursorX,
                  y: cursorY,
                  progress: 0,
                  pinching: pinch.active,
                  frozen: Boolean(frozenPoint),
                  snapped: false,
                  label: null,
                };
              } else {
                if (wasTwoFingerRef.current) {
                  wasTwoFingerRef.current = false;
                  twoFingerYRef.current = null;
                  scrollRef.current.release();
                }

                // Magnetic snap: choose the best control near the fingertip.
                const snap = handPaused
                  ? null
                  : snapRef.current.find(cursorX, cursorY, now, cfg.snapRadiusPx);
                snappedElementRef.current = setSnappedElement(
                  snap?.target.element ?? null,
                  snappedElementRef.current,
                );
                if (snap && snap.target.label !== lastAnnouncedTargetRef.current) {
                  lastAnnouncedTargetRef.current = snap.target.label;
                  setAnnouncement(`Highlighted: ${snap.target.label}.`);
                } else if (!snap) {
                  lastAnnouncedTargetRef.current = null;
                }

                let progress = 0;
                let clicked = false;

                if (!handPaused && cfg.clickMethod === "dwell" && snap) {
                  const dwell = dwellRef.current.update(
                    snap.target.label + "|" + String(snap.centerX),
                    cursorX,
                    cursorY,
                    now,
                    { dwellMs: cfg.dwellTimeMs, cooldownMs: CLICK_COOLDOWN_MS },
                  );
                  progress = dwell.progress;
                  if (dwell.activate) {
                    clickControl(snap.target.element);
                    clicked = true;
                  }
                } else if (!handPaused && cfg.clickMethod === "pinch") {
                  progress = Math.min(1, pinch.heldMs / Math.max(MIN_PINCH_MS * 2, 360));
                } else {
                  dwellRef.current.reset();
                }

                // Pinch click lands at the frozen point, even if the finger has
                // drifted while pinching.
                if (!handPaused && cfg.clickMethod === "pinch" && pinch.clicked && pinch.point) {
                  const frozenSnap = snapRef.current.find(
                    pinch.point.x,
                    pinch.point.y,
                    now,
                    cfg.snapRadiusPx,
                  );
                  const direct = findGazeTarget(pinch.point.x, pinch.point.y);
                  const targetElement = frozenSnap?.target.element ?? direct?.element ?? null;
                  if (targetElement) {
                    clickControl(targetElement);
                    clicked = true;
                  }
                }

                const effectiveStatus: HandControlStatus = handPaused
                  ? "paused"
                  : clicked || progress > 0
                    ? "dwelling"
                    : "tracking";
                announceControlStatus(effectiveStatus);

                cursorStateRef.current = {
                  visible: !handPaused,
                  x: cursorX,
                  y: cursorY,
                  progress,
                  pinching: pinch.active,
                  frozen: Boolean(frozenPoint),
                  snapped: Boolean(snap),
                  label: snap?.target.label ?? null,
                };
              }

              // Debug overlay, throttled so it cannot dominate renders.
              if (cfg.showDebugOverlay && now - lastDebugRef.current >= 150) {
                lastDebugRef.current = now;
                setDebugInfo({
                  handDetected: true,
                  raw: { x: 1 - indexTip.x, y: indexTip.y },
                  mapped: { x: mapped.x, y: mapped.y },
                  smoothed: { x: cursorX, y: cursorY },
                  snapped: snappedElementRef.current?.getAttribute("aria-label") ?? null,
                  pose,
                  pinchDistance: rawPinch,
                  pinching: pinch.active,
                  controlStatus: lastControlStatusRef.current,
                });
              }

              // Rest reminder after a long uninterrupted session.
              const minutes = cfg.restReminderMinutes;
              if (
                minutes > 0 &&
                restStartRef.current > 0 &&
                now - restStartRef.current >= minutes * 60_000 &&
                !restAnnouncedRef.current
              ) {
                restAnnouncedRef.current = true;
                setRestReminder(true);
                setAnnouncement(
                  `You have used Hand mode for ${minutes} minutes. Rest your arm, then dismiss this message to continue.`,
                );
              }
            } else if (now - lastDetectedRef.current > HAND_LOST_GRACE_MS) {
              lastHandIndexRef.current = -1;
              pinchRef.current.reset();
              dwellRef.current.reset();
              if (wasTwoFingerRef.current) {
                wasTwoFingerRef.current = false;
                twoFingerYRef.current = null;
                scrollRef.current.release();
              }
              snappedElementRef.current = setSnappedElement(null, snappedElementRef.current);
              lastAnnouncedTargetRef.current = null;
              clearCursor();
              announceControlStatus("paused");
              if (cfg.showDebugOverlay) {
                setDebugInfo((previous) =>
                  previous.handDetected
                    ? {
                        handDetected: false,
                        raw: null,
                        mapped: null,
                        smoothed: null,
                        snapped: null,
                        pose: "none",
                        pinchDistance: 0,
                        pinching: false,
                        controlStatus: "paused",
                      }
                    : previous,
                );
              }
            }
          } catch (frameError) {
            console.warn("Hand mode frame error:", frameError);
          }
        }

        if (canvasRef.current && cfg.showPreview) {
          const canvas = canvasRef.current;
          const ctx = canvas.getContext("2d");
          if (ctx) {
            const sinceDetection = now - lastDetectedRef.current;
            const opacity =
              sinceDetection < 300
                ? 1
                : sinceDetection < 500
                  ? 1 - (sinceDetection - 300) / 200
                  : 0;
            drawHandSkeleton(
              ctx,
              opacity > 0 && lastDetectedRef.current > 0
                ? (lastLandmarksRef.current ?? null)
                : null,
              canvas.width,
              canvas.height,
              { isMirrored: true, opacity: Math.max(0, opacity) },
            );
          }
        }

        animFrameRef.current = requestAnimationFrame(loop);
      };

      animFrameRef.current = requestAnimationFrame(loop);
    } catch (modelError) {
      console.error("Failed to initialize the HandLandmarker model:", modelError);
      setStatus("unavailable");
      setErrorMessage(
        "Could not load hand tracking. Check your internet connection and try again.",
      );
    }
  }, [announceControlStatus, clearCursor, clickControl]);

  const initCamera = useCallback(async () => {
    if (typeof window === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setStatus("unavailable");
      setErrorMessage(
        typeof window !== "undefined" && !window.isSecureContext
          ? "Camera access requires a secure connection (HTTPS or localhost)."
          : "Camera access is not supported by this browser or environment.",
      );
      return;
    }

    try {
      setStatus("requesting_permission");
      stopCameraStream();

      const attempts: MediaStreamConstraints[] = [
        {
          video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" },
          audio: false,
        },
        { video: { width: { ideal: 640 }, height: { ideal: 480 } }, audio: false },
        { video: true, audio: false },
      ];

      let stream: MediaStream | null = null;
      let lastError: unknown = null;

      for (const constraints of attempts) {
        try {
          stream = await navigator.mediaDevices.getUserMedia(constraints);
          if (stream) break;
        } catch (error: unknown) {
          lastError = error;
          const err = error as Error;
          if (
            err.name === "NotAllowedError" ||
            err.name === "PermissionDeniedError" ||
            err.name === "SecurityError"
          ) {
            throw error;
          }
        }
      }

      if (!stream) throw lastError ?? new Error("Could not acquire a camera stream.");
      streamRef.current = stream;

      if (videoRef.current) {
        const video = videoRef.current;
        video.muted = true;
        video.playsInline = true;
        video.setAttribute("playsinline", "true");
        video.setAttribute("muted", "true");
        video.srcObject = stream;

        await new Promise<void>((resolve) => {
          if (video.readyState >= 1) {
            resolve();
            return;
          }
          const onLoaded = () => {
            video.removeEventListener("loadedmetadata", onLoaded);
            resolve();
          };
          video.addEventListener("loadedmetadata", onLoaded);
          setTimeout(() => {
            video.removeEventListener("loadedmetadata", onLoaded);
            resolve();
          }, 1200);
        });

        try {
          await video.play();
        } catch {
          // Autoplay warnings are non-fatal; the loop waits for playback.
        }
      }

      await startDetectionLoop();
    } catch (error: unknown) {
      const err = error as Error;
      if (err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError") {
        setStatus("permission_denied");
        setErrorMessage(
          "Camera access was denied. Allow camera access for this site in your browser, then retry.",
        );
      } else if (err?.name === "NotFoundError" || err?.name === "DevicesNotFoundError") {
        setStatus("unavailable");
        setErrorMessage("No webcam was found. Connect a camera and try again.");
      } else if (err?.name === "NotReadableError" || err?.name === "TrackStartError") {
        setStatus("unavailable");
        setErrorMessage(
          "The camera is in use by another app (for example a video call) or blocked by the system.",
        );
      } else {
        setStatus("unavailable");
        setErrorMessage(
          `Unable to start the camera: ${err?.message || "check permissions and try again."}`,
        );
      }
    }
  }, [startDetectionLoop, stopCameraStream]);

  useEffect(() => {
    if (!config.enabled) {
      stopCameraStream();
      setStatus("idle");
      setErrorMessage(null);
      return;
    }
    void initCamera();
    return () => stopCameraStream();
  }, [config.enabled, initCamera, stopCameraStream]);

  // Privacy: release the camera while the tab is hidden.
  useEffect(() => {
    if (typeof document === "undefined") return;
    const onVisibility = () => {
      if (document.hidden) {
        stopCameraStream();
        if (configRef.current.enabled) setStatus("paused");
      } else if (configRef.current.enabled) {
        void initCamera();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [initCamera, stopCameraStream]);

  const togglePause = useCallback(() => {
    setIsPaused((previous) => {
      const next = !previous;
      setAnnouncement(next ? "Hand mode paused." : "Hand mode resumed.");
      return next;
    });
  }, []);

  useEffect(() => {
    const onTogglePause = () => togglePause();
    window.addEventListener("ableo:gesture-toggle-pause", onTogglePause);
    return () => window.removeEventListener("ableo:gesture-toggle-pause", onTogglePause);
  }, [togglePause]);

  const stopHandMode = useCallback(() => {
    stopCameraStream();
    setStatus("idle");
    setAnnouncement("Hand mode turned off.");
  }, [stopCameraStream]);

  const restartHandMode = useCallback(() => {
    if (configRef.current.enabled) void initCamera();
  }, [initCamera]);

  const dismissRestReminder = useCallback(() => {
    setRestReminder(false);
    restStartRef.current = performance.now();
    restAnnouncedRef.current = false;
    setAnnouncement("Rest reminder dismissed. Hand mode continues.");
  }, []);

  // Keep the debug panel's status in step even when no frame is inferred.
  useEffect(() => {
    if (config.showDebugOverlay) {
      setDebugInfo((previous) => ({ ...previous, controlStatus }));
    }
  }, [controlStatus, config.showDebugOverlay]);

  return {
    status,
    errorMessage,
    cursorStateRef,
    controlStatus,
    debugInfo,
    announcement,
    restReminder,
    dismissRestReminder,
    isPaused,
    togglePause,
    videoRef,
    canvasRef,
    stopHandMode,
    restartHandMode,
  };
}
