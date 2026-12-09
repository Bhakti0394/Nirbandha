import { useEffect, useState, useCallback } from "react";
import {
  Eye,
  EyeOff,
  Crosshair,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  AlertTriangle,
  Camera,
  CameraOff,
  Video,
  VideoOff,
  RotateCcw,
  Target,
  Gauge,
  Bug,
  Activity,
  ArrowUp,
  ArrowDown,
  ShieldCheck,
  FlaskConical,
} from "lucide-react";
import { useAppState } from "@/lib/app-state";
import { useEyeTracking, type GazeDebugInfo } from "@/lib/eye-tracking";
import { describeAccuracy } from "@/lib/eye-tracking/gaze-quality";
import { scrollRailLayout } from "@/lib/eye-tracking/scroll-rail";
import { reportCameraStatus, scrollHandsFreeBy } from "@/lib/hands-free/actions";
import { Button } from "@/components/ui/button";
import { EyeTrackingCalibration } from "./eye-tracking-calibration";
import { GazeLab } from "./gaze-lab";

function EyeGazeDebugPanel({ info }: { info: GazeDebugInfo }) {
  return (
    <div
      data-gaze-ignore="debug"
      aria-live="off"
      className="pointer-events-none fixed left-3 top-3 z-[70] max-w-[19rem] rounded-xl border border-stone-700 bg-stone-950/92 p-2.5 font-mono text-[10px] leading-relaxed text-stone-100 shadow-2xl"
    >
      <p className="mb-1 flex items-center gap-1 font-bold text-[#7BD3C2]">
        <Bug className="size-3" /> Gaze debug
      </p>
      <p>
        raw: {info.rawX}, {info.rawY} px
      </p>
      <p>
        smoothed: {info.smoothX}, {info.smoothY} px{info.fixating ? " (fixation)" : ""}
        {info.headPointing ? " (head)" : ""}
      </p>
      <p>
        x: {info.gazeX} px (min {info.gazeXMin} / max {info.gazeXMax})
      </p>
      <p>
        y: {info.gazeY} px (min {info.gazeYMin} / max {info.gazeYMax})
      </p>
      <p>
        estimator: {info.estimator}
        {info.magicPointing ? " (MAGIC)" : ""} · σ {info.sigmaPx}px
      </p>
      <p>
        selection: {info.selectionMode} · confidence {info.confidence}%
        {info.chipCount > 0 ? ` · ${info.chipCount} chips` : ""}
      </p>
      <p>
        fixation: {info.fixationState}
        {info.fixationState === "locked"
          ? " (frozen)"
          : ` (${info.eyelidOpenness.toFixed(2)} open)`}
      </p>
      <p>locked: {info.lockedElement ?? "none"}</p>
      <p>dwell: {info.dwellProgress}%</p>
      <p>eyelid openness: {info.eyelidOpenness.toFixed(2)}</p>
      <p>
        gains: x {info.gainX ?? "—"} / y {info.gainY ?? "—"}
      </p>
      <p>
        snap:{" "}
        {info.snapLabel
          ? `${info.snapLabel} · ${info.snapDistance}px · ${info.snapScore}%`
          : "none"}
      </p>
      <p>
        blink: {info.blinkState}
        {info.blinkState === "closed"
          ? ` ${info.blinkHeldMs}/${info.blinkHoldTargetMs}ms (${info.blinkProgress}%)`
          : ""}
      </p>
      <p>
        head: yaw {info.headYaw}° pitch {info.headPitch}° roll {info.headRoll}°
      </p>
      {info.scrollRail && <p className="text-[#7BD3C2]">scroll rail: {info.scrollRail}</p>}
      <p>
        accuracy:{" "}
        {!info.calibrated
          ? "not calibrated"
          : info.errorPx === null
            ? "not validated"
            : `±${info.errorPx}px${info.errorDeg !== null ? ` ≈ ${info.errorDeg}°` : ""}`}
      </p>
      <p className="flex items-center gap-1">
        face conditions: {info.quality}%{" "}
        <span className="inline-block h-1.5 w-14 rounded bg-stone-700 align-middle">
          <span
            className={`block h-full rounded ${
              info.quality >= 80
                ? "bg-emerald-400"
                : info.quality >= 55
                  ? "bg-amber-400"
                  : "bg-red-400"
            }`}
            style={{ width: `${Math.max(0, Math.min(100, info.quality))}%` }}
          />
        </span>
      </p>
      {info.scrollBand && (
        <p className="text-[#7BD3C2]">
          scroll band: {info.scrollBand === "up" ? "top ↑" : "bottom ↓"}
        </p>
      )}
      {info.issues.slice(0, 2).map((issue) => (
        <p key={issue} className="text-amber-300">
          • {issue}
        </p>
      ))}
    </div>
  );
}

