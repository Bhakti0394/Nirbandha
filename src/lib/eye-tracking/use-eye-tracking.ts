import { useState, useEffect, useRef, useCallback } from "react";
import type {
  EyeTrackingConfig,
  EyeTrackingStatus,
  GazePoint,
  CalibrationSample,
  CalibrationMetrics,
  CalibrationValidation,
} from "./types";
import {
  getFaceLandmarker,
  releaseFaceLandmarker,
  drawEyeGazeSkeleton,
  isFaceLandmarkerCancelled,
} from "./face-landmarker-wrapper";
import { GazeEngine, type CalibrationFrame } from "./gaze-engine";
import { BlinkGate, DwellStabilizer, labelForGazeTarget } from "./gaze-selection";
import { GazeSnapResolver, type SnapResult } from "./gaze-snap";
import { HeadPoseTracker } from "./head-pose";
import { computeTrackingQuality, emptyQuality, type TrackingQuality } from "./gaze-quality";
import { CALIBRATION_MAX_ERROR_DEG } from "./types";
import { isInScrollBand, scrollDelta } from "./scroll-bands";
import { HAND_MODE_CONFLICT_MESSAGE, isHandModeActive } from "./eye-mode-guard";
import { FixationLock, type FixationState } from "./fixation-lock";
import { ScrollBandDriver } from "./scroll-driver";
import { BlinkTargetCapture } from "./blink-target";
import {
  SelectionController,
  type ChipTarget,
  type SelectionMode,
  type SelectionState,
  chipAt,
} from "./target-scoring";
import { railButtonAt, railScrollDelta, scrollRailLayout } from "./scroll-rail";
import { getScrollContainer } from "@/lib/hands-free/actions";

export type { CalibrationSample, CalibrationMetrics, CalibrationValidation };

export type GazeDebugInfo = {
  rawX: number;
  rawY: number;
  smoothX: number;
  smoothY: number;
  fixating: boolean;
  snapLabel: string | null;
  snapDistance: number | null;
  snapScore: number | null;
  errorPx: number | null;
  errorDeg: number | null;
  /** True when the reported error came from held-out validation points. */
  errorValidated: boolean;
  blinkState: "open" | "closed";
  blinkHeldMs: number;
  blinkProgress: number;
  blinkHoldTargetMs: number;
  headYaw: number;
  headPitch: number;
  headRoll: number;
  /** 0..100 conditions (face + light), never accuracy. */
  quality: number;
  issues: string[];
  calibrated: boolean;
  /** Which band the pointer is in, if either. */
  scrollBand: "up" | "down" | null;
  headPointing: boolean;
  faceVisible: boolean;
  /** Estimated gaze x/y this frame, in px. */
  gazeX: number;
  gazeY: number;
  /** Highest and lowest estimated gaze x seen this session. */
  gazeXMin: number;
  gazeXMax: number;
  /** Measured 1-sigma selection error, in px. */
  sigmaPx: number;
  /** Top target's probability share, 0..100. */
  confidence: number;
  chipCount: number;
  estimator: "model" | "legacy" | "none";
  magicPointing: boolean;
  selectionMode: SelectionMode;
  /** Highest and lowest estimated gaze y seen this session. */
  gazeYMin: number;
  gazeYMax: number;
  /** 1 = eyelids wide open, 0 = closed (after downward compensation). */
  eyelidOpenness: number;
  /** Fitted horizontal and vertical calibration gain at screen centre. */
  gainX: number | null;
  gainY: number | null;
  fixationState: FixationState;
  lockedElement: string | null;
  /** 0..100 fill of the dwell ring. */
  dwellProgress: number;
  /** Scroll rail button the gaze is on, if any. */
  scrollRail: "up" | "down" | null;
};

export type SnapPreview = {
  label: string;
  score: number;
  distance: number;
};

export type UseEyeTrackingOptions = {
  config: EyeTrackingConfig;
  onGazeClick?: (element: HTMLElement, x: number, y: number) => void;
};

export type UseEyeTrackingReturn = {
  status: EyeTrackingStatus;
  errorMessage: string | null;
  gazePoint: GazePoint | null;
  /** A face is currently visible to the camera. */
  faceVisible: boolean;
  dwellProgress: number; // 0 to 1
  /** 0 to 1 fill toward the deliberate blink hold time. */
  blinkProgress: number;
  dwellElementLabel: string | null;
  /** The control gaze has snapped to, for the on-screen ring and tooltip. */
  snapPreview: SnapPreview | null;
  /** Where the ring is drawn: the frozen fixation or the snap centre. */
  cursorPoint: { x: number; y: number } | null;
  /** Moving = the ring follows the gaze; Locked = the fixation is frozen. */
  fixationState: FixationState;
  /** Label of the control the fixation is locked to. */
  lockedElementLabel: string | null;
  /** Label of the control currently highlighted, for screen-reader announcements. */
  announcedTarget: string | null;
  /** Disambiguation chips when the gaze is ambiguous; empty when confirmed. */
  candidateChips: ChipTarget[];
  /** Chip the gaze is currently on, if any. */
  activeChipLabel: string | null;
  /** Why the current target is or is not confirmed. */
  selectionMode: SelectionMode;
  selectionConfidence: number;
  trackingQuality: TrackingQuality | null;
  debugInfo: GazeDebugInfo | null;
  lastClickTime: number;
  isPaused: boolean;
  isCalibrated: boolean;
  calibrationMetrics: CalibrationMetrics | null;
  /** True while the pointer is frozen because the eyes are closed. */
  pointerFrozen: boolean;
  togglePause: () => void;
  restartEyeTracking: () => void;
  recenter: () => void;
  resetDrift: () => void;
  resetCalibration: () => void;
  startCalibration: () => void;
  applyCalibration: (samples: CalibrationSample[], frames?: CalibrationFrame[]) => void;
  validateCalibration: (samples: CalibrationSample[]) => CalibrationValidation | null;
  finishCalibration: (validation: CalibrationValidation | null) => void;
  cancelCalibration: () => void;
  isCalibrating: boolean;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
};

/** A face that disappears for this long is treated as "not tracking". */
const FACE_LOST_MS = 700;
/** Cool-off after any activation, so one selection never fires twice. */
const ACTIVATION_COOLDOWN_MS = 700;
/** The locked control is kept until the gaze is this far outside it. */
const HOLD_RADIUS_PX = 90;
/** ...and until it has been outside for this long. */
const SNAP_RELEASE_MS = 250;
/** How long a just-activated announcement is not overwritten by a highlight. */
const ACTIVATION_ANNOUNCE_MS = 1500;
/** Coarse cap on React state updates from the detection loop (~60 fps). */
const UI_UPDATE_MS = 16;
/** Tracking quality and lighting do not need to update every frame. */
const QUALITY_UPDATE_MS = 250;
const LUMA_SAMPLE_MS = 900;
const DEBUG_UPDATE_MS = 120;

