import type { ComponentType, ReactNode } from "react";
import {
  Camera,
  CheckCircle2,
  ChevronDown,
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

/** A collapsible settings group with a clear heading. */
function SettingsGroup({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon: ComponentType<{ className?: string }>;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <details className="group rounded-xl border border-border bg-card">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-semibold text-foreground">
        <Icon className="size-4 shrink-0 text-brand" aria-hidden="true" />
        <span className="min-w-0 flex-1">{title}</span>
        <ChevronDown
          className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
          aria-hidden="true"
        />
      </summary>
      <div className="space-y-3 border-t border-border/70 px-4 py-4">
        {description && <p className="text-xs text-muted-foreground">{description}</p>}
        {children}
      </div>
    </details>
  );
}

/** One short line plus the full text, kept behind "Learn more". */
function LearnMore({ label = "Learn more", children }: { label?: string; children: ReactNode }) {
  return (
    <details className="group/learn mt-1">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-[11px] font-semibold text-foreground/75 hover:text-foreground">
        {label}
        <ChevronDown
          className="size-3 transition-transform group-open/learn:rotate-180"
          aria-hidden="true"
        />
      </summary>
      <div className="mt-2 space-y-2 rounded-lg bg-secondary/50 p-3 text-[11px] leading-relaxed text-muted-foreground">
        {children}
      </div>
    </details>
  );
}

/**
 * The one setup surface for all three hands-free inputs. The same component is
 * used inside the hands-free menu and inside the Accessibility drawer.
 */
export function HandsFreeSetupContent({ hideHeader = false }: { hideHeader?: boolean } = {}) {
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

  /**
   * A user without hands cannot use the gesture engine, so the setup must offer
   * a path that needs no hands at all. Hands are simply switched off and one
   * hands-free-free input takes over the same actions.
   */
  const switchToNoHandsInput = (input: "eye" | "voice") => {
    setHandsFreeInput(input, true);
    if (!handsFreeEnabled) setHandsFreeEnabled(true);
    announceHandsFree(
      input === "eye"
        ? "Hand gestures off. Eye gaze is ready — look at a control and hold your gaze."
        : "Hand gestures off. Voice is ready — say “open job search”, or ask after “Hey Janvi”.",
    );
  };

  const inputs: {
    key: "eye" | "gesture" | "voice";
    name: string;
    line: string;
    tag: string;
    tagIcon: ComponentType<{ className?: string }>;
    icon: ComponentType<{ className?: string }>;
    checked: boolean;
    changes: (value: boolean) => void;
    ariaLabel: string;
  }[] = [
    {
      key: "eye",
      name: "Eye gaze",
      line: "Look at a control and hold.",
      tag: "Needs camera",
      tagIcon: Camera,
      icon: Eye,
      checked: handsFreeInputs.eye,
      changes: (value) => setHandsFreeInput("eye", value),
      ariaLabel: "Use eye gaze",
    },
    {
      key: "gesture",
      name: "Hand mode",
      line: "Point with one finger.",
      tag: "Needs camera",
      tagIcon: Camera,
      icon: Hand,
      checked: handsFreeInputs.gesture,
      changes: (value) => setHandsFreeInput("gesture", value),
      ariaLabel: "Use Hand mode",
    },
    {
      key: "voice",
      name: "Voice",
      line: "Say a command, or ask after “Hey Janvi”.",
      tag: "Needs microphone",
      tagIcon: Mic,
      icon: Mic,
      checked: handsFreeInputs.voice,
      changes: (value) => setHandsFreeInput("voice", value),
      ariaLabel: "Use voice",
    },
  ];

  return (
    <div className="space-y-4">
      {/* Header: title, one short subtitle, one compact master switch */}
      <div
        className={
          hideHeader
            ? "hidden"
            : "flex items-start justify-between gap-3 rounded-xl border border-border bg-card p-4"
        }
      >
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-serif text-base font-semibold text-foreground">
              Hands-free control
            </h3>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                handsFreeEnabled
                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                  : "bg-secondary text-muted-foreground"
              }`}
            >
              <span
                className={`size-1.5 rounded-full ${
                  handsFreeEnabled ? "bg-emerald-500" : "bg-stone-400"
                }`}
                aria-hidden="true"
              />
              {handsFreeEnabled ? "On" : "Off"}
            </span>
          </div>
          <p className="text-xs text-muted-foreground">
            One setup for eye gaze, Hand mode and voice. Pick one to use.
          </p>
          <LearnMore>
            <p>
              Hand mode, eye gaze and voice share one setup and run the same actions. One switch
              turns hands-free on or off.
            </p>
            <p>Only one input is chosen at a time. Picking another turns the first off.</p>
          </LearnMore>
        </div>
        <div className="flex shrink-0 items-center gap-2 pt-0.5">
          <Label htmlFor="hands-free-master" className="cursor-pointer text-xs font-semibold">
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

      {/* One slim privacy banner with a clear on/off state */}
      <div
        role="status"
        aria-live="polite"
        className={`flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border px-3 py-2 text-[11px] ${
          cameraActive || micActive
            ? "border-emerald-500/40 bg-emerald-500/10"
            : "border-border bg-secondary/40 text-muted-foreground"
        }`}
      >
        {cameraActive ? (
          <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300">
            <span className="relative flex size-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-70 motion-reduce:animate-none" />
              <span className="relative inline-flex size-2.5 rounded-full bg-emerald-500" />
            </span>
            <Camera className="size-3.5" aria-hidden="true" />
            Camera active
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
          {micActive ? "Microphone listening for commands" : "Microphone off"}
        </span>
        <span className="inline-flex items-center gap-1.5 font-medium">
          <ShieldCheck
            className="size-3.5 text-emerald-600 dark:text-emerald-400"
            aria-hidden="true"
          />
          On this device only. No video is recorded.
        </span>
      </div>

      {/* The three inputs as large selectable cards */}
      <fieldset className="space-y-2">
        <legend className="pb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Choose one input
        </legend>
        <div className="grid gap-2" role="radiogroup" aria-label="Hands-free input">
          {inputs.map((input) => {
            const Icon = input.icon;
            const TagIcon = input.tagIcon;
            return (
              <button
                key={input.key}
                type="button"
                role="radio"
                aria-checked={input.checked}
                aria-label={input.ariaLabel}
                onClick={() => {
                  if (!input.checked) input.changes(true);
                }}
                className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left transition-colors ${
                  input.checked
                    ? "border-brand bg-brand/10"
                    : "border-border bg-card hover:bg-secondary/50"
                }`}
              >
                <span
                  className={`flex size-9 shrink-0 items-center justify-center rounded-full ${
                    input.checked ? "bg-brand/30 text-foreground" : "bg-secondary text-foreground"
                  }`}
                  aria-hidden="true"
                >
                  <Icon className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-foreground">{input.name}</p>
                  <p className="text-[11px] leading-snug text-muted-foreground">{input.line}</p>
                  <span className="mt-1.5 inline-flex items-center gap-1 rounded-full border border-border bg-background px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                    <TagIcon className="size-3" aria-hidden="true" />
                    {input.tag}
                  </span>
                </div>
                <span
                  className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border-2 ${
                    input.checked
                      ? "border-brand bg-brand text-[#141817]"
                      : "border-border bg-background"
                  }`}
                  aria-hidden="true"
                >
                  {input.checked && <CheckCircle2 className="size-3.5" />}
                </span>
              </button>
            );
          })}
        </div>
        <p className="text-[11px] text-muted-foreground">
          One input at a time. Picking another turns the first off. Camera or microphone access is
          asked only for the input you pick.
        </p>
        <LearnMore label="Learn more about access">
          <p>
            Turning Hands-free on asks your browser for camera or microphone access only for the
            input you picked. Nothing loads before that.
          </p>
          <p>
            None of these is required. If you cannot use your hands, pick{" "}
            <strong className="font-semibold text-foreground">Eye gaze</strong> or{" "}
            <strong className="font-semibold text-foreground">Voice</strong> — both run the same
            actions. The keyboard always works too.
          </p>
        </LearnMore>
      </fieldset>

      {/* "No hands?" as a compact callout with its two buttons */}
      <div className="rounded-xl border border-dashed border-border bg-secondary/40 p-3">
        <p className="text-xs font-semibold text-foreground">No hands? Hand mode is optional.</p>
        <p className="mt-0.5 text-[11px] text-muted-foreground">
          Pick one input you can use. It takes over the same actions.
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => switchToNoHandsInput("eye")}
            className="inline-flex min-h-9 items-center rounded-full border border-border bg-card px-3 py-1 text-[11px] font-semibold text-foreground hover:bg-secondary"
          >
            Use eye gaze instead
          </button>
          <button
            type="button"
            onClick={() => switchToNoHandsInput("voice")}
            className="inline-flex min-h-9 items-center rounded-full border border-border bg-card px-3 py-1 text-[11px] font-semibold text-foreground hover:bg-secondary"
          >
            Use voice only
          </button>
        </div>
      </div>

      {/* Set up, as two short steps */}
      <div className="space-y-2">
        <div className="rounded-xl border border-border bg-card p-3">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
            <span className="flex size-5 items-center justify-center rounded-full bg-brand text-[10px] font-bold text-[#141817]">
              1
            </span>
            Point the camera once
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={startCalibration}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[#191716] bg-[#7BD3C2] px-3 py-1.5 text-xs font-semibold text-[#141817]"
            >
              <Target className="size-4" aria-hidden="true" />
              Start gaze calibration
            </button>
            <button
              type="button"
              onClick={recenterGaze}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-secondary"
            >
              Recenter gaze
            </button>
          </div>
          <p className="mt-2 text-[11px] text-muted-foreground">
            Hand mode needs no calibration. Just point.
          </p>
          <LearnMore>
            <p>
              Recentering is quick: look straight at the middle of the screen and press it. Hand
              mode needs no calibration: just point, and adjust its settings below if it feels
              jumpy.
            </p>
          </LearnMore>
        </div>

        <div className="rounded-xl border border-border bg-card p-3">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
            <span className="flex size-5 items-center justify-center rounded-full bg-brand text-[10px] font-bold text-[#141817]">
              2
            </span>
            Try the task with any input
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {(["next_job", "open_job", "read_passport", "back"] as const).map((action) => (
              <button
                key={action}
                type="button"
                onClick={() => runHandsFreeAction(action, "menu")}
                data-hands-free-action={action}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-border bg-secondary/60 px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-secondary"
              >
                {HANDS_FREE_ACTION_META[action].label}
              </button>
            ))}
          </div>
          <p className="mt-2 text-[11px] text-muted-foreground">
            Every action stays a normal button you can click.
          </p>
          <LearnMore>
            <p>
              On the Jobs page: point at a job card and hold still to open that job, or use two
              fingers to scroll the list. Every action — back, save, apply, next, read aloud and
              settings — stays a normal button you can click. The same buttons work with gaze, voice
              or the keyboard.
            </p>
          </LearnMore>
        </div>
      </div>

      {/* Per-input settings, grouped into collapsible sections */}
      {handsFreeEnabled && (
        <div className="space-y-2">
          {handsFreeInputs.gesture && (
            <SettingsGroup
              icon={Hand}
              title="Hand options"
              description="Point, hold to click, and pause with a fist."
            >
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="font-semibold text-foreground">Smoothing</span>
                {(["light", "medium", "strong"] as HandSmoothing[]).map((level) => (
                  <button
                    key={level}
                    type="button"
                    onClick={() => setGestureConfig((c) => ({ ...c, smoothing: level }))}
                    aria-pressed={gestureConfig.smoothing === level}
                    className={`inline-flex min-h-9 items-center rounded-full border px-3 py-1 text-xs font-medium capitalize ${
                      gestureConfig.smoothing === level
                        ? "border-brand bg-brand/15 text-foreground"
                        : "border-border text-muted-foreground hover:bg-secondary"
                    }`}
                  >
                    {level}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-muted-foreground">
                Light follows the finger tightly; strong steadies a shaky hand.
              </p>

              <label className="block text-[11px] font-medium">
                <span className="flex items-center justify-between gap-2">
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
              </label>
              <p className="text-[11px] text-muted-foreground">
                Smaller is faster to reach the edges; larger gives finer control.
              </p>

              <div className="grid gap-2 sm:grid-cols-2">
                <label className="space-y-1 text-[11px] font-medium">
                  <span>Dwell time</span>
                  <Select
                    value={String(gestureConfig.dwellTimeMs)}
                    onValueChange={(v) =>
                      setGestureConfig((c) => ({ ...c, dwellTimeMs: Number(v) }))
                    }
                  >
                    <SelectTrigger className="h-9 bg-background text-xs" aria-label="Dwell time">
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
                    <SelectTrigger className="h-9 bg-background text-xs" aria-label="Click method">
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
                    <SelectTrigger className="h-9 bg-background text-xs" aria-label="Rest reminder">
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
                        className={`inline-flex min-h-9 items-center rounded-full border px-3 py-1 text-xs font-medium capitalize ${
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

              <div className="grid gap-1.5">
                <div className="flex items-center justify-between gap-2 rounded-lg border border-border/70 px-2.5 py-2 text-[11px]">
                  <span className="font-medium">Show camera preview</span>
                  <Switch
                    checked={gestureConfig.showPreview}
                    onCheckedChange={(v) => setGestureConfig((c) => ({ ...c, showPreview: v }))}
                    aria-label="Show hand camera preview"
                  />
                </div>
                <div className="flex items-center justify-between gap-2 rounded-lg border border-border/70 px-2.5 py-2 text-[11px]">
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

              <div className="grid grid-cols-2 gap-1.5 text-[11px] sm:grid-cols-4">
                {["Point", "Hold to click", "Two fingers scroll", "Fist pauses"].map((label) => (
                  <span
                    key={label}
                    className="rounded-lg border border-border/70 bg-secondary/40 px-2 py-1.5 text-center font-medium text-foreground"
                  >
                    {label}
                  </span>
                ))}
              </div>

              <LearnMore label="Learn more about Hand mode">
                <p>
                  <strong className="font-semibold text-foreground">Point</strong> with one index
                  finger: the ring follows it, and the camera is mirrored so moving right moves
                  right. Holding still on a control fills the ring and clicks it; clicking depth by
                  pushing a finger forward is deliberately not supported because a webcam cannot
                  measure it reliably.
                </p>
                <p>
                  <strong className="font-semibold text-foreground">Two fingers</strong> (index and
                  middle raised) scroll the list under the ring, with a little glide on release.{" "}
                  <strong className="font-semibold text-foreground">A closed fist</strong>, or
                  moving your hand out of the frame, pauses the pointer so nothing is clicked by
                  accident. Hand mode and eye gaze cannot be on at the same time; turning one on
                  turns the other off.
                </p>
              </LearnMore>
            </SettingsGroup>
          )}

          {handsFreeInputs.eye && (
            <SettingsGroup
              icon={Eye}
              title="Eye options"
              description="Choose how a look becomes a click."
            >
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="space-y-1 text-[11px] font-medium">
                  <span>Click trigger</span>
                  <Select
                    value={eyeTrackingConfig.clickMode}
                    onValueChange={(v: EyeTrackingClickMode) =>
                      setEyeTrackingConfig((c) => ({ ...c, clickMode: v }))
                    }
                  >
                    <SelectTrigger
                      className="h-9 text-xs bg-background"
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
                      className="h-9 text-xs bg-background"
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
                      className="h-9 text-xs bg-background"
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
                      className="h-9 text-xs bg-background"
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
                <div className="flex items-center justify-between gap-2 rounded-lg border border-border/70 px-2.5 py-2">
                  <span className="text-[11px] font-medium">Show camera preview</span>
                  <Switch
                    checked={eyeTrackingConfig.showCameraPreview}
                    onCheckedChange={(v) =>
                      setEyeTrackingConfig((c) => ({ ...c, showCameraPreview: v }))
                    }
                    aria-label="Show eye camera preview"
                  />
                </div>
                <div className="flex items-center justify-between gap-2 rounded-lg border border-border/70 px-2.5 py-2">
                  <span className="text-[11px] font-medium">Show gaze debug overlay</span>
                  <Switch
                    checked={eyeTrackingConfig.showDebugOverlay}
                    onCheckedChange={(v) =>
                      setEyeTrackingConfig((c) => ({ ...c, showDebugOverlay: v }))
                    }
                    aria-label="Show gaze debug overlay"
                  />
                </div>
                <div className="flex items-center justify-between gap-2 rounded-lg border border-border/70 px-2.5 py-2">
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
                <div className="flex items-center justify-between gap-2 rounded-lg border border-border/70 px-2.5 py-2">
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
                <div className="flex items-center justify-between gap-2 rounded-lg border border-border/70 px-2.5 py-2">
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
                <div className="flex items-center justify-between gap-2 rounded-lg border border-border/70 px-2.5 py-2">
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
                <div className="flex items-center justify-between gap-2 rounded-lg border border-border/70 px-2.5 py-2">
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
                <div className="flex items-center justify-between gap-2 rounded-lg border border-border/70 px-2.5 py-2">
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
                <div className="flex items-center justify-between gap-2 rounded-lg border border-border/70 px-2.5 py-2">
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

              <div className="grid grid-cols-2 gap-1.5 text-[11px] sm:grid-cols-4">
                {["Look to point", "Hold to click", "Blink to select", "Edges scroll"].map(
                  (label) => (
                    <span
                      key={label}
                      className="rounded-lg border border-border/70 bg-secondary/40 px-2 py-1.5 text-center font-medium text-foreground"
                    >
                      {label}
                    </span>
                  ),
                )}
              </div>

              <LearnMore label="Learn more about eye gaze">
                <p>
                  Calibration is a fixed nine-point grid that reaches about 5% from every screen
                  edge, then a continuous follow-the-dot stage for about 24 seconds that collects
                  hundreds of clean frames across the whole screen. Two estimators are fitted and
                  compared on the same held-out frames: a measured ridge model over iris position,
                  eye-look blendshapes, blinks and head pose, and the previous surface. The lower
                  error is kept. Six held-out validation points, including a bottom-edge check, then
                  report the error in pixels and approximate degrees per row and column.
                </p>
                <p>
                  Selection uses that measured error: a control is only confirmed when its
                  probability is at least 70% and clearly ahead of the runner-up. Otherwise up to
                  six large chips appear, spaced further apart than the measured sigma, and you look
                  at the one you want. Nothing activates on a low-confidence guess.
                </p>
                <p>
                  A webcam gaze estimate is not a dedicated eye tracker. Calibration, Recenter and
                  click-based drift correction reduce the error, and the measured value tells you
                  how well it worked for you. Dwell is the default: look at a control, let the
                  fixation lock, and hold until the ring fills. Deliberate blink is optional and off
                  by default; it needs both eyes held closed. Keyboard and voice remain available
                  for every action.
                </p>
              </LearnMore>
            </SettingsGroup>
          )}

          {handsFreeInputs.voice && (
            <SettingsGroup
              icon={Volume2}
              title="Voice options"
              description="Plain commands work. Questions use the wake phrase."
            >
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="space-y-1 text-[11px] font-medium">
                  <span>Recognition language</span>
                  <Select
                    value={voiceNavConfig.lang}
                    onValueChange={(v) => setVoiceNavConfig((c) => ({ ...c, lang: v }))}
                  >
                    <SelectTrigger
                      className="h-9 text-xs bg-background"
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
                <div className="flex items-center justify-between gap-2 rounded-lg border border-border/70 px-2.5 py-2">
                  <span className="text-[11px] font-medium">Spoken confirmations</span>
                  <Switch
                    checked={voiceNavConfig.speechFeedback}
                    onCheckedChange={(v) => setVoiceNavConfig((c) => ({ ...c, speechFeedback: v }))}
                    aria-label="Spoken confirmations"
                  />
                </div>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Say “open job search” to start. Ask a question after “Hey Janvi”.
              </p>
              <LearnMore>
                <p>
                  Plain commands work while voice is on, so navigation needs no wake phrase.
                  Questions need “Hey Janvi” first, so nearby conversation cannot start an answer.
                  Actions that send, apply, delete or submit always ask for a clear yes.
                </p>
              </LearnMore>
            </SettingsGroup>
          )}

          <SettingsGroup
            icon={ShieldCheck}
            title="Privacy"
            description="Camera and microphone stay on this device."
          >
            <ul className="space-y-1.5 text-[11px] text-muted-foreground">
              <li className="flex items-start gap-1.5">
                <CheckCircle2
                  className="mt-0.5 size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                  aria-hidden="true"
                />
                No video or audio is recorded, saved or sent anywhere.
              </li>
              <li className="flex items-start gap-1.5">
                <CheckCircle2
                  className="mt-0.5 size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                  aria-hidden="true"
                />
                Tracking runs in this tab only.
              </li>
              <li className="flex items-start gap-1.5">
                <CheckCircle2
                  className="mt-0.5 size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                  aria-hidden="true"
                />
                Turning Hands-free off releases the camera and the microphone.
              </li>
            </ul>
          </SettingsGroup>
        </div>
      )}

      {/* Shared action list with keyboard equivalents */}
      <SettingsGroup
        icon={Keyboard}
        title="Same actions, any input"
        description="Every action has a keyboard equivalent."
      >
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
          {HANDS_FREE_ACTION_ORDER.map((action) => {
            const meta = HANDS_FREE_ACTION_META[action];
            return (
              <li key={action} className="flex flex-wrap items-center gap-2 p-2.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => runHandsFreeAction(action, "menu")}
                  data-hands-free-action={action}
                  className="min-h-9 rounded-full border border-border bg-secondary/60 px-2.5 py-1 font-semibold text-foreground hover:bg-secondary"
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
      </SettingsGroup>
    </div>
  );
}

/** Compact section for the Accessibility drawer. */
export function HandsFreeSettingsSection({ hideHeader = false }: { hideHeader?: boolean } = {}) {
  return <HandsFreeSetupContent hideHeader={hideHeader} />;
}
