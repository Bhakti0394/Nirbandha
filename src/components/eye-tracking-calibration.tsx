import { useEffect, useRef, useState, useCallback } from "react";
import {
  X,
  CheckCircle2,
  Target,
  Sparkles,
  RefreshCw,
  Volume2,
  VolumeX,
  AlertTriangle,
  Eye,
  ShieldCheck,
} from "lucide-react";
import type { GazePoint, CalibrationSample, CalibrationValidation } from "@/lib/eye-tracking";
import {
  CALIBRATION_MAX_ERROR_DEG,
  CALIBRATION_POINTS,
  VALIDATION_POINTS,
  EYE_CALIBRATION_MODE,
  FOLLOW_STAGE_MS,
  MIN_FOLLOW_SAMPLES,
  followPathPoint,
  isCleanCalibrationFrame,
  pixelsPerDegree,
  type CalibrationFrame,
  type CalibrationMetrics,
  type CalibrationSample as CalibrationSampleType,
  type CalibrationTarget,
} from "@/lib/eye-tracking";
import { Button } from "@/components/ui/button";

type Stage = "welcome" | "calibrate" | "follow" | "validate" | "result";
type Phase = "settle" | "collect";

const SETTLE_MS = 600;
const COLLECT_MS = 1500;
const VALIDATION_COLLECT_MS = 1200;
/** Fewer usable frames than this at a point means the eyes were not visible. */
const MIN_SAMPLES = 8;

function playTone(
  freq: number,
  type: OscillatorType = "sine",
  duration: number = 0.1,
  gainVal = 0.1,
) {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(gainVal, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  } catch {
    // Audio context may be restricted
  }
}

function playPointSuccessSound() {
  playTone(587.33, "sine", 0.08, 0.08);
  setTimeout(() => playTone(880, "sine", 0.15, 0.1), 80);
}

function playCompletionFanfare() {
  playTone(523.25, "triangle", 0.15, 0.12);
  setTimeout(() => playTone(659.25, "triangle", 0.15, 0.12), 120);
  setTimeout(() => playTone(783.99, "triangle", 0.2, 0.15), 240);
  setTimeout(() => playTone(1046.5, "triangle", 0.35, 0.18), 380);
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1]! + sorted[mid]!) / 2 : sorted[mid]!;
}

/**
 * Robust average for one axis: the median is used to measure spread, then
 * samples far from it (a blink, a glance at the cursor, a micro-saccade) are
 * dropped before averaging.
 */
function robustMean(values: number[]): { value: number; count: number } {
  if (values.length === 0) return { value: 0, count: 0 };
  const med = median(values);
  const mad = median(values.map((v) => Math.abs(v - med)));
  const limit = Math.max(14, 3 * 1.4826 * mad);
  const kept = values.filter((v) => Math.abs(v - med) <= limit);
  const usable = kept.length >= Math.min(4, values.length) ? kept : values;
  const value = usable.reduce((sum, v) => sum + v, 0) / usable.length;
  return { value, count: usable.length };
}

function spread(values: number[]): number {
  if (values.length < 2) return 0;
  return Math.max(...values) - Math.min(...values);
}

type Props = {
  gazePoint: GazePoint | null;
  /** Metrics from the calibration that was just fitted, for the result screen. */
  metrics: CalibrationMetrics | null;
  onComplete: (samples: CalibrationSampleType[], frames: CalibrationFrame[]) => void;
  onValidate: (samples: CalibrationSample[]) => CalibrationValidation | null;
  onFinish: (validation: CalibrationValidation | null) => void;
  onCancel: () => void;
};

/**
 * Eye-mode calibration: a fixed nine-point grid, then a five-point held-out
 * validation, then an honest accuracy report. The user cannot pick a smaller
 * grid, because a five- or thirteen-point surface changes the error they see.
 */
