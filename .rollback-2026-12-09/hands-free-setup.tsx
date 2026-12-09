import type { ReactNode } from "react";
import {
  Camera,
  CheckCircle2,
  Eye,
  Hand,
  Keyboard,
  Mic,
  ShieldCheck,
  Target,
  Volume2,
} from "lucide-react";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAppState } from "@/lib/app-state";
import {
  HANDS_FREE_ACTION_META,
  HANDS_FREE_ACTION_ORDER,
  announceHandsFree,
  runHandsFreeAction,
} from "@/lib/hands-free/actions";
import { useCameraLive } from "@/lib/hands-free/use-camera-live";
import {
  DWELL_TIME_OPTIONS,
  REST_REMINDER_OPTIONS,
  type HandClickMethod,
  type HandSmoothing,
} from "@/lib/gestures/types";
import type { EyeTrackingClickMode, GazeSensitivity } from "@/lib/eye-tracking/types";
import { BLINK_HOLD_OPTIONS } from "@/lib/eye-tracking/types";

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="rounded-xl border border-border bg-background/60 p-3">
      <div className="flex items-start gap-2">
        <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-[#7BD3C2] text-[11px] font-bold text-[#141817]">
          {n}
        </span>
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-xs font-semibold text-foreground">{title}</p>
          {children}
        </div>
      </div>
    </li>
  );
}

/**
 * The one setup surface for all three hands-free inputs. The same component is
 * used inside the hands-free menu and inside the Accessibility drawer.
 */