function clampDwellMs(value: number): number {
  return Math.max(800, Math.min(2000, value));
}

/** Scrolls the real scroll container, not necessarily the window. */
function scrollContainerBy(delta: number): void {
  if (typeof document === "undefined") return;
  const container = getScrollContainer();
  if (!container) return;
  if (typeof container.scrollBy === "function") {
    container.scrollBy({ top: delta, behavior: "instant" });
  } else {
    container.scrollTop += delta;
  }
}

function playClickSound() {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(800, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(400, ctx.currentTime + 0.08);
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.08);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.08);
  } catch {
    // Audio context may be restricted
  }
}

/** Face bounding box in the 0..1 camera frame, plus its centre. */
function faceBox(landmarks: Array<{ x: number; y: number }>) {
  let minX = 1;
  let maxX = 0;
  let minY = 1;
  let maxY = 0;
  for (const point of landmarks) {
    if (point.x < minX) minX = point.x;
    if (point.x > maxX) maxX = point.x;
    if (point.y < minY) minY = point.y;
    if (point.y > maxY) maxY = point.y;
  }
  return {
    width: Math.max(0, maxX - minX),
    centerX: (minX + maxX) / 2,
    centerY: (minY + maxY) / 2,
  };
}

/** Average brightness of the camera frame, measured locally and never stored. */
function measureLuma(
  canvasRef: { current: HTMLCanvasElement | null },
  video: HTMLVideoElement,
): number | null {
  try {
    let canvas = canvasRef.current;
    if (!canvas) {
      canvas = document.createElement("canvas");
      canvas.width = 32;
      canvas.height = 24;
      canvasRef.current = canvas;
    }
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) {
      sum += 0.2126 * data[i]! + 0.7152 * data[i + 1]! + 0.0722 * data[i + 2]!;
    }
    return sum / (data.length / 4);
  } catch {
    return null;
  }
}

