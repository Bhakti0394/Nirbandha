import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Camera,
  CameraOff,
  ChevronDown,
  ChevronUp,
  Hand,
  VideoOff,
} from "lucide-react";
import { useAppState } from "@/lib/app-state";
import { useHandGestures } from "@/lib/gestures/use-hand-gestures";
import { announceHandsFree, reportCameraStatus } from "@/lib/hands-free/actions";
import { HAND_POSE_LABELS } from "@/lib/gestures/types";

/**
 * The pointer ring. Position and dwell fill are read from a mutable ref every
 * animation frame, so the ring follows the hand smoothly without re-rendering
 * React on each inference frame.
 */
function HandCursor({
  cursorStateRef,
}: {
  cursorStateRef: React.RefObject<import("@/lib/gestures/use-hand-gestures").HandCursorState>;
}) {
  const ringRef = useRef<HTMLDivElement | null>(null);
  const fillRef = useRef<SVGCircleElement | null>(null);

  useEffect(() => {
    let frame = 0;
    const RADIUS = 17;
    const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

    const render = () => {
      const ring = ringRef.current;
      const state = cursorStateRef.current;
      if (ring && state) {
        if (state.visible) {
          ring.style.display = "block";
          ring.style.transform = `translate3d(${state.x - 22}px, ${state.y - 22}px, 0)`;
        } else {
          ring.style.display = "none";
        }
        ring.dataset["snapped"] = state.snapped ? "true" : "false";
        ring.dataset["pinching"] = state.pinching ? "true" : "false";
        ring.dataset["frozen"] = state.frozen ? "true" : "false";
        if (fillRef.current) {
          fillRef.current.style.strokeDashoffset = String(
            CIRCUMFERENCE * (1 - Math.max(0, Math.min(1, state.progress))),
          );
        }
      }
      frame = requestAnimationFrame(render);
    };

    frame = requestAnimationFrame(render);
    return () => cancelAnimationFrame(frame);
  }, [cursorStateRef]);

  return (
    <div
      ref={ringRef}
      aria-hidden="true"
      data-hand-cursor="true"
      data-hand-ignore="true"
      data-gaze-ignore="true"
      className="pointer-events-none fixed left-0 top-0 z-[10000] hidden size-11"
      style={{ display: "none" }}
    >
      <svg viewBox="0 0 44 44" className="size-11 -rotate-90">
        <circle
          cx="22"
          cy="22"
          r="17"
          fill="rgba(123, 211, 194, 0.22)"
          stroke="rgba(255,255,255,0.9)"
          strokeWidth="2.5"
        />
        <circle
          ref={fillRef}
          cx="22"
          cy="22"
          r="17"
          fill="none"
          stroke="#7BD3C2"
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={`${2 * Math.PI * 17}`}
          strokeDashoffset={`${2 * Math.PI * 17}`}
          className="transition-[stroke] duration-150"
        />
        <circle cx="22" cy="22" r="4" fill="#141817" />
      </svg>
    </div>
  );
}

const STATUS_TEXT: Record<string, string> = {
  tracking: "Tracking",
  paused: "Paused",
  dwelling: "Dwelling",
  scrolling: "Scrolling",
};

/**
 * Hand mode overlay: camera status, control status, dwell ring, rest reminder
 * and the optional debug panel. All of its own UI is marked so the pointer can
 * never snap to or click it.
 */