/** Camera-active badge, visible whenever the stream is open. */
function CameraActiveBadge({ visible, frozen }: { visible: boolean; frozen: boolean }) {
  if (!visible) return null;
  return (
    <div
      data-gaze-ignore="camera-badge"
      className="pointer-events-none fixed bottom-4 right-4 z-[65] flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 shadow-md backdrop-blur-sm dark:text-emerald-300"
    >
      <span className="relative flex size-2">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-70" />
        <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
      </span>
      <Camera className="size-3" aria-hidden="true" />
      Eye camera on — on this device only
      {frozen && <span className="font-normal">· frozen</span>}
    </div>
  );
}

export function EyeGazeOverlay() {
  const { eyeTrackingConfig, setEyeTrackingConfig } = useAppState();
  const [collapsed, setCollapsed] = useState(false);
  const [labOpen, setLabOpen] = useState(false);
  const [clickRipple, setClickRipple] = useState<{ x: number; y: number; id: number } | null>(null);

  const handleGazeClick = useCallback((_el: HTMLElement, x: number, y: number) => {
    setClickRipple({ x, y, id: Date.now() });
    setTimeout(() => setClickRipple(null), 600);
  }, []);

  const {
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
    trackingQuality,
    debugInfo,
    isPaused,
    isCalibrated,
    calibrationMetrics,
    pointerFrozen,
    togglePause,
    restartEyeTracking,
    recenter,
    resetDrift,
    startCalibration,
    applyCalibration,
    validateCalibration,
    finishCalibration,
    cancelCalibration,
    isCalibrating,
    videoRef,
    canvasRef,
  } = useEyeTracking({
    config: eyeTrackingConfig,
    onGazeClick: handleGazeClick,
  });

  // The unified hands-free menu starts calibration from its one setup rather
  // than exposing a second eye-tracking control of its own.
  useEffect(() => {
    const onStart = () => startCalibration();
    window.addEventListener("ableo:eye-start-calibration", onStart);
    return () => window.removeEventListener("ableo:eye-start-calibration", onStart);
  }, [startCalibration]);

  useEffect(() => {
    const onRecenter = () => recenter();
    window.addEventListener("ableo:eye-recenter", onRecenter);
    return () => window.removeEventListener("ableo:eye-recenter", onRecenter);
  }, [recenter]);

  useEffect(() => {
    const onOpenLab = () => setLabOpen(true);
    window.addEventListener("ableo:gaze-lab-open", onOpenLab);
    return () => window.removeEventListener("ableo:gaze-lab-open", onOpenLab);
  }, []);

  // Larger controls and extra spacing only while gaze is the pointing device.
  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.dataset["gazeMode"] = eyeTrackingConfig.enabled ? "true" : "false";
    return () => {
      document.documentElement.dataset["gazeMode"] = "false";
    };
  }, [eyeTrackingConfig.enabled]);

  const cameraLive =
    status === "requesting_permission" ||
    status === "initializing" ||
    status === "loading_model" ||
    status === "tracking" ||
    status === "low_confidence" ||
    status === "paused";

  useEffect(() => {
    reportCameraStatus("eye", cameraLive);
  }, [cameraLive]);

  if (!eyeTrackingConfig.enabled) {
    return null;
  }

  // Circular progress calculations for SVG ring (radius 22, circumference ~138.2)
  const radius = 22;
  const circumference = 2 * Math.PI * radius;
  // The ring fills for a dwell and for a deliberate blink, whichever is active.
  const ringProgress = Math.max(dwellProgress, blinkProgress);
  const strokeDashoffset = circumference - ringProgress * circumference;
  const ringPoint =
    cursorPoint ?? (gazePoint ? { x: gazePoint.clientX, y: gazePoint.clientY } : null);
  const cursorVisible =
    eyeTrackingConfig.showPointer &&
    !!ringPoint &&
    status === "tracking" &&
    faceVisible &&
    !isPaused;
  const locked = fixationState === "locked";
  const rail =
    eyeTrackingConfig.scrollRailEnabled && typeof window !== "undefined"
      ? scrollRailLayout({ width: window.innerWidth, height: window.innerHeight })
      : null;
  const railActive = debugInfo?.scrollRail ?? null;

  const showPreviewBox =
    eyeTrackingConfig.showCameraPreview &&
    !collapsed &&
    (status === "tracking" ||
      status === "paused" ||
      status === "initializing" ||
      status === "loading_model");

  const warnings = (trackingQuality?.issues ?? []).filter(
    (issue) => !issue.startsWith("Eyes closed") && !issue.startsWith("Not calibrated"),
  );
  const accuracy = trackingQuality?.accuracy ?? null;
  const calibrationWeak = isCalibrated && calibrationMetrics?.passed === false;

  const bandsOn = eyeTrackingConfig.edgeScrollEnabled;
  const inTopBand =
    bandsOn && gazePoint ? gazePoint.clientY < eyeTrackingConfig.edgeScrollBandPx : false;
  const inBottomBand =
    bandsOn && gazePoint
      ? gazePoint.clientY >
        (typeof window !== "undefined" ? window.innerHeight : 800) -
          eyeTrackingConfig.edgeScrollBandPx
      : false;

  return (
    <>
      {/* Screen-reader announcements for the highlighted control and mode. */}
      <div aria-live="polite" aria-atomic="true" className="sr-only">
        {announcedTarget}
      </div>

      {/* Top/bottom gaze-scrolling band hints, only while the pointer is there. */}
      {(inTopBand || inBottomBand) && (
        <div
          data-gaze-ignore="scroll-band"
          aria-hidden="true"
          className={`pointer-events-none fixed inset-x-0 z-[60] flex h-9 items-center justify-center gap-1.5 bg-gradient-to-b text-[11px] font-semibold text-white ${
            inTopBand
              ? "top-0 from-stone-950/85 to-transparent"
              : "bottom-0 from-transparent to-stone-950/85"
          }`}
        >
          {inTopBand ? <ArrowUp className="size-3.5" /> : <ArrowDown className="size-3.5" />}
          {inTopBand ? "Scrolling up" : "Scrolling down"}
        </div>
      )}

      {/* Scroll rail: two large dwellable buttons at 30% and 70% of the
          viewport height. The geometry is handled by the eye hook; these are
          also real buttons so a mouse or keyboard can scroll with them. */}
      {rail && status === "tracking" && !isPaused && !isCalibrating && (
        <div data-gaze-ignore="scroll-rail" className="fixed inset-0 z-[55] pointer-events-none">
          {rail.buttons.map((button) => (
            <button
              key={button.id}
              type="button"
              onClick={() =>
                scrollHandsFreeBy(
                  (button.id === "up" ? -1 : 1) * Math.round(window.innerHeight * 0.6),
                )
              }
              aria-label={button.label}
              title={`${button.label} (look at it and hold to scroll)`}
              className={`pointer-events-auto absolute flex flex-col items-center justify-center gap-2 rounded-2xl border-2 text-sm font-bold shadow-xl backdrop-blur-sm transition-colors ${
                railActive === button.id
                  ? "border-emerald-400 bg-emerald-500/25 text-emerald-50"
                  : "border-border bg-background/85 text-foreground hover:bg-secondary"
              }`}
              style={{
                left: button.left,
                top: button.top,
                width: button.width,
                height: button.height,
              }}
            >
              {button.id === "up" ? (
                <ArrowUp className="size-8" aria-hidden="true" />
              ) : (
                <ArrowDown className="size-8" aria-hidden="true" />
              )}
              <span>{button.label}</span>
            </button>
          ))}
        </div>
      )}

      {/* 1. Live Gaze Pointer Reticle */}
      {cursorVisible && ringPoint && (
        <div
          data-gaze-ignore="cursor"
          className="pointer-events-none fixed left-0 top-0 z-[9999] will-change-transform"
          style={{ transform: `translate3d(${ringPoint.x}px, ${ringPoint.y}px, 0)` }}
          aria-hidden="true"
        >
          <div
            className={`relative flex -translate-x-1/2 -translate-y-1/2 items-center justify-center transition-[width,height] duration-150 ${
              locked ? "size-20" : "size-14"
            }`}
          >
            <svg
              viewBox="0 0 56 56"
              className={`-rotate-90 transform ${locked ? "size-20" : "size-14"}`}
            >
              <circle
                cx="28"
                cy="28"
                r={radius}
                className="stroke-black/20 dark:stroke-white/20 fill-none"
                strokeWidth="3.5"
              />
              <circle
                cx="28"
                cy="28"
                r={radius}
                className={`fill-none transition-all duration-75 ${
                  pointerFrozen
                    ? "stroke-amber-400 fill-amber-400/10"
                    : locked
                      ? "stroke-emerald-400 fill-emerald-400/10"
                      : "stroke-brand fill-brand/10"
                }`}
                strokeWidth="4"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                strokeLinecap="round"
              />
            </svg>

            {/* Locked ring: bigger and green, so Moving and Locked are
                distinguishable without reading any text. */}
            {locked && (
              <span className="absolute inset-0 rounded-full border-2 border-emerald-400/80" />
            )}

            <div
              className={`absolute rounded-full shadow-[0_0_8px_rgba(20,24,23,0.6)] ring-2 ring-white dark:ring-stone-900 ${
                pointerFrozen
                  ? "size-2.5 bg-amber-400"
                  : locked
                    ? "size-4 bg-emerald-400"
                    : "size-3 bg-brand"
              }`}
            />

            <span
              className={`absolute -bottom-6 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-stone-950/90 px-1.5 py-0.5 text-[9px] font-semibold ${
                locked ? "text-emerald-300" : "text-stone-300"
              }`}
            >
              {pointerFrozen ? "frozen" : locked ? "locked" : "moving"}
            </span>
            {locked && lockedElementLabel && (
              <span className="absolute -top-7 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-emerald-950/90 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-200">
                {lockedElementLabel}
              </span>
            )}
          </div>

          {/* Label of the control that will be activated (snapped target). */}
          {(snapPreview ?? (dwellElementLabel ? { label: dwellElementLabel } : null)) &&
            ringProgress > 0.15 && (
              <div className="absolute top-14 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-md bg-stone-950/90 px-2 py-0.5 text-[10px] font-semibold text-white shadow-md backdrop-blur-xs">
                {snapPreview?.label ?? dwellElementLabel}
              </div>
            )}
        </div>
      )}

      {/* Gaze looks off: offer the two recovery actions, both one dwell away. */}
      {isCalibrated &&
        calibrationMetrics?.validationErrorDeg !== undefined &&
        calibrationMetrics.validationErrorDeg > 4 && (
          <div className="fixed bottom-16 left-1/2 z-[58] flex -translate-x-1/2 flex-wrap items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-950/90 px-3 py-2 text-xs text-amber-100 shadow-xl">
            <AlertTriangle className="size-4 shrink-0" />
            <span>
              Gaze looks off (±{calibrationMetrics.validationErrorDeg}° measured). Recenter, or
              recalibrate.
            </span>
            <button
              type="button"
              onClick={recenter}
              className="rounded-full bg-amber-500 px-2.5 py-1 font-bold text-stone-950"
            >
              Recenter
            </button>
            <button
              type="button"
              onClick={resetDrift}
              className="rounded-full border border-amber-300/50 px-2.5 py-1 font-semibold"
            >
              Reset drift
            </button>
          </div>
        )}

      {/* 2. Visual Click Ripple Indicator */}
      {clickRipple && (
        <div
          key={clickRipple.id}
          className="pointer-events-none fixed z-[9998] size-16 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-brand bg-brand/30 animate-ping"
          style={{ left: `${clickRipple.x}px`, top: `${clickRipple.y}px` }}
          aria-hidden="true"
        />
      )}

      {/* Disambiguation chips: large, spaced targets for an ambiguous gaze. */}
      {candidateChips.length > 0 && (
        <div data-gaze-ignore="chips" className="pointer-events-none fixed inset-0 z-[56]">
          {candidateChips.map((chip) => (
            <button
              key={`${chip.label}-${chip.left}-${chip.top}`}
              type="button"
              data-gaze-chip="true"
              aria-label={chip.label}
              className={`pointer-events-auto absolute flex items-center justify-center rounded-2xl border-2 text-sm font-bold shadow-xl backdrop-blur-sm transition-colors ${
                activeChipLabel === chip.label
                  ? "border-emerald-400 bg-emerald-500/30 text-emerald-50"
                  : "border-border bg-background/90 text-foreground hover:bg-secondary"
              }`}
              style={{ left: chip.left, top: chip.top, width: chip.width, height: chip.height }}
            >
              {chip.label}
            </button>
          ))}
          <div className="pointer-events-none fixed bottom-20 left-1/2 z-[57] -translate-x-1/2 rounded-full border border-amber-500/40 bg-amber-950/90 px-3 py-1 text-xs font-semibold text-amber-100 shadow-xl">
            Ambiguous — look at a choice and hold
          </div>
        </div>
      )}

      {/* 3. Debug overlay: raw, smoothed, snapped, error, blink, head pose */}
      {eyeTrackingConfig.showDebugOverlay && debugInfo && <EyeGazeDebugPanel info={debugInfo} />}

      {/* Camera-active indicator */}
      <CameraActiveBadge visible={cameraLive} frozen={pointerFrozen} />

      {/* 4. Floating Eye Tracking Status & Quick Controls */}
      <aside
        data-gaze-ignore="status"
        aria-label="Eye Tracking Assistive Status"
        className="fixed right-4 top-20 z-50 flex max-w-xs flex-col gap-2 rounded-2xl border border-border/80 bg-background/95 p-3.5 shadow-2xl backdrop-blur-md transition-all dark:border-stone-700"
      >
        {/* Header bar: Status + 1-Click Turn Off */}
        <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-2">
          <div className="flex items-center gap-2">
            <span className="relative flex size-2.5">
              {status === "tracking" && !isPaused && (
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              )}
              <span
                className={`relative inline-flex size-2.5 rounded-full ${
                  status === "tracking" && !isPaused && faceVisible
                    ? "bg-emerald-500"
                    : isPaused
                      ? "bg-amber-500"
                      : status === "error"
                        ? "bg-destructive"
                        : "bg-brand animate-pulse"
                }`}
              />
            </span>
            <span className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              {status === "tracking" && !isPaused && pointerFrozen ? (
                <>
                  <Eye className="size-3.5 text-amber-500" />
                  Frozen — hold to select
                </>
              ) : status === "tracking" && !isPaused && faceVisible ? (
                <>
                  <Camera className="size-3.5 text-brand" />
                  Tracking your gaze
                </>
              ) : status === "tracking" && !isPaused ? (
                <>
                  <Camera className="size-3.5 text-amber-500" />
                  Camera on — face not found
                </>
              ) : status === "low_confidence" ? (
                <>
                  <Camera className="size-3.5 text-amber-500" />
                  Can’t see your face
                </>
              ) : isPaused ? (
                <>
                  <VideoOff className="size-3.5 text-amber-500" />
                  Gaze paused
                </>
              ) : status === "loading_model" ? (
                <>
                  <Camera className="size-3.5 text-brand animate-pulse" />
                  Loading eye model…
                </>
              ) : status === "requesting_permission" || status === "initializing" ? (
                <>
                  <Camera className="size-3.5 text-brand animate-pulse" />
                  Starting camera…
                </>
              ) : status === "error" ? (
                <>
                  <CameraOff className="size-3.5 text-destructive" />
                  Camera unavailable
                </>
              ) : (
                <>
                  <CameraOff className="size-3.5 text-muted-foreground" />
                  Eye gaze off
                </>
              )}
            </span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() =>
                setEyeTrackingConfig((p) => ({ ...p, showDebugOverlay: !p.showDebugOverlay }))
              }
              className={`rounded p-1 hover:bg-muted ${
                eyeTrackingConfig.showDebugOverlay
                  ? "text-brand"
                  : "text-muted-foreground hover:text-foreground"
              }`}
              aria-pressed={eyeTrackingConfig.showDebugOverlay}
              aria-label="Toggle gaze debug overlay"
              title="Show raw and smoothed gaze, snapped target, error and blink state"
            >
              <Bug className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label={
                collapsed ? "Expand eye tracking preview" : "Collapse eye tracking preview"
              }
              title={collapsed ? "Expand" : "Collapse"}
            >
              {collapsed ? (
                <ChevronUp className="size-3.5" />
              ) : (
                <ChevronDown className="size-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setEyeTrackingConfig((p) => ({ ...p, enabled: false }))}
              className="flex items-center gap-1 rounded-full border border-destructive/30 bg-destructive/10 px-2 py-0.5 text-[11px] font-semibold text-destructive transition-colors hover:bg-destructive hover:text-white"
              title="Turn off eye tracking immediately"
            >
              <EyeOff className="size-3" />
              Turn Off
            </button>
          </div>
        </div>

        {/* Camera preview, kept mounted in the DOM to prevent stream teardown */}
        <div
          className={
            showPreviewBox
              ? "relative mx-auto mt-1 h-[120px] w-44 overflow-hidden rounded-lg border border-border/80 bg-stone-950 shadow-inner"
              : "pointer-events-none fixed -top-[9999px] -left-[9999px] size-1 overflow-hidden opacity-0"
          }
        >
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className={
              showPreviewBox
                ? "absolute inset-0 h-full w-full -scale-x-100 object-cover"
                : "size-1 pointer-events-none"
            }
            aria-hidden="true"
            tabIndex={-1}
          />
          {showPreviewBox && (
            <>
              <canvas
                ref={canvasRef}
                width={320}
                height={240}
                className="pointer-events-none absolute inset-0 h-full w-full object-cover"
                aria-label="Iris and eye tracking live preview"
              />
              <div className="pointer-events-none absolute right-1 bottom-1 flex items-center gap-1 rounded bg-black/60 px-1.5 py-0.5 font-mono text-[9px] text-white/80">
                <span className="size-1.5 animate-pulse rounded-full bg-emerald-400" />
                <span>Iris Tracking</span>
              </div>
            </>
          )}
        </div>

        {/* Collapsible Body */}
        {!collapsed && (
          <div className="space-y-2 pt-1">
            {/* Error Message with Retry Camera option */}
            {errorMessage && (
              <div
                role="alert"
                className="flex flex-col gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle className="mt-0.5 size-4 shrink-0" />
                  <p className="leading-tight">{errorMessage}</p>
                </div>
                <div className="flex items-center gap-2 border-t border-destructive/20 pt-1">
                  <button
                    type="button"
                    onClick={restartEyeTracking}
                    className="flex items-center gap-1 rounded bg-destructive/20 px-2.5 py-1 text-[11px] font-semibold transition-colors hover:bg-destructive hover:text-white"
                  >
                    <RotateCcw className="size-3" />
                    Retry Camera
                  </button>
                  <button
                    type="button"
                    onClick={() => setEyeTrackingConfig((p) => ({ ...p, enabled: false }))}
                    className="rounded border border-destructive/30 px-2.5 py-1 text-[11px] transition-colors hover:bg-destructive/10"
                  >
                    Turn Off
                  </button>
                </div>
              </div>
            )}

            {(status === "loading_model" ||
              status === "requesting_permission" ||
              status === "initializing") && (
              <div className="flex items-center gap-2 py-1 text-xs text-muted-foreground">
                <span className="size-3 animate-spin rounded-full border-2 border-brand border-t-transparent" />
                <span>
                  {status === "loading_model"
                    ? "Loading vision model..."
                    : "Connecting to camera..."}
                </span>
              </div>
            )}

            {!errorMessage && (
              <>
                {/* Face/lighting conditions, kept separate from accuracy */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1 text-muted-foreground">
                      <Gauge className="size-3.5" />
                      Face conditions
                    </span>
                    <span className="font-semibold text-foreground">
                      {trackingQuality ? `${trackingQuality.score}%` : "—"}
                    </span>
                  </div>
                  <div
                    className="h-1.5 overflow-hidden rounded-full bg-muted"
                    role="meter"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={trackingQuality?.score ?? 0}
                    aria-label="Face and lighting conditions"
                  >
                    <div
                      className={`h-full rounded-full transition-all ${
                        !trackingQuality
                          ? "bg-muted-foreground/40"
                          : trackingQuality.level === "good"
                            ? "bg-emerald-500"
                            : trackingQuality.level === "fair"
                              ? "bg-amber-500"
                              : "bg-destructive"
                      }`}
                      style={{ width: `${trackingQuality?.score ?? 0}%` }}
                    />
                  </div>
                </div>

                {/* Accuracy is its own, measured line — never a guess. */}
                <div className="flex items-start justify-between gap-2 rounded-lg border border-border/60 bg-muted/40 px-2 py-1.5 text-[11px]">
                  <span className="flex items-center gap-1 text-muted-foreground">
                    <Activity className="size-3.5 shrink-0" />
                    Accuracy
                  </span>
                  <span
                    className={`text-right font-semibold ${
                      accuracy && accuracy.validated
                        ? accuracy.passed
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-amber-600 dark:text-amber-400"
                        : "text-muted-foreground"
                    }`}
                  >
                    {accuracy
                      ? describeAccuracy(accuracy)
                      : "Not measured yet — calibrate and validate"}
                  </span>
                </div>

                {/* Conditions the user can fix */}
                {(warnings.length > 0 || calibrationWeak) && (
                  <ul className="space-y-1 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2 text-[11px] leading-snug text-amber-800 dark:text-amber-200">
                    {calibrationWeak && (
                      <li className="flex items-start gap-1.5 font-semibold">
                        <AlertTriangle className="mt-0.5 size-3 shrink-0" />
                        Calibration error is above target — recalibrate for accurate clicking.
                      </li>
                    )}
                    {warnings.slice(0, 3).map((issue) => (
                      <li key={issue} className="flex items-start gap-1.5">
                        <AlertTriangle className="mt-0.5 size-3 shrink-0" />
                        {issue}
                      </li>
                    ))}
                  </ul>
                )}

                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Click Trigger:</span>
                  <span className="font-semibold capitalize text-foreground">
                    {eyeTrackingConfig.clickMode}
                    {eyeTrackingConfig.clickMode !== "dwell"
                      ? ` · hold ${eyeTrackingConfig.blinkHoldMs}ms`
                      : ` (${eyeTrackingConfig.dwellTimeMs}ms)`}
                  </span>
                </div>

                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Scroll bands:</span>
                  <span className="font-semibold text-foreground">
                    {eyeTrackingConfig.edgeScrollEnabled
                      ? `Top & bottom (${eyeTrackingConfig.edgeScrollBandPx}px)`
                      : "Off"}
                  </span>
                </div>

                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Head pointing:</span>
                  <span className="font-semibold text-foreground">
                    {eyeTrackingConfig.headPointingEnabled ? "On" : "Off"}
                  </span>
                </div>

                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Estimator:</span>
                  <span className="font-semibold text-foreground">
                    {calibrationMetrics?.estimator === "model"
                      ? `measured model${calibrationMetrics.cvP90ErrorDeg !== undefined ? ` · ${calibrationMetrics.cvP90ErrorDeg}° CV` : ""}`
                      : isCalibrated
                        ? "previous surface"
                        : "not calibrated"}
                  </span>
                </div>

                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Selection sigma:</span>
                  <span className="font-semibold text-foreground">
                    {calibrationMetrics?.sigmaX !== undefined
                      ? `${calibrationMetrics.sigmaX} × ${calibrationMetrics.sigmaY} px`
                      : "not measured"}
                  </span>
                </div>

                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Scroll rail:</span>
                  <span className="font-semibold text-foreground">
                    {eyeTrackingConfig.scrollRailEnabled ? "On (right edge)" : "Off"}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 pt-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 flex-1 gap-1 border-border text-xs font-medium"
                    onClick={recenter}
                    disabled={status !== "tracking"}
                    title="Make your current posture neutral: the cursor moves to the middle of the screen"
                  >
                    <Crosshair className="size-3" />
                    Recenter
                  </Button>
                  <Button
                    type="button"
                    variant={isCalibrated ? "outline" : "default"}
                    size="sm"
                    className={`h-7 gap-1 text-xs font-medium ${
                      isCalibrated
                        ? "border-emerald-500/50 text-emerald-600 dark:text-emerald-400"
                        : ""
                    }`}
                    onClick={startCalibration}
                    title="Run 9-point calibration, then a 5-point validation"
                    disabled={status !== "tracking"}
                  >
                    <Target className="size-3" />
                    {isCalibrated ? "Re-calibrate" : "Calibrate"}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 gap-1 border-border text-xs font-medium"
                    onClick={() =>
                      setEyeTrackingConfig((p) => ({
                        ...p,
                        showCameraPreview: !p.showCameraPreview,
                      }))
                    }
                    title={
                      eyeTrackingConfig.showCameraPreview
                        ? "Hide camera preview"
                        : "Show camera preview"
                    }
                  >
                    {eyeTrackingConfig.showCameraPreview ? (
                      <VideoOff className="size-3" />
                    ) : (
                      <Video className="size-3" />
                    )}
                  </Button>
                </div>

                <div className="flex gap-1.5 pt-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 flex-1 gap-1 border-border text-xs font-medium"
                    onClick={() => setLabOpen(true)}
                    disabled={status !== "tracking"}
                    title="Measure hit rate, wrong-target activations and per-row error"
                  >
                    <FlaskConical className="size-3" />
                    Gaze Lab
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 flex-1 gap-1 border-border text-xs font-medium"
                    onClick={resetDrift}
                    disabled={status !== "tracking"}
                    title="Forget the drift learned from confirmed selections"
                  >
                    <RotateCcw className="size-3" />
                    Reset drift
                  </Button>
                </div>

                {/* Calibration status badge — no invented percentage. */}
                {isCalibrated && (
                  <div className="flex items-center justify-between pt-0.5 text-xs text-emerald-600 dark:text-emerald-400">
                    <div className="flex items-center gap-1.5">
                      <span className="size-1.5 animate-pulse rounded-full bg-emerald-500" />
                      <span>Calibrated ({calibrationMetrics?.mode ?? "9-point"})</span>
                    </div>
                    {calibrationMetrics && (
                      <span className="font-mono text-[10px] text-muted-foreground">
                        {calibrationMetrics.validationErrorPx !== undefined
                          ? `±${calibrationMetrics.validationErrorPx}px ≈ ±${calibrationMetrics.validationErrorDeg}°`
                          : "not validated"}
                      </span>
                    )}
                  </div>
                )}

                {/* Short instruction: the only two ways a gaze selects */}
                <p className="text-[10px] leading-snug text-muted-foreground">
                  Look at a control and hold still: the ring locks onto it, then the dwell ring
                  fills and presses it. Deliberate blink, if you turned it on, works only while
                  locked. Look into the top or bottom band to scroll, or use the scroll buttons at
                  the right edge. Keyboard and voice always work too.
                </p>

                <div className="flex items-center justify-between border-t border-border/40 pt-1">
                  <button
                    type="button"
                    onClick={togglePause}
                    className="text-xs text-muted-foreground underline hover:text-foreground"
                  >
                    {isPaused ? "Resume tracking" : "Pause tracking"}
                  </button>
                  <span className="flex items-center gap-1 text-[10px] text-muted-foreground">
                    <ShieldCheck className="size-3" />
                    On-device only
                  </span>
                </div>
              </>
            )}
          </div>
        )}
      </aside>

      {/* 5. Measurement lab */}
      {labOpen && (
        <GazeLab
          gazePoint={gazePoint}
          metrics={calibrationMetrics}
          config={eyeTrackingConfig}
          onConfigChange={setEyeTrackingConfig}
          onClose={() => setLabOpen(false)}
        />
      )}

      {/* 6. Calibration Overlay */}
      {isCalibrating && (status === "tracking" || status === "low_confidence") && (
        <EyeTrackingCalibration
          gazePoint={gazePoint}
          metrics={calibrationMetrics}
          onComplete={applyCalibration}
          onValidate={validateCalibration}
          onFinish={finishCalibration}
          onCancel={cancelCalibration}
        />
      )}
    </>
  );
}