export function useEyeTracking({
  config,
  onGazeClick,
}: UseEyeTrackingOptions): UseEyeTrackingReturn {
  const [status, setStatus] = useState<EyeTrackingStatus>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [gazePoint, setGazePoint] = useState<GazePoint | null>(null);
  const [faceVisible, setFaceVisible] = useState(false);
  const [dwellProgress, setDwellProgress] = useState(0);
  const [blinkProgress, setBlinkProgress] = useState(0);
  const [dwellElementLabel, setDwellElementLabel] = useState<string | null>(null);
  const [snapPreview, setSnapPreview] = useState<SnapPreview | null>(null);
  const [cursorPoint, setCursorPoint] = useState<{ x: number; y: number } | null>(null);
  const [fixationState, setFixationState] = useState<FixationState>("moving");
  const [lockedElementLabel, setLockedElementLabel] = useState<string | null>(null);
  const [announcedTarget, setAnnouncedTarget] = useState<string | null>(null);
  const [candidateChips, setCandidateChips] = useState<ChipTarget[]>([]);
  const [activeChipLabel, setActiveChipLabel] = useState<string | null>(null);
  const [selectionMode, setSelectionMode] = useState<SelectionMode>("none");
  const [selectionConfidence, setSelectionConfidence] = useState(0);
  const [trackingQuality, setTrackingQuality] = useState<TrackingQuality | null>(null);
  const [debugInfo, setDebugInfo] = useState<GazeDebugInfo | null>(null);
  const [lastClickTime, setLastClickTime] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [pointerFrozen, setPointerFrozen] = useState(false);
  const [restartCounter, setRestartCounter] = useState(0);
  const [isCalibrating, setIsCalibrating] = useState(false);
  const gazeEngineRef = useRef<GazeEngine>(
    new GazeEngine(config.smoothingFactor, config.sensitivity),
  );
  const [isCalibrated, setIsCalibrated] = useState(() => gazeEngineRef.current.isCalibrated);
  const [calibrationMetrics, setCalibrationMetrics] = useState<CalibrationMetrics | null>(
    () => gazeEngineRef.current.metrics,
  );

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const lumaCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const animFrameRef = useRef<number | null>(null);

  // Stabilize callbacks and configs with refs to prevent camera teardown on re-renders
  const onGazeClickRef = useRef(onGazeClick);
  useEffect(() => {
    onGazeClickRef.current = onGazeClick;
  }, [onGazeClick]);

  const configRef = useRef(config);
  useEffect(() => {
    configRef.current = config;
    gazeEngineRef.current.updateConfig(config.smoothingFactor, config.sensitivity);
    gazeEngineRef.current.setHeadPointing(config.headPointingEnabled);
    // "auto" used to keep the feature model whenever it won its small
    // validation split. In real use it compressed the vertical range and
    // sent the pointer high, so the old calibration surface is the default
    // again. The model stays available only when the user picks it.
    gazeEngineRef.current.setEstimatorPreference(
      config.estimatorPreference === "model" ? "model" : "legacy",
    );
    gazeEngineRef.current.setMagicPointing(config.magicPointingEnabled ?? false);
  }, [config]);

  // Selection state
  const blinkGateRef = useRef<BlinkGate>(new BlinkGate({ activateOnHoldMs: config.blinkHoldMs }));
  useEffect(() => {
    blinkGateRef.current.configure({ activateOnHoldMs: config.blinkHoldMs });
  }, [config.blinkHoldMs]);
  const dwellRef = useRef<DwellStabilizer>(new DwellStabilizer());
  const snapResolverRef = useRef<GazeSnapResolver>(new GazeSnapResolver(220));
  const headTrackerRef = useRef<HeadPoseTracker>(new HeadPoseTracker());
  const cooldownUntilRef = useRef<number>(0);
  const hoverStableSinceRef = useRef<number>(0);
  const lastFaceAtRef = useRef<number>(0);
  const faceVisibleRef = useRef(false);
  const isPausedRef = useRef(isPaused);
  isPausedRef.current = isPaused;
  const statusRef = useRef(status);
  statusRef.current = status;
  // Read by the camera loop: while the calibration dialog is open, gaze must
  // not scroll the page or press anything behind it.
  const isCalibratingRef = useRef(isCalibrating);
  isCalibratingRef.current = isCalibrating;

  const dwellProgressRef = useRef(0);
  const blinkProgressRef = useRef(0);
  const dwellElementLabelRef = useRef<string | null>(null);
  const snapLabelRef = useRef<string | null>(null);
  const announcedTargetRef = useRef<string | null>(null);
  // Marks the control currently under the gaze cursor, so a held pinch can
  // confirm "the element chosen by gaze". Removed as soon as gaze moves away.
  const gazeHoveredRef = useRef<HTMLElement | null>(null);
  const snappedElementRef = useRef<HTMLElement | null>(null);
  const lastStateUpdateTimeRef = useRef<number>(0);
  const lastQualityAtRef = useRef(0);
  const lastLumaAtRef = useRef(0);
  const lastDebugAtRef = useRef(0);
  const lumaRef = useRef<number | null>(null);
  const snapTargetRef = useRef<SnapResult | null>(null);
  const qualityRef = useRef<TrackingQuality | null>(null);
  const pointerFrozenRef = useRef(false);
  const fixationRef = useRef(new FixationLock());
  // The last argument turns the disambiguation panel off. The user asked for
  // direct selection: the ring fills on the focused control and that control
  // opens. A panel of extra choices must never cover the page.
  const selectionRef = useRef(new SelectionController(HOLD_RADIUS_PX, SNAP_RELEASE_MS, 0.4, false));
  const scrollDriverRef = useRef(new ScrollBandDriver());
  const yBoundsRef = useRef({
    xMin: Number.POSITIVE_INFINITY,
    xMax: 0,
    min: Number.POSITIVE_INFINITY,
    max: 0,
  });
  const chipsRef = useRef<ChipTarget[]>([]);
  const chipsKeyRef = useRef("");
  const activeChipRef = useRef<string | null>(null);
  // Pinned disambiguation chips: once the gaze is ambiguous the chip panel is
  // frozen in place so it cannot drift like a treadmill while the user looks
  // at one of the choices. Released only after the gaze clearly leaves it.
  const pinnedChipsRef = useRef<ChipTarget[]>([]);
  const chipReleaseAtRef = useRef<number | null>(null);
  const selectionModeRef = useRef<SelectionMode>("none");
  const selectionConfidenceRef = useRef(0);
  const blinkTargetRef = useRef(new BlinkTargetCapture());
  /** After an activation, only a return to Moving may arm a new dwell. */
  const requireMovingRef = useRef(false);
  const announceHoldUntilRef = useRef(0);

  const togglePause = useCallback(() => {
    // A paused frame is not a fixation: drop the timers so resuming cannot
    // complete a dwell that started before the pause.
    dwellRef.current.reset();
    fixationRef.current.reset();
    selectionRef.current.reset();
    scrollDriverRef.current.reset();
    requireMovingRef.current = false;
    setIsPaused((p) => !p);
  }, []);

  const restartEyeTracking = useCallback(() => {
    setRestartCounter((c) => c + 1);
  }, []);

  const clearSelectionState = useCallback(() => {
    blinkGateRef.current.reset();
    dwellRef.current.reset();
    snapResolverRef.current.invalidate();
    headTrackerRef.current.reset();
    hoverStableSinceRef.current = 0;
    cooldownUntilRef.current = 0;
    if (gazeHoveredRef.current) {
      gazeHoveredRef.current.removeAttribute("data-gaze-hover");
      gazeHoveredRef.current = null;
    }
    if (snappedElementRef.current) {
      snappedElementRef.current.removeAttribute("data-gaze-snap");
      snappedElementRef.current = null;
    }
    snapTargetRef.current = null;
    snapLabelRef.current = null;
    fixationRef.current.reset();
    selectionRef.current.reset();
    scrollDriverRef.current.reset();
    blinkTargetRef.current.reset();
    requireMovingRef.current = false;
    yBoundsRef.current = {
      xMin: Number.POSITIVE_INFINITY,
      xMax: 0,
      min: Number.POSITIVE_INFINITY,
      max: 0,
    };
    chipsRef.current = [];
    activeChipRef.current = null;
    pinnedChipsRef.current = [];
    chipReleaseAtRef.current = null;
    selectionModeRef.current = "none";
    selectionConfidenceRef.current = 0;
    setCursorPoint(null);
    setFixationState("moving");
    setLockedElementLabel(null);
    setCandidateChips([]);
    setActiveChipLabel(null);
    setSelectionMode("none");
    setSelectionConfidence(0);
    announcedTargetRef.current = null;
    // The attributes were removed above, so the refs must forget those elements
    // too; otherwise the next frames think the ring is still painted and skip
    // re-applying it.
    gazeHoveredRef.current = null;
    snappedElementRef.current = null;
    dwellProgressRef.current = 0;
    blinkProgressRef.current = 0;
    pointerFrozenRef.current = false;
    setDwellProgress(0);
    setBlinkProgress(0);
    setDwellElementLabel(null);
    setSnapPreview(null);
    setAnnouncedTarget(null);
    setPointerFrozen(false);
    dwellElementLabelRef.current = null;
  }, []);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
      streamRef.current = null;
    }

    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }

    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }

    if (canvasRef.current) {
      const ctx = canvasRef.current.getContext("2d");
      if (ctx) {
        ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
      }
    }

    faceVisibleRef.current = false;
    setFaceVisible(false);
    setGazePoint(null);
    setTrackingQuality(null);
    setDebugInfo(null);
    setPointerFrozen(false);
    clearSelectionState();
  }, [clearSelectionState]);

  const recenter = useCallback(() => {
    gazeEngineRef.current.recenter();
    clearSelectionState();
  }, [clearSelectionState]);

  /** Forget learned drift without touching the calibration. */
  const resetDrift = useCallback(() => {
    gazeEngineRef.current.resetDrift();
    clearSelectionState();
  }, [clearSelectionState]);

  const resetCalibration = useCallback(() => {
    gazeEngineRef.current.resetCalibration();
    setIsCalibrated(false);
    setCalibrationMetrics(null);
  }, []);

  const startCalibration = useCallback(() => {
    // Hold the working surface while raw samples are collected, so cancelling
    // the dialog restores it instead of leaving the user uncalibrated.
    gazeEngineRef.current.suspendCalibration();
    setIsCalibrated(false);
    setCalibrationMetrics(null);
    setIsCalibrating(true);
    clearSelectionState();
  }, [clearSelectionState]);

  const applyCalibration = useCallback(
    (samples: CalibrationSample[], frames: CalibrationFrame[] = []) => {
      // With continuous frames the engine fits the measured feature model and
      // keeps it only if it beats the legacy surface on held-out frames.
      const metrics =
        frames.length > 0
          ? gazeEngineRef.current.applyFullCalibration(frames, samples)
          : gazeEngineRef.current.applyCalibrationData(samples, "9-point");
      setIsCalibrated(gazeEngineRef.current.isCalibrated);
      setCalibrationMetrics(metrics);
      clearSelectionState();
    },
    [clearSelectionState],
  );

  const validateCalibration = useCallback((samples: CalibrationSample[]) => {
    return gazeEngineRef.current.validateCalibration(samples);
  }, []);

  const finishCalibration = useCallback((validation: CalibrationValidation | null) => {
    if (validation) {
      gazeEngineRef.current.recordValidation(validation);
      setCalibrationMetrics(gazeEngineRef.current.metrics);
    }
    setIsCalibrating(false);
  }, []);

  const cancelCalibration = useCallback(() => {
    const restored = gazeEngineRef.current.resumeCalibration();
    setIsCalibrated(gazeEngineRef.current.isCalibrated);
    setCalibrationMetrics(gazeEngineRef.current.metrics);
    if (!restored) {
      // Nothing was held: the user stays uncalibrated, which is the truth.
      clearSelectionState();
    }
    setIsCalibrating(false);
  }, [clearSelectionState]);

  // Main camera & landmarker processing loop. Eye mode owns the camera only
  // while enabled; the model and stream are released when it turns off.
  useEffect(() => {
    if (!config.enabled) {
      stopStream();
      releaseFaceLandmarker();
      setStatus("idle");
      setErrorMessage(null);
      return;
    }

    let isMounted = true;

    // A second guard on top of the app-state exclusivity: if Hand mode still
    // holds the camera, do not open it for eye tracking.
    if (isHandModeActive()) {
      setStatus("error");
      setErrorMessage(HAND_MODE_CONFLICT_MESSAGE);
      return;
    }

    setStatus("requesting_permission");
    setErrorMessage(null);

    async function initEyeTracking() {
      try {
        if (typeof window === "undefined" || !navigator.mediaDevices?.getUserMedia) {
          throw new Error("Camera API (getUserMedia) is not supported in this browser.");
        }

        const attempts: MediaStreamConstraints[] = [
          {
            video: {
              width: { ideal: 640 },
              height: { ideal: 480 },
              facingMode: "user",
              frameRate: { ideal: 30, max: 30 },
            },
            audio: false,
          },
          {
            video: {
              facingMode: "user",
            },
            audio: false,
          },
          {
            video: true,
            audio: false,
          },
        ];

        let stream: MediaStream | null = null;
        let lastError: unknown = null;

        for (const constraints of attempts) {
          try {
            stream = await navigator.mediaDevices.getUserMedia(constraints);
            if (stream) break;
          } catch (err: unknown) {
            lastError = err;
            const error = err as Error;
            if (
              error.name === "NotAllowedError" ||
              error.name === "PermissionDeniedError" ||
              error.name === "SecurityError"
            ) {
              throw err;
            }
          }
        }

        if (!stream) {
          throw lastError ?? new Error("Could not acquire webcam stream.");
        }

        if (!isMounted) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        setStatus("initializing");

        const video = videoRef.current;
        if (video) {
          video.muted = true;
          video.playsInline = true;
          video.setAttribute("playsinline", "true");
          video.setAttribute("muted", "true");
          video.srcObject = stream;

          // Non-blocking metadata wait with strict 1200ms timeout safeguard
          await new Promise<void>((resolve) => {
            if (video.readyState >= 1) {
              resolve();
            } else {
              const onLoaded = () => {
                video.removeEventListener("loadedmetadata", onLoaded);
                resolve();
              };
              video.addEventListener("loadedmetadata", onLoaded);
              setTimeout(() => {
                video.removeEventListener("loadedmetadata", onLoaded);
                resolve();
              }, 1200);
            }
          });

          await video.play().catch((playErr) => {
            console.warn("Eye tracking video play caught:", playErr);
          });
        }

        if (!isMounted) return;

        setStatus("loading_model");
        const landmarker = await Promise.race([
          getFaceLandmarker(),
          new Promise<never>((_, reject) =>
            setTimeout(
              () =>
                reject(
                  new Error(
                    "Face Landmarker model initialization timed out. Please check network connection.",
                  ),
                ),
              20000,
            ),
          ),
        ]);

        if (!isMounted) return;

        setStatus("tracking");
        lastFaceAtRef.current = performance.now();

        let lastVideoTime = -1;

        const activate = (element: HTMLElement, x: number, y: number) => {
          try {
            element.click();
          } catch (err) {
            console.warn("Gaze activation could not click the control:", err);
          }
          playClickSound();
          onGazeClickRef.current?.(element, x, y);
          setLastClickTime(performance.now());
          const label = labelForGazeTarget(element);
          announcedTargetRef.current = `Activated ${label}`;
          announceHoldUntilRef.current = performance.now() + ACTIVATION_ANNOUNCE_MS;
          setAnnouncedTarget(`Activated ${label}`);
        };

        const processFrame = () => {
          if (!isMounted || !videoRef.current) return;

          const activeVideo = videoRef.current;
          if (activeVideo.readyState >= 2 && activeVideo.currentTime !== lastVideoTime) {
            lastVideoTime = activeVideo.currentTime;
            const now = performance.now();

            try {
              const result = landmarker.detectForVideo(activeVideo, now);
              const landmarks = result.faceLandmarks?.[0];
              const blendshapes = result.faceBlendshapes?.[0]?.categories;
              const headPose = headTrackerRef.current.update(
                result.facialTransformationMatrixes?.[0]?.data,
                landmarks ?? null,
              );

              if (landmarks && landmarks.length > 0) {
                lastFaceAtRef.current = now;
                if (!faceVisibleRef.current) {
                  faceVisibleRef.current = true;
                  setFaceVisible(true);
                }
                if (statusRef.current === "low_confidence") {
                  setStatus("tracking");
                }

                const currentGaze = gazeEngineRef.current.estimateGaze(
                  landmarks,
                  blendshapes,
                  headPose,
                );

                // Render real-time eye contours & iris tracking on preview canvas
                if (canvasRef.current) {
                  const canvas = canvasRef.current;
                  const ctx = canvas.getContext("2d");
                  if (ctx) {
                    drawEyeGazeSkeleton(ctx, landmarks, canvas.width, canvas.height, {
                      isMirrored: true,
                      isBlinking: currentGaze.isBlinking,
                    });
                  }
                }

                const cfg = configRef.current;

                // --- Tracking quality + lighting (throttled) ---
                if (now - lastLumaAtRef.current >= LUMA_SAMPLE_MS) {
                  lastLumaAtRef.current = now;
                  lumaRef.current = measureLuma(lumaCanvasRef, activeVideo);
                }
                if (now - lastQualityAtRef.current >= QUALITY_UPDATE_MS) {
                  lastQualityAtRef.current = now;
                  const box = faceBox(landmarks);
                  const metrics = gazeEngineRef.current.metrics;
                  const quality = computeTrackingQuality({
                    faceDetected: true,
                    faceWidth: box.width,
                    faceCenterX: box.centerX,
                    faceCenterY: box.centerY,
                    headYaw: currentGaze.headYaw,
                    headPitch: currentGaze.headPitch,
                    headRoll: currentGaze.headRoll,
                    luma: lumaRef.current,
                    blinking: currentGaze.isBlinking,
                    calibrated: gazeEngineRef.current.isCalibrated,
                    validationErrorPx: metrics?.validationErrorPx ?? null,
                    validationErrorDeg: metrics?.validationErrorDeg ?? null,
                    validationPassed: metrics?.passed ?? null,
                    thresholdDeg: CALIBRATION_MAX_ERROR_DEG,
                  });
                  qualityRef.current = quality;
                  setTrackingQuality(quality);
                }

                if (!isPausedRef.current) {
                  const shouldUpdateUi = now - lastStateUpdateTimeRef.current >= UI_UPDATE_MS;

                  // A blink freezes the pointer: the engine already holds the
                  // last good position while the eyes are shut, and the UI shows
                  // it is frozen so a click never lands on a drifted point.
                  const frozen = currentGaze.isBlinking;
                  if (frozen !== pointerFrozenRef.current) {
                    pointerFrozenRef.current = frozen;
                    setPointerFrozen(frozen);
                  }

                  if (shouldUpdateUi) {
                    lastStateUpdateTimeRef.current = now;
                    setGazePoint(currentGaze);
                  }

                  // The calibration dialog is a full-screen target: the gaze is
                  // aiming at its dots, not at a page, so neither scrolling nor
                  // selecting is allowed to run behind it.
                  const selecting = !isCalibratingRef.current;
                  const viewportHeight = typeof window !== "undefined" ? window.innerHeight : 800;

                  // Session reach in both axes: the fastest way to see whether
                  // the pointer can actually reach the screen edges.
                  const bounds = yBoundsRef.current;
                  bounds.xMin = Math.min(bounds.xMin, currentGaze.clientX);
                  bounds.xMax = Math.max(bounds.xMax, currentGaze.clientX);
                  bounds.min = Math.min(bounds.min, currentGaze.clientY);
                  bounds.max = Math.max(bounds.max, currentGaze.clientY);

                  // The selection error sigma is measured at calibration. The
                  // fixation lock and the snap radius scale with it, so a noisy
                  // camera widens the hold instead of breaking the lock.
                  const sigmaPx = gazeEngineRef.current.sigmaPx;
                  fixationRef.current.configure({
                    breakDistancePx: Math.max(40, Math.min(160, sigmaPx * 1.6)),
                  });
                  const viewport = {
                    width: typeof window !== "undefined" ? window.innerWidth : 1200,
                    height: viewportHeight,
                  };

                  // --- 1. Fixation state machine ---
                  // Moving: the ring follows the filtered gaze. Once the speed
                  // has stayed low for ~150 ms the ring is pinned to the median
                  // fixation point, so landmark jitter cannot move it at all.
                  const fixation = fixationRef.current.update(
                    currentGaze.clientX,
                    currentGaze.clientY,
                    now,
                  );

                  if (fixation.state === "moving") requireMovingRef.current = false;

                  // The scroll rail is the primary scroll control: two large
                  // buttons at 30% and 70% of the viewport height, both well
                  // inside the well-calibrated middle of the screen.
                  // While Gaze Lab is open, its own targets are the only ones on
                  // screen; page scrolling behind it would corrupt the trial.
                  const labActive =
                    typeof document !== "undefined" &&
                    document.documentElement.dataset["gazeLab"] === "true";
                  const rail =
                    cfg.scrollRailEnabled && !labActive ? scrollRailLayout(viewport) : null;
                  const railHit =
                    selecting && rail ? railButtonAt(fixation.x, fixation.y, rail) : null;

                  // The old edge bands stay only when the bottom-row validation
                  // error says the bottom of the screen is actually reachable.
                  const bottomRow = gazeEngineRef.current.metrics?.validationRows?.find(
                    (row) => row.row === "bottom",
                  );
                  const bandsAllowed =
                    !cfg.scrollRailEnabled || !bottomRow || bottomRow.meanErrorDeg < 4;
                  const inBand =
                    selecting &&
                    !railHit &&
                    cfg.edgeScrollEnabled &&
                    bandsAllowed &&
                    !labActive &&
                    isInScrollBand(currentGaze.clientY, {
                      viewportHeight,
                      bandPx: cfg.edgeScrollBandPx,
                    });

                  // --- 2. Eased scrolling of the real scroll container ---
                  const scrollTarget =
                    selecting && !frozen
                      ? railHit
                        ? railScrollDelta(railHit, Math.max(6, cfg.edgeScrollStepPx * 1.6))
                        : inBand
                          ? scrollDelta(currentGaze.clientY, {
                              viewportHeight,
                              bandPx: cfg.edgeScrollBandPx,
                              stepPx: cfg.edgeScrollStepPx,
                            })
                          : 0
                      : 0;
                  if (!cfg.edgeScrollEnabled && !cfg.scrollRailEnabled) {
                    scrollDriverRef.current.reset();
                  }
                  const easedScroll = scrollDriverRef.current.update(scrollTarget, now);
                  if (easedScroll !== 0) scrollContainerBy(easedScroll);

                  // --- 3. Confidence-aware selection, only while Locked ---
                  // Inside a scroll band, on the scroll rail, or while the
                  // calibration dialog is open, no control is highlighted, so
                  // nothing can be pressed behind it.
                  const candidates = snapResolverRef.current.candidatesAt(now);
                  let decision: SelectionState | null = null;

                  // Disambiguation chips must stay put once they appear: if they
                  // were re-anchored to the moving fixation every frame they
                  // would slide away from the gaze like a treadmill and the user
                  // could never land on one. So while a chip panel is pinned we
                  // hit-test the *live* gaze point against the frozen geometry
                  // instead of recomputing it, and only release the panel once
                  // the gaze has clearly left it (or the candidate set changed).
                  if (!inBand && !railHit && selecting) {
                    const pinned = pinnedChipsRef.current;
                    const pinnedLabels = pinned
                      .map((chip) => chip.label)
                      .sort()
                      .join("|");
                    const candidateLabels = candidates
                      .map((c) => c.label)
                      .sort()
                      .join("|");
                    const candidateSetChanged =
                      pinned.length > 0 && pinnedLabels !== candidateLabels;

                    if (pinned.length > 0 && !candidateSetChanged) {
                      const hit = chipAt(currentGaze.clientX, currentGaze.clientY, pinned);
                      const xs = pinned.map((chip) => chip.left);
                      const ys = pinned.map((chip) => chip.top);
                      const minX = Math.min(...xs) - 60;
                      const maxX = Math.max(...pinned.map((chip) => chip.left + chip.width)) + 60;
                      const minY = Math.min(...ys) - 60;
                      const maxY = Math.max(...pinned.map((chip) => chip.top + chip.height)) + 60;
                      const insidePanel =
                        currentGaze.clientX >= minX &&
                        currentGaze.clientX <= maxX &&
                        currentGaze.clientY >= minY &&
                        currentGaze.clientY <= maxY;

                      if (insidePanel || hit) {
                        chipReleaseAtRef.current = null;
                        decision = {
                          decision: {
                            mode: "chips",
                            confidence: selectionConfidenceRef.current,
                            separated: false,
                            top: null,
                            ranked: [],
                            chips: pinned,
                            element: hit?.candidate.element ?? null,
                            label: hit?.label ?? null,
                          },
                          held: null,
                          mode: "chips",
                          label: hit?.label ?? null,
                          chips: pinned,
                          chip: hit,
                        };
                      } else {
                        if (chipReleaseAtRef.current === null) {
                          chipReleaseAtRef.current = now;
                        }
                        if (now - chipReleaseAtRef.current > 900) {
                          pinnedChipsRef.current = [];
                          chipReleaseAtRef.current = null;
                          selectionRef.current.reset();
                        } else {
                          decision = {
                            decision: {
                              mode: "chips",
                              confidence: selectionConfidenceRef.current,
                              separated: false,
                              top: null,
                              ranked: [],
                              chips: pinned,
                              element: null,
                              label: null,
                            },
                            held: null,
                            mode: "chips",
                            label: null,
                            chips: pinned,
                            chip: null,
                          };
                        }
                      }
                    }

                    // Candidate set changed (e.g. page scrolled): drop the stale
                    // panel so it can be rebuilt against the new targets.
                    if (candidateSetChanged) {
                      pinnedChipsRef.current = [];
                      chipReleaseAtRef.current = null;
                      selectionRef.current.reset();
                    }

                    if (decision === null && fixation.state === "locked") {
                      decision = selectionRef.current.update(
                        fixation.x,
                        fixation.y,
                        candidates,
                        now,
                        {
                          sigmaPx,
                          viewport,
                          maxDistancePx: Math.max(160, sigmaPx * 2.8),
                        },
                      );
                      if (decision.mode === "chips" && decision.chips.length > 0) {
                        pinnedChipsRef.current = decision.chips;
                        chipReleaseAtRef.current = null;
                      }
                    } else if (decision === null) {
                      selectionRef.current.reset();
                    }
                  } else {
                    selectionRef.current.reset();
                    pinnedChipsRef.current = [];
                    chipReleaseAtRef.current = null;
                  }

                  const confirmed = decision?.mode === "confirmed";
                  const chosenCandidate = confirmed
                    ? (decision?.decision.top?.candidate ?? null)
                    : (decision?.chip?.candidate ?? null);
                  const gazeTarget = chosenCandidate
                    ? { element: chosenCandidate.element, label: chosenCandidate.label }
                    : null;
                  const targetCenter = chosenCandidate
                    ? {
                        x: chosenCandidate.left + chosenCandidate.width / 2,
                        y: chosenCandidate.top + chosenCandidate.height / 2,
                      }
                    : null;

                  // Ring sits on the confirmed control, on an active chip, or on
                  // the fixation while moving.
                  const chipCenter = decision?.chip
                    ? {
                        x: decision.chip.left + decision.chip.width / 2,
                        y: decision.chip.top + decision.chip.height / 2,
                      }
                    : null;
                  const ringPoint =
                    confirmed && targetCenter
                      ? targetCenter
                      : (chipCenter ?? { x: fixation.x, y: fixation.y });

                  if (shouldUpdateUi) {
                    setCursorPoint(ringPoint);
                    setFixationState(fixation.state);
                    setSelectionMode(decision?.mode ?? "none");
                    setSelectionConfidence(decision?.decision.confidence ?? 0);
                  }
                  selectionModeRef.current = decision?.mode ?? "none";
                  selectionConfidenceRef.current = decision?.decision.confidence ?? 0;

                  const chosenElement = gazeTarget?.element ?? null;
                  if (chosenElement !== gazeHoveredRef.current) {
                    gazeHoveredRef.current?.removeAttribute("data-gaze-hover");
                    chosenElement?.setAttribute("data-gaze-hover", "true");
                    gazeHoveredRef.current = chosenElement;
                    hoverStableSinceRef.current = now;
                  }

                  // Visible ring on the confirmed control, before any blink.
                  if (chosenElement !== snappedElementRef.current) {
                    snappedElementRef.current?.removeAttribute("data-gaze-snap");
                    if (chosenElement) chosenElement.setAttribute("data-gaze-snap", "true");
                    snappedElementRef.current = chosenElement;
                  }

                  const label = gazeTarget?.label ?? null;
                  if (dwellElementLabelRef.current !== label) {
                    dwellElementLabelRef.current = label;
                    setDwellElementLabel(label);
                    setLockedElementLabel(label);
                  }

                  // Chips are only rebuilt when their contents change, so the
                  // overlay does not re-render every detection frame.
                  const nextChips = decision?.chips ?? [];
                  const chipsKey = nextChips.map((chip) => chip.label).join("|");
                  if (chipsKey !== chipsKeyRef.current) {
                    chipsKeyRef.current = chipsKey;
                    chipsRef.current = nextChips;
                    setCandidateChips(nextChips);
                  }
                  const nextChipLabel = decision?.chip?.label ?? null;
                  if (activeChipRef.current !== nextChipLabel) {
                    activeChipRef.current = nextChipLabel;
                    setActiveChipLabel(nextChipLabel);
                  }

                  // Screen-reader announcement: a confirmed control by name, or
                  // that the gaze is ambiguous and how many choices there are.
                  // Never over a just-announced activation.
                  if (now >= announceHoldUntilRef.current) {
                    if (cfg.announceTargets) {
                      const nextAnnouncement =
                        confirmed && label
                          ? `${label} highlighted`
                          : decision?.mode === "chips"
                            ? nextChipLabel
                              ? `${nextChipLabel} selected. Hold to choose.`
                              : `Ambiguous gaze. ${nextChips.length} choices. Look at one.`
                            : null;
                      if (nextAnnouncement !== announcedTargetRef.current) {
                        announcedTargetRef.current = nextAnnouncement;
                        setAnnouncedTarget(nextAnnouncement);
                      }
                    } else if (announcedTargetRef.current !== null) {
                      announcedTargetRef.current = null;
                      setAnnouncedTarget(null);
                    }
                  }

                  const topTarget = decision?.decision.top ?? null;
                  const snapLabel = topTarget
                    ? `${topTarget.candidate.label} · ${Math.round(topTarget.distance)}px`
                    : null;
                  if (snapLabelRef.current !== snapLabel) {
                    snapLabelRef.current = snapLabel;
                    setSnapPreview(
                      topTarget
                        ? {
                            label: topTarget.candidate.label,
                            score: topTarget.score,
                            distance: topTarget.distance,
                          }
                        : null,
                    );
                  }

                  const allowDwell = cfg.clickMode === "dwell" || cfg.clickMode === "both";
                  const allowBlink = cfg.clickMode === "blink" || cfg.clickMode === "both";

                  // --- 4. Blink gate (runs every frame, even in cooldown) ---
                  // Fires on hold. The locked target is captured the moment the
                  // eyelids begin to close, and the blink never retargets: the
                  // engine freezes the gaze point while the eyes are shut.
                  const blink = blinkGateRef.current.update(currentGaze.blinkStrength, now);
                  // Only a confirmed target may be captured. A chip is an
                  // explicit choice but blinking on the panel itself would make
                  // the wrong control possible, so chips require a dwell.
                  blinkTargetRef.current.update(
                    blink.closed,
                    allowBlink && confirmed && fixation.state === "locked" && !inBand && !railHit
                      ? (gazeTarget?.element ?? null)
                      : null,
                  );

                  const nextBlinkProgress = allowBlink ? blink.progress : 0;
                  if (Math.abs(nextBlinkProgress - blinkProgressRef.current) >= 0.02) {
                    blinkProgressRef.current = nextBlinkProgress;
                    setBlinkProgress(nextBlinkProgress);
                  }

                  // --- 5. Dwell stability, only while Locked ---
                  // The fill starts after the lock and restarts whenever the
                  // gaze leaves the control's expanded bounds. After an
                  // activation the control stays disarmed until the gaze has
                  // unlocked (looked away) and locked again.
                  // Activation is allowed only on a target the selection logic
                  // has confirmed, or on a chip the user is explicitly dwelling
                  // on. A low-confidence guess never becomes a click.
                  const hasChip = !!decision?.chip;
                  // Chips are large and deliberate: a dwell may fill while the
                  // gaze travels to and rests on a chip even before a new
                  // fixation lock completes, otherwise the panel would vanish
                  // the moment the user moves toward a choice.
                  const dwellTarget =
                    allowDwell &&
                    !requireMovingRef.current &&
                    !inBand &&
                    !railHit &&
                    !frozen &&
                    (hasChip || (fixation.state === "locked" && confirmed))
                      ? (gazeTarget?.element ?? null)
                      : null;

                  const dwell = dwellRef.current.update(
                    dwellTarget,
                    ringPoint.x,
                    ringPoint.y,
                    now,
                    {
                      radiusPx: cfg.dwellRadiusPx,
                      dwellMs: clampDwellMs(cfg.dwellTimeMs),
                      cooldownMs: ACTIVATION_COOLDOWN_MS,
                    },
                  );

                  if (Math.abs(dwell.progress - dwellProgressRef.current) >= 0.02) {
                    dwellProgressRef.current = dwell.progress;
                    setDwellProgress(dwell.progress);
                  }

                  // --- 6. Activation ---
                  if (now > cooldownUntilRef.current) {
                    const blinkTarget = blinkTargetRef.current.target;
                    const blinkSelects =
                      allowBlink && blink.intentional && !!blinkTarget && blinkTarget.isConnected;
                    const dwellSelects = allowDwell && dwell.activate && !!gazeTarget;

                    if (dwellSelects && gazeTarget) {
                      // The choice has been made: drop the chip panel so it
                      // cannot re-fire and the gaze must re-lock for the next.
                      pinnedChipsRef.current = [];
                      chipReleaseAtRef.current = null;
                      activate(gazeTarget.element, ringPoint.x, ringPoint.y);
                      cooldownUntilRef.current = now + ACTIVATION_COOLDOWN_MS;
                      // A confirmed selection is evidence of where the eye really
                      // was, so fold a capped fraction into the drift bias.
                      if (targetCenter) {
                        gazeEngineRef.current.applyConfirmedClick(
                          fixation.fixation.x,
                          fixation.fixation.y,
                          targetCenter.x,
                          targetCenter.y,
                        );
                      }
                    } else if (blinkSelects && blinkTarget) {
                      // The control from the start of the blink, not whatever is
                      // under the (frozen) gaze now.
                      activate(blinkTarget, ringPoint.x, ringPoint.y);
                      cooldownUntilRef.current = now + ACTIVATION_COOLDOWN_MS;
                    }

                    if (dwellSelects || blinkSelects) {
                      // The gaze must unlock (return to Moving) before another
                      // dwell can fill, even if it never left the control.
                      requireMovingRef.current = true;
                      hoverStableSinceRef.current = now;
                      dwellRef.current.reset();
                      dwellProgressRef.current = 0;
                      blinkProgressRef.current = 0;
                      setDwellProgress(0);
                      setBlinkProgress(0);
                    }
                  }

                  // --- 6. Debug overlay data ---
                  if (cfg.showDebugOverlay && now - lastDebugAtRef.current >= DEBUG_UPDATE_MS) {
                    lastDebugAtRef.current = now;
                    const metrics = gazeEngineRef.current.metrics;
                    const errorPx = metrics?.validationErrorPx ?? null;
                    const errorDeg = metrics?.validationErrorDeg ?? null;
                    const nextDebug: GazeDebugInfo = {
                      rawX: currentGaze.rawClientX,
                      rawY: currentGaze.rawClientY,
                      smoothX: currentGaze.clientX,
                      smoothY: currentGaze.clientY,
                      fixating: currentGaze.fixating,
                      snapLabel: topTarget?.candidate.label ?? null,
                      snapDistance: topTarget ? Math.round(topTarget.distance) : null,
                      snapScore: topTarget ? Math.round(topTarget.score * 100) : null,
                      errorPx,
                      errorDeg,
                      errorValidated: errorPx !== null,
                      blinkState: blink.closed ? "closed" : "open",
                      blinkHeldMs: Math.round(blink.heldMs),
                      blinkProgress: Math.round(blink.progress * 100),
                      blinkHoldTargetMs: cfg.blinkHoldMs,
                      headYaw: Math.round(currentGaze.headYaw),
                      headPitch: Math.round(currentGaze.headPitch),
                      headRoll: Math.round(currentGaze.headRoll),
                      quality: qualityRef.current?.score ?? 0,
                      issues: qualityRef.current?.issues ?? [],
                      calibrated: gazeEngineRef.current.isCalibrated,
                      scrollBand: inBand
                        ? currentGaze.clientY < viewportHeight / 2
                          ? "up"
                          : "down"
                        : null,
                      scrollRail: railHit,
                      gazeX: Math.round(currentGaze.clientX),
                      gazeXMin: Number.isFinite(yBoundsRef.current.xMin)
                        ? Math.round(yBoundsRef.current.xMin)
                        : 0,
                      gazeXMax: Math.round(yBoundsRef.current.xMax),
                      sigmaPx: Math.round(sigmaPx),
                      confidence: Math.round(selectionConfidenceRef.current * 100),
                      chipCount: chipsRef.current.length,
                      estimator: gazeEngineRef.current.estimatorKind,
                      magicPointing: gazeEngineRef.current.isMagicPointing,
                      selectionMode: decision?.mode ?? "none",
                      headPointing:
                        gazeEngineRef.current.isHeadPointing &&
                        gazeEngineRef.current.hasHeadPointingReference,
                      faceVisible: true,
                      gazeY: Math.round(currentGaze.clientY),
                      gazeYMin: Number.isFinite(yBoundsRef.current.min)
                        ? Math.round(yBoundsRef.current.min)
                        : 0,
                      gazeYMax: Math.round(yBoundsRef.current.max),
                      eyelidOpenness: Math.round(currentGaze.eyelidOpenness * 100) / 100,
                      gainX: metrics?.gainX ?? null,
                      gainY: metrics?.gainY ?? null,
                      fixationState: fixation.state,
                      lockedElement: gazeTarget?.label ?? null,
                      dwellProgress: Math.round(dwell.progress * 100),
                    };
                    setDebugInfo(nextDebug);
                  }
                }
              } else {
                // No face in view. Give a short grace period, then stop
                // reporting a position rather than freezing an old one.
                if (now - lastFaceAtRef.current > FACE_LOST_MS) {
                  if (faceVisibleRef.current) {
                    faceVisibleRef.current = false;
                    setFaceVisible(false);
                  }
                  if (gazeHoveredRef.current) {
                    gazeHoveredRef.current.removeAttribute("data-gaze-hover");
                    gazeHoveredRef.current = null;
                  }
                  if (snappedElementRef.current) {
                    snappedElementRef.current.removeAttribute("data-gaze-snap");
                    snappedElementRef.current = null;
                  }
                  snapTargetRef.current = null;
                  fixationRef.current.reset();
                  selectionRef.current.reset();
                  scrollDriverRef.current.reset();
                  blinkTargetRef.current.reset();
                  setCursorPoint(null);
                  setFixationState("moving");
                  setLockedElementLabel(null);
                  if (statusRef.current === "tracking" || statusRef.current === "low_confidence") {
                    setStatus("low_confidence");
                  }
                  setGazePoint(null);
                  setSnapPreview(null);
                  qualityRef.current = null;
                  setTrackingQuality(emptyQuality(CALIBRATION_MAX_ERROR_DEG));
                  setDebugInfo(null);
                  blinkGateRef.current.reset();
                  dwellRef.current.reset();
                  if (dwellProgressRef.current !== 0) {
                    dwellProgressRef.current = 0;
                    setDwellProgress(0);
                  }
                  if (blinkProgressRef.current !== 0) {
                    blinkProgressRef.current = 0;
                    setBlinkProgress(0);
                  }
                  if (dwellElementLabelRef.current !== null) {
                    dwellElementLabelRef.current = null;
                    setDwellElementLabel(null);
                  }
                  if (announcedTargetRef.current !== null) {
                    announcedTargetRef.current = null;
                    setAnnouncedTarget(null);
                  }
                  if (pointerFrozenRef.current) {
                    pointerFrozenRef.current = false;
                    setPointerFrozen(false);
                  }
                  snapLabelRef.current = null;
                  if (canvasRef.current) {
                    const ctx = canvasRef.current.getContext("2d");
                    ctx?.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
                  }
                }
              }
            } catch (err) {
              console.warn("Eye tracking detection tick note:", err);
            }
          }

          animFrameRef.current = requestAnimationFrame(processFrame);
        };

        animFrameRef.current = requestAnimationFrame(processFrame);
      } catch (err: unknown) {
        if (!isMounted) return;
        // Turning Eye mode off while the model downloads cancels the load; that
        // is not a camera failure and must not be shown as an error.
        if (isFaceLandmarkerCancelled(err)) {
          setStatus("idle");
          setErrorMessage(null);
          return;
        }
        setStatus("error");
        const error = err as Error;
        if (
          error.name === "NotAllowedError" ||
          error.name === "PermissionDeniedError" ||
          error.name === "SecurityError"
        ) {
          setErrorMessage(
            "Camera permission was blocked. Please allow camera access in your browser to use Eye Tracking.",
          );
        } else {
          setErrorMessage(
            error.message ||
              "Camera or eye tracking model failed to initialize. Please check permissions and connection.",
          );
        }
      }
    }

    initEyeTracking();

    return () => {
      isMounted = false;
      stopStream();
    };
  }, [config.enabled, restartCounter, stopStream]);

  // Release the model when the mode is switched off or the component unmounts,
  // so the camera model is only resident while Eye mode is on.
  useEffect(() => {
    return () => {
      releaseFaceLandmarker();
    };
  }, [config.enabled]);

  return {
    status,
    errorMessage,
    gazePoint,
    faceVisible,
    dwellProgress,
    blinkProgress,
    dwellElementLabel,
    snapPreview,
    cursorPoint,
    fixationState,
    lockedElementLabel,
    announcedTarget,
    candidateChips,
    activeChipLabel,
    selectionMode,
    selectionConfidence,
    trackingQuality,
    debugInfo,
    lastClickTime,
    isPaused,
    isCalibrated,
    calibrationMetrics,
    pointerFrozen,
    togglePause,
    restartEyeTracking,
    recenter,
    resetDrift,
    resetCalibration,
    startCalibration,
    applyCalibration,
    validateCalibration,
    finishCalibration,
    cancelCalibration,
    isCalibrating,
    videoRef,
    canvasRef,
  };
}
