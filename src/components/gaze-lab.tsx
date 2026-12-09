import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlaskConical, Play, RotateCcw, X, CheckCircle2, AlertTriangle, Gauge } from "lucide-react";
import type { CalibrationMetrics, EyeTrackingConfig, GazePoint } from "@/lib/eye-tracking";
import {
  GAZE_LAB_TARGET_NAMES,
  GAZE_LAB_TARGET_SIZES,
  buildTrialSequence,
  compareGazeLabRuns,
  gradeGazeLab,
  meetsGazeLabTarget,
  mergeGazeLabRuns,
  type GazeLabRunRecord,
  type GazeLabTargetSize,
  type GazeLabTrialResult,
} from "@/lib/eye-tracking/gaze-lab";
import { Button } from "@/components/ui/button";

const RUN_STORAGE_KEY = "ableo_gaze_lab_runs_v1";
const TRIAL_TIMEOUT_MS = 15_000;

type Phase = "setup" | "running" | "done";

type Props = {
  gazePoint: GazePoint | null;
  metrics: CalibrationMetrics | null;
  config: EyeTrackingConfig;
  onConfigChange: (updater: (config: EyeTrackingConfig) => EyeTrackingConfig) => void;
  onClose: () => void;
};

function loadRuns(): GazeLabRunRecord[] {
  try {
    const raw = localStorage.getItem(RUN_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as GazeLabRunRecord[]) : [];
  } catch {
    return [];
  }
}

/**
 * Gaze Lab: the measurement surface for Eye mode.
 *
 * 20 trials on a named 3x3 grid at a chosen target size. A hit is the control
 * the user was told to look at; anything else is a wrong-target activation,
 * which must stay at zero. Results are stored locally per estimator and target
 * size, so the previous implementation is the "before" row and the current one
 * is the "after" row on the same camera.
 */