export function HandGestureIndicator() {
  const { gestureConfig, setHandsFreeEnabled } = useAppState();
  const [collapsed, setCollapsed] = useState(false);

  const {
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
    restartHandMode,
  } = useHandGestures({ config: gestureConfig });

  const cameraLive =
    status === "requesting_permission" ||
    status === "loading_model" ||
    status === "tracking" ||
    status === "low_performance" ||
    status === "paused";

  useEffect(() => {
    reportCameraStatus("gesture", cameraLive);
  }, [cameraLive]);

  const turnOff = () => {
    announceHandsFree("Hand mode off. Camera released.");
    setHandsFreeEnabled(false);
  };

  if (!gestureConfig.enabled) return null;

  const showPreviewBox =
    gestureConfig.showPreview &&
    !collapsed &&
    (status === "tracking" || status === "low_performance" || status === "paused");

  return (
    <>
      <HandCursor cursorStateRef={cursorStateRef} />

      {/* Screen-reader announcements for mode changes, highlighted targets and clicks. */}
      <div aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </div>

      {/* Rest reminder after a long session; dismissible with a normal button. */}
      {restReminder && (
        <div
          role="alertdialog"
          aria-label="Rest reminder"
          data-hand-ignore="true"
          data-gaze-ignore="true"
          className="fixed inset-x-0 top-3 z-[80] mx-auto w-[min(26rem,calc(100vw-1.5rem))] rounded-2xl border-2 border-[#191716]/70 bg-background/97 p-3 shadow-2xl"
        >
          <p className="text-sm font-semibold text-foreground">Time for a short rest</p>
          <p className="mt-1 text-xs text-muted-foreground">
            You have been using Hand mode for a while. Relax your arm, then continue when ready.
          </p>
          <button
            type="button"
            onClick={dismissRestReminder}
            className="mt-2 inline-flex min-h-9 items-center rounded-full border border-[#191716] bg-[#7BD3C2] px-3 py-1.5 text-xs font-semibold text-[#141817]"
          >
            Continue
          </button>
        </div>
      )}

      {/* Current control status: tracking, paused, dwelling or scrolling. */}
      <div
        data-hand-ignore="true"
        data-gaze-ignore="true"
        className="pointer-events-none fixed bottom-24 left-1/2 z-[60] flex -translate-x-1/2 items-center gap-2 rounded-full border border-border bg-background/95 px-3 py-1.5 text-xs font-semibold shadow-xl backdrop-blur-md"
      >
        <Hand className="size-3.5 text-brand" aria-hidden="true" />
        <span>{STATUS_TEXT[controlStatus] ?? "Paused"}</span>
        {controlStatus === "paused" && (
          <span className="font-normal text-muted-foreground">make a fist or raise your hand</span>
        )}
      </div>

      {gestureConfig.showDebugOverlay && (
        <div
          aria-live="off"
          data-hand-ignore="true"
          data-gaze-ignore="true"
          className="pointer-events-none fixed left-3 top-3 z-[70] rounded-xl border border-stone-700 bg-stone-950/92 p-2.5 font-mono text-[10px] leading-relaxed text-stone-100 shadow-2xl"
        >
          <p className="mb-1 font-bold text-[#7BD3C2]">Hand mode debug</p>
          <p>hand: {debugInfo.handDetected ? "detected" : "none"}</p>
          <p>
            raw:{" "}
            {debugInfo.raw ? `${debugInfo.raw.x.toFixed(2)}, ${debugInfo.raw.y.toFixed(2)}` : "—"}
          </p>
          <p>
            mapped:{" "}
            {debugInfo.mapped
              ? `${Math.round(debugInfo.mapped.x)}, ${Math.round(debugInfo.mapped.y)}`
              : "—"}
          </p>
          <p>
            smoothed:{" "}
            {debugInfo.smoothed
              ? `${Math.round(debugInfo.smoothed.x)}, ${Math.round(debugInfo.smoothed.y)}`
              : "—"}
          </p>
          <p>snapped: {debugInfo.snapped ?? "—"}</p>
          <p>pose: {HAND_POSE_LABELS[debugInfo.pose]}</p>
          <p>pinch distance: {debugInfo.pinchDistance.toFixed(3)}</p>
          <p>pinch state: {debugInfo.pinching ? "pinched" : "open"}</p>
          <p>status: {debugInfo.controlStatus}</p>
        </div>
      )}

      <aside
        aria-label="Hand mode status"
        data-hand-ignore="true"
        data-gaze-ignore="true"
        className="fixed bottom-4 left-4 z-50 flex max-w-xs flex-col gap-2 rounded-2xl border border-border bg-background/95 p-3.5 shadow-2xl backdrop-blur-md"
      >
        <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-2">
          <div className="flex items-center gap-2">
            <span className="relative flex size-2.5">
              {status === "tracking" && !isPaused && (
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              )}
              <span
                className={`relative inline-flex size-2.5 rounded-full ${
                  status === "tracking" && !isPaused
                    ? "bg-emerald-500"
                    : status === "paused"
                      ? "bg-amber-500"
                      : status === "permission_denied" || status === "unavailable"
                        ? "bg-destructive"
                        : "bg-stone-400"
                }`}
              />
            </span>
            <span className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              {status === "tracking" && !isPaused ? (
                <>
                  <Camera className="size-3.5 text-brand" aria-hidden="true" />
                  Camera active
                </>
              ) : status === "paused" ? (
                <>
                  <VideoOff className="size-3.5 text-amber-500" aria-hidden="true" />
                  Hand mode paused
                </>
              ) : status === "loading_model" || status === "requesting_permission" ? (
                <>
                  <Camera className="size-3.5 animate-pulse text-brand" aria-hidden="true" />
                  Connecting camera…
                </>
              ) : (
                <>
                  <CameraOff className="size-3.5 text-destructive" aria-hidden="true" />
                  Camera off
                </>
              )}
            </span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setCollapsed((value) => !value)}
              className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label={collapsed ? "Expand hand mode panel" : "Collapse hand mode panel"}
            >
              {collapsed ? (
                <ChevronUp className="size-3.5" />
              ) : (
                <ChevronDown className="size-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={turnOff}
              className="flex items-center gap-1 rounded-full border border-destructive/30 bg-destructive/10 px-2 py-0.5 text-[11px] font-semibold text-destructive transition-colors hover:bg-destructive hover:text-white"
              title="Turn the camera off now"
            >
              <CameraOff className="size-3" aria-hidden="true" />
              Turn off
            </button>
          </div>
        </div>

        <div
          className={
            showPreviewBox
              ? "relative mx-auto mt-1 h-[120px] w-40 overflow-hidden rounded-lg border border-border/80 bg-stone-950 shadow-inner"
              : "pointer-events-none fixed -left-[9999px] -top-[9999px] size-1 overflow-hidden opacity-0"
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
                aria-label="Hand tracking preview"
              />
              <div className="pointer-events-none absolute bottom-1 right-1 rounded bg-black/60 px-1 font-mono text-[9px] text-white/80">
                on-device only
              </div>
            </>
          )}
        </div>

        {!collapsed && (
          <div className="space-y-2.5 pt-1">
            {errorMessage && (
              <div
                role="alert"
                className="flex flex-col gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  <p className="leading-tight">{errorMessage}</p>
                </div>
                <div className="flex items-center gap-2 border-t border-destructive/20 pt-1">
                  <button
                    type="button"
                    onClick={restartHandMode}
                    className="rounded bg-destructive/20 px-2.5 py-1 text-[11px] font-semibold hover:bg-destructive hover:text-white"
                  >
                    Retry camera
                  </button>
                  <button
                    type="button"
                    onClick={turnOff}
                    className="rounded border border-destructive/30 px-2.5 py-1 text-[11px] hover:bg-destructive/10"
                  >
                    Turn off
                  </button>
                </div>
              </div>
            )}

            {status === "loading_model" && (
              <div className="flex items-center gap-2 py-1 text-xs text-muted-foreground">
                <span className="size-3 animate-spin rounded-full border-2 border-brand border-t-transparent" />
                <span>Loading the hand model on this device…</span>
              </div>
            )}

            {status === "low_performance" && (
              <div className="rounded border border-amber-500/30 bg-amber-500/10 p-2 text-[11px] text-amber-900 dark:text-amber-200">
                The device is tracking slowly. Hand mode keeps working with fewer updates.
              </div>
            )}

            <div className="rounded-xl border border-border/60 bg-muted/40 p-2.5 text-[11px] text-muted-foreground">
              <p>
                <strong className="text-foreground">Point</strong> with one finger to move the ring.{" "}
                <strong className="text-foreground">Hold still</strong> on a control to fill the
                ring and click.
              </p>
              <p className="mt-1">
                <strong className="text-foreground">Two fingers</strong> scroll up or down;{" "}
                <strong className="text-foreground">a fist</strong> pauses control.
              </p>
            </div>

            <div className="flex items-center justify-between pt-0.5">
              <button
                type="button"
                onClick={togglePause}
                className="text-xs text-muted-foreground underline hover:text-foreground"
              >
                {isPaused ? "Resume hand mode" : "Pause hand mode"}
              </button>
              <span className="text-[10px] text-muted-foreground">Video never leaves this tab</span>
            </div>
          </div>
        )}
      </aside>
    </>
  );
}