export function EyeTrackingCalibration({
  gazePoint,
  metrics: calibrationSummary,
  onComplete,
  onValidate,
  onFinish,
  onCancel,
}: Props) {
  const [stage, setStage] = useState<Stage>("welcome");
  const [currentIdx, setCurrentIdx] = useState(0);
  const [phase, setPhase] = useState<Phase>("settle");
  const [progress, setProgress] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [validation, setValidation] = useState<CalibrationValidation | null>(null);
  const [attempts, setAttempts] = useState(0);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [sampleCount, setSampleCount] = useState(0);

  const activePoints: readonly CalibrationTarget[] =
    stage === "validate" ? VALIDATION_POINTS : CALIBRATION_POINTS;

  const gazeRef = useRef(gazePoint);
  gazeRef.current = gazePoint;

  const perPointRef = useRef<Array<{ xs: number[]; ys: number[] }>>([]);
  const validationSamplesRef = useRef<CalibrationSample[]>([]);
  const gridSamplesRef = useRef<CalibrationSample[]>([]);
  const framesRef = useRef<CalibrationFrame[]>([]);
  const previousFrameRef = useRef<{ x: number; y: number; at: number } | null>(null);
  const phaseStartRef = useRef(performance.now());
  const animRef = useRef<number | null>(null);
  const stageRef = useRef<Stage>(stage);
  stageRef.current = stage;
  const idxRef = useRef(currentIdx);
  idxRef.current = currentIdx;

  const resetPointBuffers = useCallback((count: number) => {
    perPointRef.current = Array.from({ length: count }, () => ({ xs: [], ys: [] }));
  }, []);

  const handleStart = () => {
    resetPointBuffers(CALIBRATION_POINTS.length);
    validationSamplesRef.current = [];
    gridSamplesRef.current = [];
    framesRef.current = [];
    previousFrameRef.current = null;
    setCurrentIdx(0);
    setPhase("settle");
    setProgress(0);
    setValidation(null);
    setSetupError(null);
    setSampleCount(0);
    setStage("calibrate");
    phaseStartRef.current = performance.now();
    if (soundEnabled) playTone(440, "sine", 0.12, 0.08);
  };

  const handleRecalibrate = () => {
    setValidation(null);
    setStage("welcome");
    setCurrentIdx(0);
    setProgress(0);
    setSetupError(null);
  };

  /** Turn the collected frame buffers into one robust sample per target. */
  const buildCalibrationSamples = useCallback((): CalibrationSample[] | null => {
    const w = typeof window !== "undefined" ? window.innerWidth : 1200;
    const h = typeof window !== "undefined" ? window.innerHeight : 800;
    const samples: CalibrationSample[] = [];
    let weakPoints = 0;

    for (let i = 0; i < CALIBRATION_POINTS.length; i++) {
      const point = CALIBRATION_POINTS[i]!;
      const buffer = perPointRef.current[i];
      if (!buffer) continue;
      const x = robustMean(buffer.xs);
      const y = robustMean(buffer.ys);
      if (x.count < MIN_SAMPLES || y.count < MIN_SAMPLES) {
        weakPoints += 1;
        continue;
      }
      // A very wide spread means the gaze wandered; the point is unreliable.
      if (spread(buffer.xs) > w * 0.35 || spread(buffer.ys) > h * 0.35) {
        weakPoints += 1;
        continue;
      }
      samples.push({
        targetX: point.fx * w,
        targetY: point.fy * h,
        measuredX: x.value,
        measuredY: y.value,
      });
    }

    // The bi-quadratic surface needs the full grid. If two points were lost the
    // surface no longer represents the screen, so the user is asked to retry
    // rather than silently producing a worse calibration.
    if (weakPoints > 0 || samples.length < CALIBRATION_POINTS.length) {
      setSetupError(
        `Only ${samples.length} of ${CALIBRATION_POINTS.length} points had a clear view of both ` +
          "eyes. Move into the camera's view, keep your eyes open, and try again.",
      );
      setStage("welcome");
      return null;
    }
    return samples;
  }, []);

  const finishValidation = useCallback(() => {
    const result = onValidate(validationSamplesRef.current);
    setValidation(result);
    setStage("result");
    if (!result || !result.passed) setAttempts((a) => a + 1);
    if (soundEnabled) playCompletionFanfare();
  }, [onValidate, soundEnabled]);

  // Calibration and validation loop
  useEffect(() => {
    if (stage !== "calibrate" && stage !== "validate") return;

    phaseStartRef.current = performance.now();
    const points = stage === "validate" ? VALIDATION_POINTS : CALIBRATION_POINTS;
    const collectMs = stage === "validate" ? VALIDATION_COLLECT_MS : COLLECT_MS;

    const tick = () => {
      const now = performance.now();
      const elapsed = now - phaseStartRef.current;
      const idx = idxRef.current;
      const activeStage = stageRef.current;
      const currentPoints = activeStage === "validate" ? VALIDATION_POINTS : CALIBRATION_POINTS;

      const collectSample = () => {
        const gp = gazeRef.current;
        if (!gp || gp.confidence <= 0 || gp.isBlinking) return;
        if (activeStage === "validate") {
          // Uncorrected estimate; the engine validates through its own mapping.
          const point = currentPoints[Math.min(idx, currentPoints.length - 1)]!;
          validationSamplesRef.current.push({
            targetX: point.fx * window.innerWidth,
            targetY: point.fy * window.innerHeight,
            measuredX: gp.rawClientX,
            measuredY: gp.rawClientY,
            // The model can only be validated on features it understands.
            features: gp.featureVector ?? undefined,
          });
        } else {
          const buffer = perPointRef.current[idx];
          if (buffer) {
            buffer.xs.push(gp.rawClientX);
            buffer.ys.push(gp.rawClientY);
            // Throttle the visible counter instead of re-rendering at camera rate.
            if (buffer.xs.length % 6 === 0) setSampleCount(buffer.xs.length);
          }
        }
      };

      if (phase === "settle") {
        setProgress(0);
        if (elapsed >= SETTLE_MS) {
          setPhase("collect");
          phaseStartRef.current = now;
          if (soundEnabled) playTone(659.25, "sine", 0.05, 0.05);
        }
      } else {
        setProgress(Math.min(1, elapsed / collectMs));
        collectSample();

        if (elapsed >= collectMs) {
          if (soundEnabled) playPointSuccessSound();
          const nextIdx = idx + 1;

          if (nextIdx >= points.length) {
            if (activeStage === "validate") {
              finishValidation();
            } else {
              const samples = buildCalibrationSamples();
              if (!samples) return;
              // Do not fit yet: the continuous stage adds several hundred clean
              // frames, and the estimator is fitted on the whole set at once.
              gridSamplesRef.current = samples;
              validationSamplesRef.current = [];
              setCurrentIdx(0);
              setPhase("settle");
              setProgress(0);
              setSampleCount(0);
              setStage("follow");
              phaseStartRef.current = now;
            }
            return;
          }

          setCurrentIdx(nextIdx);
          setPhase("settle");
          phaseStartRef.current = now;
        }
      }

      animRef.current = requestAnimationFrame(tick);
    };

    animRef.current = requestAnimationFrame(tick);

    return () => {
      if (animRef.current) cancelAnimationFrame(animRef.current);
    };
  }, [stage, phase, soundEnabled, finishValidation, buildCalibrationSamples, onComplete]);

  // ---------------------------------------------------------------------------
  // Continuous follow-the-dot stage.
  //
  // Nine dots give nine samples, which cannot fit a 15-feature estimator or
  // measure its error. The dot travels a Lissajous path over the full screen
  // for ~24 s; blinks and saccades are dropped, so the fit is built from 300+
  // clean frames instead of nine. The path reaches the extreme top and bottom,
  // so the vertical gain is constrained by real edge samples.
  // ---------------------------------------------------------------------------
  useEffect(() => {
    if (stage !== "follow") return;

    const started = performance.now();
    framesRef.current = [];
    previousFrameRef.current = null;
    let raf = 0;

    const tick = () => {
      const now = performance.now();
      const progress = Math.min(1, (now - started) / FOLLOW_STAGE_MS);
      setProgress(progress);

      const gp = gazeRef.current;
      if (gp && gp.featureVector && gp.confidence > 0) {
        const viewport = { width: window.innerWidth, height: window.innerHeight };
        const point = followPathPoint(progress, viewport);
        const clean = isCleanCalibrationFrame({
          blinking: gp.isBlinking,
          openness: gp.eyelidOpenness,
          previous: previousFrameRef.current,
          current: { x: gp.rawClientX, y: gp.rawClientY, at: now },
        });
        if (clean) {
          framesRef.current.push({
            features: gp.featureVector,
            targetX: point.x,
            targetY: point.y,
            measuredX: gp.rawClientX,
            measuredY: gp.rawClientY,
          });
          previousFrameRef.current = { x: gp.rawClientX, y: gp.rawClientY, at: now };
          if (framesRef.current.length % 20 === 0) setSampleCount(framesRef.current.length);
        }
      }

      if (progress >= 1) {
        if (framesRef.current.length < MIN_FOLLOW_SAMPLES) {
          setSetupError(
            `Only ${framesRef.current.length} clean frames were collected; ${MIN_FOLLOW_SAMPLES} are needed. ` +
              "Keep your whole face in the camera, keep your eyes open and follow the dot again.",
          );
          setStage("welcome");
          return;
        }
        if (soundEnabled) playPointSuccessSound();
        onComplete(gridSamplesRef.current, framesRef.current);
        setSampleCount(0);
        setStage("validate");
        phaseStartRef.current = performance.now();
        return;
      }

      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [stage, onComplete, soundEnabled]);

  // ---------------------------------------------------------------------------
  // Stage 1: welcome
  // ---------------------------------------------------------------------------
  if (stage === "welcome") {
    const pxPerDeg =
      typeof window !== "undefined" ? pixelsPerDegree(window.innerWidth) : pixelsPerDegree();
    const thresholdPx = Math.round(CALIBRATION_MAX_ERROR_DEG * pxPerDeg);
    return (
      <div className="fixed inset-0 z-[10001] flex items-center justify-center overflow-y-auto bg-black/90 p-4 backdrop-blur-md animate-in fade-in duration-200 sm:p-6">
        <div className="relative my-auto max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-white/15 bg-stone-900/95 p-5 text-white shadow-2xl sm:p-7">
          <button
            type="button"
            onClick={onCancel}
            className="absolute top-4 right-4 rounded-full bg-white/10 p-1.5 text-white/70 transition-colors hover:bg-white/20 hover:text-white"
            aria-label="Cancel calibration"
          >
            <X className="size-5" />
          </button>

          <div className="flex items-center gap-3 border-b border-white/10 pb-3">
            <div className="flex size-10 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-400">
              <Target className="size-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white">Eye Tracking Calibration</h2>
              <p className="text-xs text-white/60">
                Nine calibration points, six validation points, then your measured accuracy.
              </p>
            </div>
          </div>

          <div className="space-y-4 py-4">
            {setupError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-amber-400/40 bg-amber-500/10 p-3 text-xs text-amber-100"
              >
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                <p className="leading-relaxed">{setupError}</p>
              </div>
            )}

            <p className="text-xs leading-relaxed text-white/80">
              Sit comfortably at your normal distance with your face inside the camera preview. Look
              at each of the nine dots and hold until its ring fills, then follow a moving dot for
              about 24 seconds so the estimator is fitted to hundreds of frames across the whole
              screen. Six held-out dots — including one at the bottom edge — then measure the real
              error per row and column.
            </p>
            <p className="text-[11px] leading-relaxed text-white/60">
              The continuous stage fits a measured model (iris position, eye-look blendshapes,
              blinks and head pose) and compares it head-to-head with the previous estimator on the
              same frames. Whichever points more accurately on this camera is kept, and the
              comparison is shown afterwards.
            </p>

            <div className="rounded-lg border border-white/10 bg-white/5 p-3 text-[11px] text-white/70">
              <p className="flex items-center gap-1.5 font-semibold text-white/90">
                <Sparkles className="size-3.5 text-emerald-400" />
                Fixed 9-point calibration (recommended)
              </p>
              <p className="mt-1">
                Three rows of three dots, reaching about 5% from every screen edge, fit a per-axis
                bi-quadratic surface with outlier rejection. The grid is fixed so error is
                comparable between sessions, and the bottom edge is calibrated rather than guessed.
              </p>
            </div>

            <div className="rounded-lg border border-white/10 bg-white/5 p-3 text-[11px] text-white/70">
              <p className="font-semibold text-white/90">How accuracy is reported</p>
              <p className="mt-0.5">
                Only the held-out validation error is shown:{" "}
                <strong className="text-white">in pixels and approximate degrees</strong>. The
                accuracy target is {CALIBRATION_MAX_ERROR_DEG}° (about {thresholdPx} px on this
                screen). A single webcam cannot measure your viewing distance, so no centimetre
                figure is given.
              </p>
            </div>

            <div className="flex items-center justify-between pt-1 text-xs text-white/60">
              <span>
                Estimated duration:{" "}
                <strong className="text-white">
                  ~{Math.round((CALIBRATION_POINTS.length + VALIDATION_POINTS.length) * 2.1 + 26)} s
                </strong>
              </span>
              <button
                type="button"
                onClick={() => setSoundEnabled((s) => !s)}
                className="flex items-center gap-1 text-white/70 transition-colors hover:text-white"
              >
                {soundEnabled ? (
                  <Volume2 className="size-4 text-emerald-400" />
                ) : (
                  <VolumeX className="size-4 text-white/40" />
                )}
                {soundEnabled ? "Audio cues on" : "Audio cues off"}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-white/10 pt-3">
            <p className="flex items-center gap-1 text-[10px] text-white/45">
              <ShieldCheck className="size-3" />
              Video stays on this device.
            </p>
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={onCancel}
                className="text-white/70 hover:text-white"
              >
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={handleStart}
                className="bg-emerald-500 px-5 font-bold text-stone-950 hover:bg-emerald-600"
              >
                Start Calibration
              </Button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // Stage 3: result
  // ---------------------------------------------------------------------------
  if (stage === "result") {
    const passed = !!validation?.passed;
    return (
      <div className="fixed inset-0 z-[10001] flex items-center justify-center overflow-y-auto bg-black/90 p-4 backdrop-blur-md animate-in fade-in duration-300 sm:p-6">
        <div
          className={`relative my-auto max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-2xl border bg-stone-900/95 p-5 text-center text-white shadow-2xl sm:p-7 ${
            passed ? "border-emerald-500/40" : "border-amber-500/40"
          }`}
        >
          <div className="flex flex-col items-center gap-3">
            <div
              className={`flex size-14 items-center justify-center rounded-full ring-8 ${
                passed
                  ? "bg-emerald-500/20 text-emerald-400 ring-emerald-500/10"
                  : "bg-amber-500/20 text-amber-400 ring-amber-500/10"
              }`}
            >
              {passed ? <CheckCircle2 className="size-8" /> : <AlertTriangle className="size-8" />}
            </div>

            <h2 className="text-xl font-bold text-white">
              {passed ? "Calibration validated" : "Accuracy below target"}
            </h2>

            {validation ? (
              <div className="my-2 flex flex-wrap items-center justify-center gap-5 rounded-xl border border-white/10 bg-white/5 px-5 py-3">
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-white/50">
                    Measured error
                  </p>
                  <p className="text-2xl font-black text-white">
                    ±{validation.meanErrorPx}
                    <span className="text-sm font-semibold">px</span>
                  </p>
                  <p className="text-[11px] text-white/60">≈ {validation.meanErrorDeg}° approx.</p>
                </div>
                <div className="h-10 w-px bg-white/10" />
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-white/50">Worst point</p>
                  <p className="text-xl font-bold text-white">
                    ±{validation.maxErrorPx}
                    <span className="text-xs font-semibold">px</span>
                  </p>
                  <p className="text-[11px] text-white/60">≈ {validation.maxErrorDeg}° approx.</p>
                </div>
                <div className="h-10 w-px bg-white/10" />
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-white/50">Target</p>
                  <p className="text-xl font-bold text-emerald-300">≤ {validation.thresholdDeg}°</p>
                  <p className="text-[11px] text-white/60">{validation.points} held-out points</p>
                </div>
              </div>
            ) : null}

            {validation && validation.rows.length > 0 ? (
              <div className="my-1 w-full space-y-1.5">
                <p className="text-[10px] uppercase tracking-wider text-white/50">
                  Error by screen row
                </p>
                <div className="grid w-full grid-cols-3 gap-2">
                  {validation.rows.map((row) => (
                    <div
                      key={row.row}
                      className="rounded-lg border border-white/10 bg-white/5 px-2 py-1.5 text-left"
                    >
                      <p className="text-[10px] uppercase tracking-wider text-white/50">
                        {row.row}
                      </p>
                      <p className="text-sm font-bold text-white">
                        {row.points > 0 ? `±${row.meanErrorPx} px` : "not measured"}
                      </p>
                      <p className="text-[10px] text-white/60">
                        {row.points > 0 ? `≈ ${row.meanErrorDeg}° · ${row.points} point(s)` : "—"}
                      </p>
                      {row.points > 0 && (
                        <p className="text-[10px] text-white/40">
                          p90 ±{row.p90ErrorPx ?? 0}px ≈ {row.p90ErrorDeg ?? 0}°
                        </p>
                      )}
                    </div>
                  ))}
                </div>
                <p className="pt-1 text-[10px] uppercase tracking-wider text-white/50">
                  Error by screen column
                </p>
                <div className="grid w-full grid-cols-3 gap-2">
                  {validation.columns.map((column) => (
                    <div
                      key={column.row}
                      className="rounded-lg border border-white/10 bg-white/5 px-2 py-1.5 text-left"
                    >
                      <p className="text-[10px] uppercase tracking-wider text-white/50">
                        {column.row === "top"
                          ? "left"
                          : column.row === "bottom"
                            ? "right"
                            : "centre"}
                      </p>
                      <p className="text-sm font-bold text-white">
                        {column.points > 0 ? `±${column.meanErrorPx} px` : "not measured"}
                      </p>
                      <p className="text-[10px] text-white/60">
                        {column.points > 0 ? `≈ ${column.meanErrorDeg}°` : "—"}
                      </p>
                      {column.points > 0 && (
                        <p className="text-[10px] text-white/40">
                          p90 ±{column.p90ErrorPx ?? 0}px ≈ {column.p90ErrorDeg ?? 0}°
                        </p>
                      )}
                    </div>
                  ))}
                </div>
                <p className="text-[11px] text-white/60">
                  90th percentile: ±{validation.p90ErrorPx} px ≈ {validation.p90ErrorDeg}°. Mean is
                  one number; the 90th percentile is what selection uses, so one hard point cannot
                  flatter the result.
                </p>
              </div>
            ) : null}

            <div className="w-full rounded-lg border border-white/10 bg-white/5 p-3 text-left text-[11px] text-white/70">
              <p className="font-semibold text-white/90">
                Estimator in use:{" "}
                {validation && calibrationSummary?.estimator === "model"
                  ? "measured feature model"
                  : "previous surface"}
              </p>
              {calibrationSummary?.cvP90ErrorDeg !== undefined && (
                <p className="mt-0.5">
                  Cross-validation: mean ±{calibrationSummary.cvErrorPx} px, 90th percentile{" "}
                  {calibrationSummary.cvP90ErrorDeg}° (
                  {calibrationSummary.cvDegree === 2 ? "degree-2" : "linear"} ridge, λ=
                  {calibrationSummary.cvLambda}).
                </p>
              )}
              {calibrationSummary?.cvP90ErrorDeg !== undefined &&
                calibrationSummary.cvP90ErrorDeg > 4 && (
                  <p className="mt-1 flex items-start gap-1.5 rounded border border-amber-400/30 bg-amber-500/10 p-1.5 text-amber-100">
                    <AlertTriangle className="mt-0.5 size-3 shrink-0" />
                    <span>
                      90th-percentile CV error is above 4°. Direct pointing is not reliable at that
                      error: use the disambiguation chips, turn on MAGIC pointing, or recalibrate
                      with better light and a steadier head.
                    </span>
                  </p>
                )}
              {calibrationSummary?.modelErrorPx !== undefined &&
                calibrationSummary?.legacyErrorPx !== undefined && (
                  <p className="mt-0.5">
                    Same held-out frames: measured model ±{calibrationSummary.modelErrorPx} px vs
                    previous surface ±{calibrationSummary.legacyErrorPx} px. The lower one was kept.
                  </p>
                )}
              {calibrationSummary?.sigmaX !== undefined && (
                <p className="mt-0.5">
                  Selection sigma: {calibrationSummary.sigmaX} px horizontal,{" "}
                  {calibrationSummary.sigmaY} px vertical.
                </p>
              )}
            </div>

            <p className="max-w-sm text-xs leading-relaxed text-white/70">
              {passed
                ? "Gaze now maps through the fitted model, with head pose as a feature, One Euro smoothing and a fixation lock scaled to the measured error. Ambiguous looks open chips instead of guessing, and drift is corrected as you confirm selections."
                : "These are real held-out measurements, not a fit score. Check that the room is lit from the front, your whole face is visible and you are not too far away, then try again. Above 4° the app offers breath-free disambiguation chips and MAGIC pointing. Keyboard and voice still work in the meantime."}
            </p>

            <div className="mt-4 flex w-full flex-wrap items-center justify-center gap-3">
              <Button
                variant="outline"
                size="sm"
                onClick={handleRecalibrate}
                className="gap-1.5 border-white/20 text-white hover:bg-white/10"
              >
                <RefreshCw className="size-3.5" />
                Calibrate again
              </Button>

              {passed ? (
                <Button
                  size="sm"
                  onClick={() => onFinish(validation)}
                  className="bg-emerald-500 px-6 font-bold text-stone-950 hover:bg-emerald-600"
                >
                  Finish
                </Button>
              ) : (
                attempts >= 2 && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => onFinish(validation)}
                    className="border-amber-400/40 text-amber-200 hover:bg-amber-500/10"
                    title="Keep this calibration even though it missed the accuracy target"
                  >
                    Continue with lower accuracy
                  </Button>
                )
              )}
            </div>

            {!passed && attempts < 2 && (
              <p className="text-[11px] text-white/50">
                Recalibration is required before gaze clicking. Keyboard and voice still work in the
                meantime.
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // Follow-the-dot stage
  // ---------------------------------------------------------------------------
  if (stage === "follow") {
    const viewport =
      typeof window !== "undefined"
        ? { width: window.innerWidth, height: window.innerHeight }
        : { width: 1200, height: 800 };
    const dot = followPathPoint(progress, viewport);
    return (
      <div className="fixed inset-0 z-[10001] select-none overflow-hidden bg-black/92 backdrop-blur-md">
        <div className="pointer-events-none absolute top-6 left-1/2 flex w-full max-w-lg -translate-x-1/2 flex-col items-center gap-1.5 px-4 text-center">
          <p className="text-lg font-bold tracking-wide text-white">
            Follow the dot with your eyes
          </p>
          <p className="text-xs text-white/60">
            Keep your head still and follow it smoothly &mdash; you do not need to catch it. This
            measures the whole screen, including the top and bottom edges.
          </p>
          <p className="text-[11px] font-semibold text-emerald-300">
            {sampleCount} clean frames · {Math.round(progress * 100)}%
          </p>
        </div>

        <button
          type="button"
          onClick={onCancel}
          className="absolute top-5 right-5 rounded-full bg-white/10 p-2 text-white/70 transition-colors hover:bg-white/20 hover:text-white"
          aria-label="Cancel calibration"
        >
          <X className="size-5" />
        </button>

        <div
          className="pointer-events-none absolute size-12 -translate-x-1/2 -translate-y-1/2 rounded-full bg-emerald-400 shadow-[0_0_40px_rgba(52,211,153,0.9)] ring-4 ring-white"
          style={{ left: dot.x, top: dot.y }}
        />

        <div className="pointer-events-none absolute bottom-8 left-1/2 w-72 -translate-x-1/2">
          <div className="h-1.5 overflow-hidden rounded-full bg-white/15">
            <div
              className="h-full rounded-full bg-emerald-400 transition-all duration-100"
              style={{ width: `${Math.round(progress * 100)}%` }}
            />
          </div>
          <p className="mt-2 text-center text-[11px] text-white/40">
            {MIN_FOLLOW_SAMPLES}+ clean frames are required; blinks and fast jumps are discarded.
          </p>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // Stage 2: active target tracking (calibration or validation)
  // ---------------------------------------------------------------------------
  const validating = stage === "validate";
  const currentPoint = activePoints[Math.min(currentIdx, activePoints.length - 1)]!;
  const targetX = typeof window !== "undefined" ? currentPoint.fx * window.innerWidth : 600;
  const targetY = typeof window !== "undefined" ? currentPoint.fy * window.innerHeight : 400;

  const ringRadius = 32;
  const circumference = 2 * Math.PI * ringRadius;
  const strokeDash = circumference - progress * circumference;
  const accent = validating ? "#fbbf24" : "#34d399";

  return (
    <div className="fixed inset-0 z-[10001] select-none overflow-hidden bg-black/92 backdrop-blur-md">
      <div className="pointer-events-none absolute top-6 left-1/2 flex -translate-x-1/2 flex-col items-center gap-1.5">
        <p className="text-lg font-bold tracking-wide text-white">
          {validating
            ? "Look at each test dot and hold steady"
            : "Look at the dot and hold your gaze steady"}
        </p>
        <div className="flex items-center gap-2 text-xs text-white/60">
          <span className="font-semibold" style={{ color: accent }}>
            {validating ? "Validation" : "Calibration"} · {currentIdx + 1} of {activePoints.length}
          </span>
          <span>•</span>
          <span>{currentPoint.label}</span>
          <span>•</span>
          <span>{validating ? "measuring accuracy" : EYE_CALIBRATION_MODE}</span>
        </div>
        {!validating && sampleCount > 0 && (
          <span className="text-[10px] text-white/40">{sampleCount} frames this point</span>
        )}
      </div>

      <button
        type="button"
        onClick={onCancel}
        className="absolute top-5 right-5 rounded-full bg-white/10 p-2 text-white/70 transition-colors hover:bg-white/20 hover:text-white"
        aria-label="Cancel calibration"
      >
        <X className="size-5" />
      </button>

      <button
        type="button"
        onClick={() => setSoundEnabled((s) => !s)}
        className="absolute top-5 left-5 rounded-full bg-white/10 p-2 text-white/70 transition-colors hover:bg-white/20 hover:text-white"
        aria-label="Toggle sound cues"
        title={soundEnabled ? "Mute audio cues" : "Enable audio cues"}
      >
        {soundEnabled ? (
          <Volume2 className="size-5 text-emerald-400" />
        ) : (
          <VolumeX className="size-5 text-white/40" />
        )}
      </button>

      <div
        className="absolute -translate-x-1/2 -translate-y-1/2 transition-all duration-400 ease-out"
        style={{ left: `${targetX}px`, top: `${targetY}px` }}
      >
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div
            className="animate-ping rounded-full border"
            style={{
              width: 90,
              height: 90,
              marginLeft: -45,
              marginTop: -45,
              borderColor: `${accent}4d`,
            }}
          />
        </div>

        <svg
          width="80"
          height="80"
          aria-hidden="true"
          className="-rotate-90 transform pointer-events-none"
          style={{ marginLeft: -40, marginTop: -40 }}
        >
          <circle
            cx="40"
            cy="40"
            r={ringRadius}
            className="fill-none stroke-white/15"
            strokeWidth="3.5"
          />
          <circle
            cx="40"
            cy="40"
            r={ringRadius}
            className="fill-none transition-all duration-75"
            stroke={accent}
            strokeWidth="4.5"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDash}
            strokeLinecap="round"
          />
        </svg>

        <div
          className="pointer-events-none absolute rounded-full border"
          style={{
            width: phase === "collect" ? 28 : 46,
            height: phase === "collect" ? 28 : 46,
            left: "50%",
            top: "50%",
            transform: "translate(-50%, -50%)",
            borderColor: `${accent}99`,
            transition: "width 0.4s ease-out, height 0.4s ease-out, border-color 0.3s",
          }}
        />

        <div
          className="pointer-events-none absolute rounded-full ring-2 ring-white"
          style={{
            width: phase === "collect" ? 14 : 10,
            height: phase === "collect" ? 14 : 10,
            left: "50%",
            top: "50%",
            transform: "translate(-50%, -50%)",
            backgroundColor: accent,
            boxShadow: `0 0 24px ${accent}`,
            transition: "width 0.3s, height 0.3s",
          }}
        />

        <p
          className="pointer-events-none absolute left-1/2 -translate-x-1/2 whitespace-nowrap text-xs font-semibold text-white/80"
          style={{ top: 52 }}
        >
          {phase === "settle"
            ? "Fixate the dot…"
            : validating
              ? `Measuring… ${Math.round(progress * 100)}%`
              : `Calibrating… ${Math.round(progress * 100)}%`}
        </p>
      </div>

      <div className="pointer-events-none absolute bottom-6 left-1/2 -translate-x-1/2 space-y-1 text-center">
        <p className="text-xs text-white/50">
          Keep your head still and move only your eyes to look directly at the centre of the ring
        </p>
        <div className="flex items-center justify-center gap-1.5">
          {activePoints.map((point, i) => (
            <span
              key={point.label}
              className="size-2 rounded-full transition-all"
              style={{
                backgroundColor:
                  i < currentIdx ? accent : i === currentIdx ? "#ffffff" : "rgba(255,255,255,0.2)",
                transform: i === currentIdx ? "scale(1.25)" : undefined,
              }}
            />
          ))}
        </div>
        {validating && (
          <p className="flex items-center justify-center gap-1 text-[11px] text-white/40">
            <Eye className="size-3" /> These points were never used to fit the model.
          </p>
        )}
      </div>
    </div>
  );
}