export function GazeLab({ gazePoint, metrics, config, onConfigChange, onClose }: Props) {
  const [phase, setPhase] = useState<Phase>("setup");
  const [size, setSize] = useState<GazeLabTargetSize>(200);
  const [sequence, setSequence] = useState<number[]>([]);
  const [trialIndex, setTrialIndex] = useState(0);
  const [trials, setTrials] = useState<GazeLabTrialResult[]>([]);
  const [runs, setRuns] = useState<GazeLabRunRecord[]>([]);
  const [bounds, setBounds] = useState({ xMin: Infinity, xMax: 0, yMin: Infinity, yMax: 0 });

  const trialStartRef = useRef(0);
  const timeoutRef = useRef<number | null>(null);
  const trialIndexRef = useRef(0);
  trialIndexRef.current = trialIndex;
  // The trial timeout is scheduled from a render whose `sequence` state may
  // still be empty, so the sequence is read through a ref, not the closure.
  const sequenceRef = useRef<number[]>([]);

  useEffect(() => {
    setRuns(loadRuns());
  }, []);

  // While the lab is open it is the only candidate source: page controls under
  // an opaque overlay must not compete with the lab targets.
  useEffect(() => {
    document.documentElement.dataset["gazeLab"] = "true";
    return () => {
      delete document.documentElement.dataset["gazeLab"];
      if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
    };
  }, []);

  useEffect(() => {
    if (!gazePoint) return;
    setBounds((previous) => ({
      xMin: Math.min(previous.xMin, gazePoint.clientX),
      xMax: Math.max(previous.xMax, gazePoint.clientX),
      yMin: Math.min(previous.yMin, gazePoint.clientY),
      yMax: Math.max(previous.yMax, gazePoint.clientY),
    }));
  }, [gazePoint]);

  const expectedName =
    phase === "running" && sequence[trialIndex] !== undefined
      ? GAZE_LAB_TARGET_NAMES[sequence[trialIndex]!]
      : null;

  const finish = useCallback(
    (results: GazeLabTrialResult[]) => {
      const grade = gradeGazeLab(results);
      const record: GazeLabRunRecord = {
        estimator: metrics?.estimator === "model" ? "model" : "legacy",
        sizePx: size,
        grade,
        cvP90Deg: metrics?.cvP90ErrorDeg ?? null,
        timestamp: Date.now(),
      };
      const nextRuns = mergeGazeLabRuns(loadRuns(), record);
      try {
        localStorage.setItem(RUN_STORAGE_KEY, JSON.stringify(nextRuns));
      } catch {
        // Storage may be unavailable; the on-screen result is still valid.
      }
      setRuns(nextRuns);
      setTrials(results);
      setPhase("done");
    },
    [metrics, size],
  );

  const registerTrial = useCallback(
    (selected: number | null) => {
      if (timeoutRef.current) {
        window.clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
      const sequenceNow = sequenceRef.current;
      const index = trialIndexRef.current;
      const expected = sequenceNow[index];
      if (expected === undefined) return;
      const result: GazeLabTrialResult = {
        expected,
        selected,
        timeMs: Math.round(performance.now() - trialStartRef.current),
      };
      setTrials((previous) => {
        const next = [...previous, result];
        if (next.length >= sequenceNow.length) {
          // Defer so the click handler finishes before the phase changes.
          window.setTimeout(() => finish(next), 0);
        }
        return next;
      });
      const nextIndex = index + 1;
      if (nextIndex < sequenceNow.length) {
        setTrialIndex(nextIndex);
        trialStartRef.current = performance.now();
        timeoutRef.current = window.setTimeout(() => registerTrial(null), TRIAL_TIMEOUT_MS);
      }
    },
    [finish],
  );

  const start = () => {
    const nextSequence = buildTrialSequence(20, Date.now() & 0xffff);
    sequenceRef.current = nextSequence;
    setSequence(nextSequence);
    setTrials([]);
    setTrialIndex(0);
    setBounds({ xMin: Infinity, xMax: 0, yMin: Infinity, yMax: 0 });
    setPhase("running");
    trialStartRef.current = performance.now();
    timeoutRef.current = window.setTimeout(() => registerTrial(null), TRIAL_TIMEOUT_MS);
  };

  const grade = useMemo(() => gradeGazeLab(trials), [trials]);
  const comparison = useMemo(() => compareGazeLabRuns(runs, size), [runs, size]);

  const pad = Math.max(12, size * 0.14);
  const gap = 24;

  return (
    <div
      className="fixed inset-0 z-[80] flex flex-col bg-stone-950/96 p-4 text-white backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label="Gaze Lab measurement"
      data-gaze-lab-root="true"
    >
      <div className="flex items-center justify-between border-b border-white/10 pb-3">
        <div className="flex items-center gap-2">
          <FlaskConical className="size-5 text-emerald-400" />
          <div>
            <h2 className="text-sm font-bold">Gaze Lab</h2>
            <p className="text-[11px] text-white/50">
              20 trials · named 3×3 grid · everything measured on this device
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Gaze Lab"
          className="rounded-full bg-white/10 p-2 text-white/70 hover:bg-white/20 hover:text-white"
        >
          <X className="size-4" />
        </button>
      </div>

      {phase === "setup" && (
        <div className="mx-auto w-full max-w-2xl space-y-3 overflow-y-auto py-4">
          <p className="text-xs leading-relaxed text-white/70">
            Look at the named target and hold until it activates. Hit rate counts the target you
            were asked for; a wrong-target activation is any other control activating. Ambiguous
            looks must open chips, never a guess.
          </p>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-white/50">
              Target size
            </span>
            {GAZE_LAB_TARGET_SIZES.map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setSize(option)}
                aria-pressed={size === option}
                className={`min-h-9 rounded-full border px-3 text-xs font-semibold ${
                  size === option
                    ? "border-emerald-400 bg-emerald-400/15 text-emerald-200"
                    : "border-white/20 text-white/70 hover:bg-white/10"
                }`}
              >
                {option} px
              </button>
            ))}
          </div>

          <div className="rounded-lg border border-white/10 bg-white/5 p-3 text-[11px] text-white/70">
            <p className="font-semibold text-white/90">Estimator for this run</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {(
                [
                  ["auto", "Automatic (calibration's choice)"],
                  ["model", "Measured feature model"],
                  ["legacy", "Previous surface"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() =>
                    onConfigChange((current) => ({ ...current, estimatorPreference: value }))
                  }
                  aria-pressed={config.estimatorPreference === value}
                  className={`min-h-8 rounded-full border px-2.5 text-[11px] font-medium ${
                    config.estimatorPreference === value
                      ? "border-emerald-400 bg-emerald-400/15 text-emerald-200"
                      : "border-white/20 text-white/70 hover:bg-white/10"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-white/50">
              The legacy option is how the previous implementation is measured on this camera; the
              model option is only available after a continuous calibration.
            </p>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <div className="rounded-lg border border-white/10 bg-white/5 p-3">
              <p className="text-[10px] uppercase tracking-wider text-white/50">Before (legacy)</p>
              {comparison.before ? (
                <p className="mt-1 text-sm font-bold">
                  {Math.round(comparison.before.grade.hitRate * 100)}% hits ·{" "}
                  {comparison.before.grade.wrongTargets} wrong
                  <span className="block text-[10px] font-normal text-white/50">
                    {comparison.before.sizePx} px · {comparison.before.grade.meanTimeMs} ms mean
                  </span>
                </p>
              ) : (
                <p className="mt-1 text-[11px] text-white/40">Not recorded yet</p>
              )}
            </div>
            <div className="rounded-lg border border-white/10 bg-white/5 p-3">
              <p className="text-[10px] uppercase tracking-wider text-white/50">After (model)</p>
              {comparison.after ? (
                <p className="mt-1 text-sm font-bold">
                  {Math.round(comparison.after.grade.hitRate * 100)}% hits ·{" "}
                  {comparison.after.grade.wrongTargets} wrong
                  <span className="block text-[10px] font-normal text-white/50">
                    {comparison.after.sizePx} px · {comparison.after.grade.meanTimeMs} ms mean
                  </span>
                </p>
              ) : (
                <p className="mt-1 text-[11px] text-white/40">Not recorded yet</p>
              )}
            </div>
          </div>

          {metrics && (
            <div className="rounded-lg border border-white/10 bg-white/5 p-3 text-[11px] text-white/70">
              <p className="flex items-center gap-1.5 font-semibold text-white/90">
                <Gauge className="size-3.5 text-emerald-400" /> Last measured accuracy
              </p>
              <p className="mt-1">
                {metrics.validationErrorPx !== undefined
                  ? `mean ±${metrics.validationErrorPx} px ≈ ${metrics.validationErrorDeg}°`
                  : "not validated"}
                {metrics.cvP90ErrorDeg !== undefined
                  ? ` · CV 90th percentile ${metrics.cvP90ErrorDeg}°`
                  : ""}
                {metrics.estimator ? ` · ${metrics.estimator}` : ""}
              </p>
              <div className="mt-2 grid gap-1 sm:grid-cols-2">
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-white/40">Rows</p>
                  {(metrics.validationRows ?? []).map((row) => (
                    <p key={row.row}>
                      {row.row}: {row.points > 0 ? `±${row.meanErrorPx} px` : "—"}
                    </p>
                  ))}
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-white/40">Columns</p>
                  {(metrics.validationColumns ?? []).map((column) => (
                    <p key={column.row}>
                      {column.row === "top" ? "left" : column.row === "bottom" ? "right" : "centre"}
                      :{column.points > 0 ? ` ±${column.meanErrorPx} px` : " —"}
                    </p>
                  ))}
                </div>
              </div>
            </div>
          )}

          <div className="rounded-lg border border-white/10 bg-white/5 p-3 text-[11px] text-white/60">
            <p className="uppercase tracking-wider text-white/40">Session reach</p>
            <p>
              x {Number.isFinite(bounds.xMin) ? Math.round(bounds.xMin) : "—"} to{" "}
              {bounds.xMax ? Math.round(bounds.xMax) : "—"} px · y{" "}
              {Number.isFinite(bounds.yMin) ? Math.round(bounds.yMin) : "—"} to{" "}
              {bounds.yMax ? Math.round(bounds.yMax) : "—"} px
            </p>
          </div>

          <Button
            onClick={start}
            className="w-full gap-1.5 bg-emerald-500 font-bold text-stone-950"
          >
            <Play className="size-4" /> Start 20 trials at {size} px
          </Button>
        </div>
      )}

      {phase === "running" && (
        <div className="flex flex-1 flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 py-2">
            <p className="text-xs">
              Trial <strong>{Math.min(trialIndex + 1, sequence.length)}</strong> of{" "}
              {sequence.length}
              {expectedName ? (
                <>
                  {" "}
                  · look at <strong className="text-emerald-300">{expectedName}</strong>
                </>
              ) : null}
            </p>
            <p className="text-[11px] text-white/50">
              hits {trials.filter((t) => t.selected === t.expected).length} · wrong{" "}
              {trials.filter((t) => t.selected !== null && t.selected !== t.expected).length}
            </p>
          </div>

          <div className="flex flex-1 items-center justify-center">
            <div
              className="grid grid-cols-3"
              style={{ gap, padding: pad, maxWidth: size * 3 + gap * 2 + pad * 2 }}
            >
              {GAZE_LAB_TARGET_NAMES.map((name, index) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => registerTrial(index)}
                  style={{ width: size, height: size }}
                  className={`flex items-center justify-center rounded-xl border-2 text-center font-bold ${
                    expectedName === name
                      ? "border-emerald-400 bg-emerald-400/15 text-emerald-100"
                      : "border-white/15 bg-white/5 text-white/80 hover:bg-white/10"
                  }`}
                  aria-label={name}
                >
                  <span className={size <= 120 ? "px-1 text-[11px]" : "px-2 text-sm"}>{name}</span>
                </button>
              ))}
            </div>
          </div>

          <p className="pb-2 text-center text-[11px] text-white/40">
            Dwell until the ring fills. Nothing activates on a low-confidence look: chips must be
            chosen.
          </p>
        </div>
      )}

      {phase === "done" && (
        <div className="mx-auto w-full max-w-xl space-y-3 overflow-y-auto py-4">
          <div className="flex items-center gap-2">
            {meetsGazeLabTarget(grade) ? (
              <CheckCircle2 className="size-6 text-emerald-400" />
            ) : (
              <AlertTriangle className="size-6 text-amber-400" />
            )}
            <h3 className="text-lg font-bold">
              {meetsGazeLabTarget(grade) ? "Target met" : "Target not met"}
            </h3>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg border border-white/10 bg-white/5 p-2">
              <p className="text-[10px] uppercase tracking-wider text-white/50">Hit rate</p>
              <p className="text-xl font-black">{Math.round(grade.hitRate * 100)}%</p>
              <p className="text-[10px] text-white/50">
                {grade.hits}/{grade.trials}
              </p>
            </div>
            <div className="rounded-lg border border-white/10 bg-white/5 p-2">
              <p className="text-[10px] uppercase tracking-wider text-white/50">Wrong target</p>
              <p
                className={`text-xl font-black ${grade.wrongTargets === 0 ? "text-emerald-400" : "text-red-400"}`}
              >
                {grade.wrongTargets}
              </p>
              <p className="text-[10px] text-white/50">
                {Math.round(grade.wrongTargetRate * 100)}%
              </p>
            </div>
            <div className="rounded-lg border border-white/10 bg-white/5 p-2">
              <p className="text-[10px] uppercase tracking-wider text-white/50">Mean time</p>
              <p className="text-xl font-black">{grade.meanTimeMs} ms</p>
              <p className="text-[10px] text-white/50">{grade.misses} missed</p>
            </div>
          </div>

          <p className="text-[11px] text-white/60">
            Target: ≥90% hits and zero wrong-target activations in 20 trials. The saved run is the{" "}
            <strong className="text-white/80">
              {metrics?.estimator === "model" ? "model" : "legacy"}
            </strong>{" "}
            row for {size} px.
          </p>

          <div className="flex gap-2">
            <Button onClick={start} className="flex-1 gap-1.5 bg-emerald-500 text-stone-950">
              <RotateCcw className="size-4" /> Run again
            </Button>
            <Button
              variant="outline"
              onClick={() => setPhase("setup")}
              className="border-white/20 text-white hover:bg-white/10"
            >
              Compare
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