export function HandsFreeSetupContent() {
  const {
    handsFreeEnabled,
    setHandsFreeEnabled,
    handsFreeInputs,
    setHandsFreeInput,
    eyeTrackingConfig,
    setEyeTrackingConfig,
    gestureConfig,
    setGestureConfig,
    voiceNavConfig,
    setVoiceNavConfig,
  } = useAppState();

  const cameraLive = useCameraLive();
  const cameraRequested = handsFreeEnabled && (handsFreeInputs.eye || handsFreeInputs.gesture);
  const cameraActive =
    handsFreeEnabled &&
    ((handsFreeInputs.eye && cameraLive.eye) || (handsFreeInputs.gesture && cameraLive.gesture));
  const micActive = handsFreeEnabled && handsFreeInputs.voice;

  const startCalibration = () => {
    window.dispatchEvent(new CustomEvent("ableo:eye-start-calibration"));
    setHandsFreeInput("eye", true);
    if (!handsFreeEnabled) setHandsFreeEnabled(true);
  };

  /** Shift in the chair? Re-zero the neutral pose without a full calibration. */
  const recenterGaze = () => {
    window.dispatchEvent(new CustomEvent("ableo:eye-recenter"));
    setHandsFreeInput("eye", true);
    if (!handsFreeEnabled) setHandsFreeEnabled(true);
  };

  /** The measurement surface: 20 trials, per-row and per-column error. */
  const openGazeLab = () => {
    setHandsFreeInput("eye", true);
    if (!handsFreeEnabled) setHandsFreeEnabled(true);
    window.dispatchEvent(new CustomEvent("ableo:gaze-lab-open"));
  };

  /**
   * A user without hands cannot use the gesture engine, so the setup must offer
   * a path that needs no hands at all. Hands are simply switched off and one
   * hands-free-free input takes over the same actions.
   */
  const switchToNoHandsInput = (input: "eye" | "voice") => {
    setHandsFreeInput("gesture", false);
    setHandsFreeInput("eye", input === "eye");
    setHandsFreeInput("voice", input === "voice");
    if (!handsFreeEnabled) setHandsFreeEnabled(true);
    announceHandsFree(
      input === "eye"
        ? "Hand gestures off. Eye gaze is ready — look at a control and hold your gaze."
        : "Hand gestures off. Voice is ready — say “Hey Janvi”, then a command.",
    );
  };

  return (
    <div className="space-y-5">
      {/* One master control */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-[#191716]/20 bg-[#7BD3C2]/10 p-4 dark:border-stone-700">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h3 className="font-serif text-base font-semibold text-foreground">Hands-free</h3>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                handsFreeEnabled
                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                  : "bg-secondary text-muted-foreground"
              }`}
            >
              {handsFreeEnabled ? "On" : "Off"}
            </span>
          </div>
          <p className="text-xs text-muted-foreground">
            Hand mode, eye gaze and voice share one setup and run the same actions. One switch turns
            all of them on or off. Hand mode and eye gaze never run together.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <Label htmlFor="hands-free-master" className="text-xs font-semibold cursor-pointer">
            {handsFreeEnabled ? "On" : "Off"}
          </Label>
          <Switch
            id="hands-free-master"
            checked={handsFreeEnabled}
            onCheckedChange={setHandsFreeEnabled}
            aria-label="Turn all hands-free inputs on or off"
          />
        </div>
      </div>

      {/* Clear camera / microphone indicator */}
      <div
        role="status"
        aria-live="polite"
        className={`flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-xl border p-3 text-xs ${
          cameraActive || micActive
            ? "border-emerald-500/40 bg-emerald-500/10"
            : "border-border bg-secondary/40 text-muted-foreground"
        }`}
      >
        {cameraActive ? (
          <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300">
            <span className="relative flex size-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-70" />
              <span className="relative inline-flex size-2.5 rounded-full bg-emerald-500" />
            </span>
            <Camera className="size-3.5" aria-hidden="true" />
            Camera active — tracking runs in this tab only
          </span>
        ) : cameraRequested ? (
          <span className="inline-flex items-center gap-1.5 font-medium text-amber-700 dark:text-amber-300">
            <Camera className="size-3.5" aria-hidden="true" />
            Camera starting, or blocked — allow camera access in your browser
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5">
            <Camera className="size-3.5" aria-hidden="true" />
            Camera off
          </span>
        )}
        <span className="inline-flex items-center gap-1.5">
          <Mic className="size-3.5" aria-hidden="true" />
          {micActive ? "Microphone listening for “Hey Janvi”" : "Microphone off"}
        </span>
        <span className="inline-flex items-center gap-1.5 font-medium">
          <ShieldCheck
            className="size-3.5 text-emerald-600 dark:text-emerald-400"
            aria-hidden="true"
          />
          No video or audio is recorded, saved or sent anywhere.
        </span>
      </div>

      <ol className="space-y-2">
        <Step n={1} title="Choose which inputs you want to use">
          <div className="mt-1 grid gap-2 sm:grid-cols-3">
            <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-2.5 py-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium">
                <Eye className="size-3.5" aria-hidden="true" /> Eye gaze
              </span>
              <Switch
                checked={handsFreeInputs.eye}
                onCheckedChange={(v) => setHandsFreeInput("eye", v)}
                aria-label="Use eye gaze"
              />
            </div>
            <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-2.5 py-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium">
                <Hand className="size-3.5" aria-hidden="true" /> Hand mode
              </span>
              <Switch
                checked={handsFreeInputs.gesture}
                onCheckedChange={(v) => setHandsFreeInput("gesture", v)}
                aria-label="Use Hand mode"
              />
            </div>
            <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-2.5 py-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium">
                <Mic className="size-3.5" aria-hidden="true" /> Voice
              </span>
              <Switch
                checked={handsFreeInputs.voice}
                onCheckedChange={(v) => setHandsFreeInput("voice", v)}
                aria-label="Use voice"
              />
            </div>
          </div>
          <p className="text-[11px] text-muted-foreground">
            Turning Hands-free on asks your browser for camera or microphone access only for the
            inputs you selected. Nothing loads before that.
          </p>
          <p className="text-[11px] text-muted-foreground">
            None of these is required. If you cannot use your hands, leave{" "}
            <strong className="font-semibold text-foreground">Hand mode</strong> off and use Eye
            gaze, Voice or the keyboard — together they run the same actions.
          </p>
          <div className="mt-2 rounded-lg border border-dashed border-border bg-secondary/40 p-2.5">
            <p className="text-[11px] font-semibold text-foreground">
              No hands? Hand mode is optional.
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              Switch Hand mode off and let one input you can use take over the same actions.
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => switchToNoHandsInput("eye")}
                className="inline-flex min-h-8 items-center rounded-full border border-border bg-card px-2.5 py-1 text-[11px] font-medium hover:bg-secondary"
              >
                Use eye gaze instead
              </button>
              <button
                type="button"
                onClick={() => switchToNoHandsInput("voice")}
                className="inline-flex min-h-8 items-center rounded-full border border-border bg-card px-2.5 py-1 text-[11px] font-medium hover:bg-secondary"
              >
                Use voice only
              </button>
            </div>
          </div>
        </Step>

        <Step n={2} title="Allow access and point the camera once">
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={startCalibration}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium hover:bg-secondary"
            >
              <Target className="size-3.5" aria-hidden="true" />
              Start gaze calibration
            </button>
            <button
              type="button"
              onClick={recenterGaze}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium hover:bg-secondary"
            >
              Recenter gaze
            </button>
            <button
              type="button"
              onClick={openGazeLab}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium hover:bg-secondary"
            >
              <Target className="size-3.5" aria-hidden="true" />
              Open Gaze Lab
            </button>
            <span className="text-[11px] text-muted-foreground">
              Recentering is quick: look straight at the middle of the screen and press it. Hand
              mode needs no calibration: just point, and adjust its settings below if it feels
              jumpy.
            </span>
          </div>
        </Step>

        <Step n={3} title="Try the task with any input">
          <p className="text-[11px] text-muted-foreground">
            On the Jobs page: point at a job card and hold still to open that job, or use two
            fingers to scroll the list. Every action — back, save, apply, next, read aloud and
            settings — stays a normal button you can click. The same buttons work with gaze, voice
            or the keyboard.
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {(["next_job", "open_job", "read_passport", "back"] as const).map((action) => (
              <button
                key={action}
                type="button"
                onClick={() => runHandsFreeAction(action, "menu")}
                data-hands-free-action={action}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border bg-secondary/60 px-3 py-1.5 text-xs font-medium hover:bg-secondary"
              >
                {HANDS_FREE_ACTION_META[action].label}
              </button>
            ))}
          </div>
        </Step>
      </ol>

      {/* Per-input details */}
      {handsFreeEnabled && (
        <div className="space-y-3">
          {handsFreeInputs.eye && (
            <div className="rounded-xl border border-border p-3">
              <div className="flex items-center gap-2">
                <Eye className="size-4 text-brand" aria-hidden="true" />
                <h4 className="text-xs font-semibold">Eye gaze options</h4>
              </div>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <label className="space-y-1 text-[11px] font-medium">
                  <span>Click trigger</span>
                  <Select
                    value={eyeTrackingConfig.clickMode}
                    onValueChange={(v: EyeTrackingClickMode) =>
                      setEyeTrackingConfig((c) => ({ ...c, clickMode: v }))
                    }
                  >
                    <SelectTrigger
                      className="h-8 text-xs bg-background"
                      aria-label="Gaze click trigger"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="dwell">Dwell (default — look and hold)</SelectItem>
                      <SelectItem value="blink">Deliberate blink only</SelectItem>
                      <SelectItem value="both">Dwell or deliberate blink</SelectItem>
                    </SelectContent>
                  </Select>
                </label>
                <label className="space-y-1 text-[11px] font-medium">
                  <span>Dwell time</span>
                  <Select
                    value={String(eyeTrackingConfig.dwellTimeMs)}
                    onValueChange={(v) =>
                      setEyeTrackingConfig((c) => ({ ...c, dwellTimeMs: Number(v) }))
                    }
                  >
                    <SelectTrigger
                      className="h-8 text-xs bg-background"
                      aria-label="Dwell duration"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="800">800 ms (fastest)</SelectItem>
                      <SelectItem value="1200">1,200 ms (default)</SelectItem>
                      <SelectItem value="1600">1,600 ms (relaxed)</SelectItem>
                      <SelectItem value="2000">2,000 ms (very forgiving)</SelectItem>
                    </SelectContent>
                  </Select>
                </label>
                <label className="space-y-1 text-[11px] font-medium">
                  <span>Blink hold to activate</span>
                  <Select
                    value={String(eyeTrackingConfig.blinkHoldMs)}
                    onValueChange={(v) =>
                      setEyeTrackingConfig((c) => ({ ...c, blinkHoldMs: Number(v) }))
                    }
                  >
                    <SelectTrigger
                      className="h-8 text-xs bg-background"
                      aria-label="Deliberate blink hold duration"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {BLINK_HOLD_OPTIONS.map((option) => (
                        <SelectItem key={option.value} value={String(option.value)}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </label>
                <label className="space-y-1 text-[11px] font-medium">
                  <span>Gaze sensitivity</span>
                  <Select
                    value={eyeTrackingConfig.sensitivity}
                    onValueChange={(v: GazeSensitivity) =>
                      setEyeTrackingConfig((c) => ({ ...c, sensitivity: v }))
                    }
                  >
                    <SelectTrigger
                      className="h-8 text-xs bg-background"
                      aria-label="Gaze sensitivity"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="low">Low</SelectItem>
                      <SelectItem value="medium">Medium</SelectItem>
                      <SelectItem value="high">High</SelectItem>
                    </SelectContent>
                  </Select>
                </label>
                <div className="flex items-center justify-between rounded-lg border border-border/70 px-2.5 py-2">
                  <span className="text-[11px] font-medium">Show camera preview</span>
                  <Switch
                    checked={eyeTrackingConfig.showCameraPreview}
                    onCheckedChange={(v) =>
                      setEyeTrackingConfig((c) => ({ ...c, showCameraPreview: v }))
                    }
                    aria-label="Show eye camera preview"
                  />
                </div>
                <div className="flex items-center justify-between rounded-lg border border-border/70 px-2.5 py-2">
                  <span className="text-[11px] font-medium">Show gaze debug overlay</span>
                  <Switch
                    checked={eyeTrackingConfig.showDebugOverlay}
                    onCheckedChange={(v) =>
                      setEyeTrackingConfig((c) => ({ ...c, showDebugOverlay: v }))
                    }
                    aria-label="Show gaze debug overlay"
                  />
                </div>
                <div className="flex items-center justify-between rounded-lg border border-border/70 px-2.5 py-2">
                  <span className="text-[11px] font-medium">
                    Dwell click
                    <span className="block text-[10px] font-normal text-muted-foreground">
                      Starts only after the gaze is locked, then fills over the dwell time.
                    </span>
                  </span>
                  <Switch
                    checked={
                      eyeTrackingConfig.clickMode === "dwell" ||
                      eyeTrackingConfig.clickMode === "both"
                    }
                    onCheckedChange={(v) =>
                      setEyeTrackingConfig((c) => ({
                        ...c,
                        clickMode: v
                          ? c.clickMode === "blink"
                            ? "both"
                            : "dwell"
                          : c.clickMode === "both"
                            ? "blink"
                            : "dwell",
                      }))
                    }
                    aria-label="Enable dwell click"
                  />
                </div>
                <div className="flex items-center justify-between rounded-lg border border-border/70 px-2.5 py-2">
                  <span className="text-[11px] font-medium">
                    Click by deliberate blink
                    <span className="block text-[10px] font-normal text-muted-foreground">
                      Off by default. Both eyes must stay closed for {eyeTrackingConfig.blinkHoldMs}{" "}
                      ms while the gaze is locked on a control.
                    </span>
                  </span>
                  <Switch
                    checked={
                      eyeTrackingConfig.clickMode === "blink" ||
                      eyeTrackingConfig.clickMode === "both"
                    }
                    onCheckedChange={(v) =>
                      setEyeTrackingConfig((c) => ({
                        ...c,
                        clickMode: v
                          ? c.clickMode === "dwell"
                            ? "both"
                            : "blink"
                          : c.clickMode === "both"
                            ? "dwell"
                            : "dwell",
                      }))
                    }
                    aria-label="Enable deliberate blink click"
                  />
                </div>
                <div className="flex items-center justify-between rounded-lg border border-border/70 px-2.5 py-2">
                  <span className="text-[11px] font-medium">
                    Head pointing
                    <span className="block text-[10px] font-normal text-muted-foreground">
                      Drive the pointer with head turns instead of the eyes.
                    </span>
                  </span>
                  <Switch
                    checked={eyeTrackingConfig.headPointingEnabled}
                    onCheckedChange={(v) =>
                      setEyeTrackingConfig((c) => ({ ...c, headPointingEnabled: v }))
                    }
                    aria-label="Enable head pointing"
                  />
                </div>
                <div className="flex items-center justify-between rounded-lg border border-border/70 px-2.5 py-2">
                  <span className="text-[11px] font-medium">
                    Scroll rail (right edge)
                    <span className="block text-[10px] font-normal text-muted-foreground">
                      Two large Scroll up / Scroll down buttons at 30% and 70% of the screen height.
                      Look at one and hold to scroll continuously.
                    </span>
                  </span>
                  <Switch
                    checked={eyeTrackingConfig.scrollRailEnabled}
                    onCheckedChange={(v) =>
                      setEyeTrackingConfig((c) => ({ ...c, scrollRailEnabled: v }))
                    }
                    aria-label="Enable the scroll rail"
                  />
                </div>
                <div className="flex items-center justify-between rounded-lg border border-border/70 px-2.5 py-2">
                  <span className="text-[11px] font-medium">
                    Top and bottom scroll bands
                    <span className="block text-[10px] font-normal text-muted-foreground">
                      Kept only when validation shows the bottom row is within 4°.
                    </span>
                  </span>
                  <Switch
                    checked={eyeTrackingConfig.edgeScrollEnabled}
                    onCheckedChange={(v) =>
                      setEyeTrackingConfig((c) => ({ ...c, edgeScrollEnabled: v }))
                    }
                    aria-label="Enable gaze scrolling bands"
                  />
                </div>
                <div className="flex items-center justify-between rounded-lg border border-border/70 px-2.5 py-2">
                  <span className="text-[11px] font-medium">
                    MAGIC pointing (head fine-adjust)
                    <span className="block text-[10px] font-normal text-muted-foreground">
                      Gaze picks a region, then head movement refines within it. Use this when the
                      measured error stays above 4°.
                    </span>
                  </span>
                  <Switch
                    checked={eyeTrackingConfig.magicPointingEnabled}
                    onCheckedChange={(v) =>
                      setEyeTrackingConfig((c) => ({ ...c, magicPointingEnabled: v }))
                    }
                    aria-label="Enable MAGIC pointing"
                  />
                </div>
                <div className="flex items-center justify-between rounded-lg border border-border/70 px-2.5 py-2">
                  <span className="text-[11px] font-medium">
                    Announce highlighted controls
                    <span className="block text-[10px] font-normal text-muted-foreground">
                      Screen reader says the control your gaze has snapped to.
                    </span>
                  </span>
                  <Switch
                    checked={eyeTrackingConfig.announceTargets}
                    onCheckedChange={(v) =>
                      setEyeTrackingConfig((c) => ({ ...c, announceTargets: v }))
                    }
                    aria-label="Announce highlighted controls"
                  />
                </div>
              </div>
              <p className="mt-2 text-[11px] text-muted-foreground">
                Calibration is a fixed nine-point grid that reaches about 5% from every screen edge,
                then a continuous follow-the-dot stage for about 24 seconds that collects hundreds
                of clean frames across the whole screen. Two estimators are fitted and compared on
                the same held-out frames: a measured ridge model over iris position, eye-look
                blendshapes, blinks and head pose, and the previous surface. The lower error is
                kept. Six held-out validation points, including a bottom-edge check, then report the
                error in pixels and approximate degrees per row and column.
              </p>
              <p className="mt-1.5 text-[11px] text-muted-foreground">
                Selection uses that measured error: a control is only confirmed when its probability
                is at least 70% and clearly ahead of the runner-up. Otherwise up to six large chips
                appear, spaced further apart than the measured sigma, and you look at the one you
                want. Nothing activates on a low-confidence guess. The Gaze Lab runs 20 named trials
                and reports hit rate, wrong-target activations and time, so a change can be judged
                against a baseline instead of a feeling.
              </p>
              <p className="mt-1.5 text-[11px] text-muted-foreground">
                A webcam gaze estimate is not a dedicated eye tracker. Calibration, Recenter and
                click-based drift correction reduce the error, and the measured value tells you how
                well it worked for you. Dwell is the default: look at a control, let the fixation
                lock, and hold until the ring fills. Deliberate blink is optional and off by
                default; it needs both eyes held closed. Keyboard and voice remain available for
                every action.
              </p>
            </div>
          )}

          {handsFreeInputs.gesture && (
            <div className="rounded-xl border border-border p-3">
              <div className="flex items-center gap-2">
                <Hand className="size-4 text-brand" aria-hidden="true" />
                <h4 className="text-xs font-semibold">Hand mode options</h4>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
                <span className="font-medium">Smoothing</span>
                {(["light", "medium", "strong"] as HandSmoothing[]).map((level) => (
                  <button
                    key={level}
                    type="button"
                    onClick={() => setGestureConfig((c) => ({ ...c, smoothing: level }))}
                    aria-pressed={gestureConfig.smoothing === level}
                    className={`inline-flex min-h-8 items-center rounded-full border px-3 py-1 text-xs font-medium capitalize ${
                      gestureConfig.smoothing === level
                        ? "border-brand bg-brand/15 text-foreground"
                        : "border-border text-muted-foreground hover:bg-secondary"
                    }`}
                  >
                    {level}
                  </button>
                ))}
                <span className="text-muted-foreground">
                  Light follows the finger tightly; strong steadies a shaky hand.
                </span>
              </div>

              <label className="mt-2 block text-[11px] font-medium">
                <span className="flex items-center justify-between">
                  <span>Active box size</span>
                  <span className="text-muted-foreground">
                    {Math.round(gestureConfig.activeBoxRatio * 100)}% of the camera frame
                  </span>
                </span>
                <input
                  type="range"
                  min={40}
                  max={90}
                  step={5}
                  value={Math.round(gestureConfig.activeBoxRatio * 100)}
                  onChange={(event) =>
                    setGestureConfig((c) => ({
                      ...c,
                      activeBoxRatio: Number(event.target.value) / 100,
                    }))
                  }
                  aria-label="Active box size, percent of the camera frame"
                  className="mt-1 h-8 w-full accent-[#7BD3C2]"
                />
                <span className="block text-[10px] font-normal text-muted-foreground">
                  The central part of the frame that reaches the whole screen. Smaller is faster to
                  reach the edges; larger gives finer control.
                </span>
              </label>

              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <label className="space-y-1 text-[11px] font-medium">
                  <span>Dwell time</span>
                  <Select
                    value={String(gestureConfig.dwellTimeMs)}
                    onValueChange={(v) =>
                      setGestureConfig((c) => ({ ...c, dwellTimeMs: Number(v) }))
                    }
                  >
                    <SelectTrigger className="h-8 bg-background text-xs" aria-label="Dwell time">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {DWELL_TIME_OPTIONS.map((option) => (
                        <SelectItem key={option.value} value={String(option.value)}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </label>
                <label className="space-y-1 text-[11px] font-medium">
                  <span>Click method</span>
                  <Select
                    value={gestureConfig.clickMethod}
                    onValueChange={(v: HandClickMethod) =>
                      setGestureConfig((c) => ({ ...c, clickMethod: v }))
                    }
                  >
                    <SelectTrigger className="h-8 bg-background text-xs" aria-label="Click method">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="dwell">Dwell (hold still)</SelectItem>
                      <SelectItem value="pinch">Pinch (thumb to index)</SelectItem>
                    </SelectContent>
                  </Select>
                </label>
                <label className="space-y-1 text-[11px] font-medium">
                  <span>Rest reminder</span>
                  <Select
                    value={String(gestureConfig.restReminderMinutes)}
                    onValueChange={(v) =>
                      setGestureConfig((c) => ({ ...c, restReminderMinutes: Number(v) }))
                    }
                  >
                    <SelectTrigger className="h-8 bg-background text-xs" aria-label="Rest reminder">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {REST_REMINDER_OPTIONS.map((option) => (
                        <SelectItem key={option.value} value={String(option.value)}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </label>
                <div className="space-y-1 text-[11px] font-medium">
                  <span>Hand</span>
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {(["right", "left"] as const).map((hand) => (
                      <button
                        key={hand}
                        type="button"
                        onClick={() => setGestureConfig((c) => ({ ...c, preferredHand: hand }))}
                        aria-pressed={gestureConfig.preferredHand === hand}
                        className={`inline-flex min-h-8 items-center rounded-full border px-3 py-1 text-xs font-medium capitalize ${
                          gestureConfig.preferredHand === hand
                            ? "border-brand bg-brand/15 text-foreground"
                            : "border-border text-muted-foreground hover:bg-secondary"
                        }`}
                      >
                        {hand} hand
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="mt-2 grid gap-1.5">
                <div className="flex items-center justify-between rounded-lg border border-border/70 px-2.5 py-2 text-[11px]">
                  <span className="font-medium">Show camera preview</span>
                  <Switch
                    checked={gestureConfig.showPreview}
                    onCheckedChange={(v) => setGestureConfig((c) => ({ ...c, showPreview: v }))}
                    aria-label="Show hand camera preview"
                  />
                </div>
                <div className="flex items-center justify-between rounded-lg border border-border/70 px-2.5 py-2 text-[11px]">
                  <span className="font-medium">
                    Show debug overlay
                    <span className="block text-[10px] font-normal text-muted-foreground">
                      Raw fingertip, mapped and smoothed position, snapped target, pose, pinch
                      distance and state.
                    </span>
                  </span>
                  <Switch
                    checked={gestureConfig.showDebugOverlay}
                    onCheckedChange={(v) =>
                      setGestureConfig((c) => ({ ...c, showDebugOverlay: v }))
                    }
                    aria-label="Show Hand mode debug overlay"
                  />
                </div>
              </div>

              <p className="mt-2 text-[11px] text-muted-foreground">
                <strong className="font-semibold text-foreground">Point</strong> with one index
                finger: the ring follows it, and the camera is mirrored so moving right moves right.
                Holding still on a control fills the ring and clicks it; clicking depth by pushing a
                finger forward is deliberately not supported because a webcam cannot measure it
                reliably.
              </p>
              <p className="mt-1.5 text-[11px] text-muted-foreground">
                <strong className="font-semibold text-foreground">Two fingers</strong> (index and
                middle raised) scroll the list under the ring, with a little glide on release.{" "}
                <strong className="font-semibold text-foreground">A closed fist</strong>, or moving
                your hand out of the frame, pauses the pointer so nothing is clicked by accident.
                Hand mode and eye gaze cannot be on at the same time; turning one on turns the other
                off.
              </p>
            </div>
          )}

          {handsFreeInputs.voice && (
            <div className="rounded-xl border border-border p-3">
              <div className="flex items-center gap-2">
                <Volume2 className="size-4 text-brand" aria-hidden="true" />
                <h4 className="text-xs font-semibold">Voice options</h4>
              </div>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <label className="space-y-1 text-[11px] font-medium">
                  <span>Recognition language</span>
                  <Select
                    value={voiceNavConfig.lang}
                    onValueChange={(v) => setVoiceNavConfig((c) => ({ ...c, lang: v }))}
                  >
                    <SelectTrigger
                      className="h-8 text-xs bg-background"
                      aria-label="Voice language"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="en-IN">English (India)</SelectItem>
                      <SelectItem value="en-US">English (US)</SelectItem>
                      <SelectItem value="en-GB">English (UK)</SelectItem>
                    </SelectContent>
                  </Select>
                </label>
                <div className="flex items-center justify-between rounded-lg border border-border/70 px-2.5 py-2">
                  <span className="text-[11px] font-medium">Spoken confirmations</span>
                  <Switch
                    checked={voiceNavConfig.speechFeedback}
                    onCheckedChange={(v) => setVoiceNavConfig((c) => ({ ...c, speechFeedback: v }))}
                    aria-label="Spoken confirmations"
                  />
                </div>
              </div>
              <p className="mt-2 text-[11px] text-muted-foreground">
                Commands only run after “Hey Janvi”, so ordinary conversation cannot control the
                page.
              </p>
            </div>
          )}
        </div>
      )}

      {/* Shared action list with keyboard equivalents */}
      <div className="space-y-2">
        <h4 className="flex items-center gap-1.5 text-xs font-semibold">
          <Keyboard className="size-3.5" aria-hidden="true" /> Same actions, any input
        </h4>
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
          {HANDS_FREE_ACTION_ORDER.map((action) => {
            const meta = HANDS_FREE_ACTION_META[action];
            return (
              <li key={action} className="flex flex-wrap items-center gap-2 p-2.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => runHandsFreeAction(action, "menu")}
                  data-hands-free-action={action}
                  className="min-h-8 rounded-full border border-border bg-secondary/60 px-2.5 py-1 font-semibold text-foreground hover:bg-secondary"
                >
                  {meta.label}
                </button>
                <span className="text-muted-foreground">
                  Hand: <strong className="font-medium text-foreground">{meta.hand}</strong>
                </span>
                <span className="text-muted-foreground">
                  Voice: <strong className="font-medium text-foreground">“{meta.voice[0]}”</strong>
                </span>
                <kbd className="ml-auto rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px]">
                  {meta.shortcut}
                </kbd>
              </li>
            );
          })}
        </ul>
        <p className="flex items-start gap-1.5 text-[11px] text-muted-foreground">
          <CheckCircle2
            className="mt-0.5 size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
            aria-hidden="true"
          />
          Every hands-free action has a keyboard equivalent and a focusable button, so no task
          depends on the camera or microphone.
        </p>
      </div>
    </div>
  );
}

/** Compact section for the Accessibility drawer. */
export function HandsFreeSettingsSection() {
  return (
    <div className="rounded-2xl border border-border/80 bg-card/60 p-4 sm:p-5">
      <HandsFreeSetupContent />
    </div>
  );
}
