import { useCallback, useEffect, useMemo, useState, type ComponentType } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Camera,
  ChevronDown,
  CornerUpLeft,
  FolderOpen,
  Mic,
  Pause,
  Send,
  Settings2,
  ShieldCheck,
  Square,
  Volume2,
  Power,
} from "lucide-react";
import { useAppState } from "@/lib/app-state";
import {
  HANDS_FREE_ACTION_META,
  HANDS_FREE_ACTION_ORDER,
  runHandsFreeAction,
  shouldIgnoreShortcut,
  stopHandsFreeSpeech,
  type HandsFreeAction,
} from "@/lib/hands-free/actions";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { HandsFreeSetupContent } from "@/components/hands-free-setup";
import { useCameraLive } from "@/lib/hands-free/use-camera-live";

const ACTION_ICONS: Record<HandsFreeAction, ComponentType<{ className?: string }>> = {
  save_job: Bookmark,
  apply: Send,
  previous_job: ArrowLeft,
  next_job: ArrowRight,
  open_job: FolderOpen,
  read_passport: Volume2,
  stop_reading: Square,
  back: CornerUpLeft,
  pause_gestures: Pause,
  open_hands_free_settings: Settings2,
};

/** Quick actions, grouped under short headings. */
const ACTION_GROUPS: { title: string; actions: HandsFreeAction[] }[] = [
  { title: "Navigate", actions: ["previous_job", "next_job", "open_job", "back"] },
  { title: "Act", actions: ["save_job", "apply"] },
  { title: "Listen", actions: ["read_passport", "stop_reading"] },
];

/** Releases the MediaPipe models from memory when hands-free is turned off. */
async function unloadHandsFreeModels() {
  try {
    const [face, hand] = await Promise.all([
      import("@/lib/eye-tracking/face-landmarker-wrapper"),
      import("@/lib/gestures/hand-landmarker-wrapper"),
    ]);
    face.releaseFaceLandmarker();
    hand.releaseHandLandmarker();
  } catch {
    // The models were never loaded, so there is nothing to release.
  }
}

function shortcutParts(shortcut: string) {
  const parts = shortcut.split("+").map((part) => part.trim().toLowerCase());
  return { key: parts[parts.length - 1] ?? "", needsAlt: parts.includes("alt") };
}

/**
 * The single hands-free menu: one setup, one on/off control, one action dock.
 * Eye gaze, Hand mode and voice all stay behind this control.
 */
export function HandsFreeMenu() {
  const { handsFreeEnabled, setHandsFreeEnabled, handsFreeInputs } = useAppState();
  const [open, setOpen] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [speaking, setSpeaking] = useState(false);

  const cameraLive = useCameraLive();
  const cameraRequested = handsFreeEnabled && (handsFreeInputs.eye || handsFreeInputs.gesture);
  const cameraActive =
    handsFreeEnabled &&
    ((handsFreeInputs.eye && cameraLive.eye) || (handsFreeInputs.gesture && cameraLive.gesture));
  const micActive = handsFreeEnabled && handsFreeInputs.voice;

  const toggle = useCallback(
    (enabled: boolean) => {
      setHandsFreeEnabled(enabled);
      if (!enabled) {
        stopHandsFreeSpeech();
        void unloadHandsFreeModels();
        setAnnouncement("Hands-free off. Camera and microphone released.");
      } else {
        setAnnouncement("Hands-free on. Choose an action below or use the keyboard.");
      }
    },
    [setHandsFreeEnabled],
  );

  useEffect(() => {
    const onAnnounce = (event: Event) => {
      const detail = (event as CustomEvent<{ message?: string }>).detail;
      if (detail?.message) setAnnouncement(detail.message);
    };
    const onSpeaking = (event: Event) => {
      const detail = (event as CustomEvent<{ speaking?: boolean }>).detail;
      setSpeaking(Boolean(detail?.speaking));
    };
    const onOpenSettings = () => setOpen(true);
    window.addEventListener("ableo:hands-free-announce", onAnnounce);
    window.addEventListener("ableo:hands-free-speaking", onSpeaking);
    window.addEventListener("ableo:hands-free-open-settings", onOpenSettings);
    return () => {
      window.removeEventListener("ableo:hands-free-announce", onAnnounce);
      window.removeEventListener("ableo:hands-free-speaking", onSpeaking);
      window.removeEventListener("ableo:hands-free-open-settings", onOpenSettings);
    };
  }, []);

  const shortcuts = useMemo(
    () =>
      HANDS_FREE_ACTION_ORDER.map((action) => ({
        action,
        ...shortcutParts(HANDS_FREE_ACTION_META[action].shortcut),
      })),
    [],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (shouldIgnoreShortcut(event)) return;
      if (event.altKey && !event.ctrlKey && !event.metaKey && event.key.toLowerCase() === "h") {
        event.preventDefault();
        setOpen((value) => !value);
        return;
      }
      if (!event.altKey || event.ctrlKey || event.metaKey) return;
      const match = shortcuts.find((entry) => entry.key === event.key.toLowerCase());
      if (match) {
        event.preventDefault();
        runHandsFreeAction(match.action, "keyboard");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [shortcuts]);

  /* One status line, in one place, with one meaning. */
  const status = speaking
    ? { tone: "info" as const, text: "Reading aloud. Press Stop, or say “stop reading”." }
    : cameraRequested && !cameraActive
      ? {
          tone: "warn" as const,
          text: "Camera starting or blocked. Allow camera access in your browser.",
        }
      : handsFreeInputs.gesture
        ? { tone: "on" as const, text: "Hand mode is on. Point with one finger." }
        : handsFreeInputs.eye
          ? { tone: "on" as const, text: "Eye mode is on. Look at a control and hold." }
          : handsFreeInputs.voice
            ? { tone: "on" as const, text: "Voice is on. Say “Hey Janvi”, then a command." }
            : { tone: "idle" as const, text: "Hands-free is on. Choose an input in Settings." };

  const dotClass =
    status.tone === "on"
      ? "bg-emerald-500"
      : status.tone === "warn"
        ? "bg-amber-500"
        : status.tone === "info"
          ? "bg-brand"
          : "bg-stone-400";

  const actionButton = (action: HandsFreeAction, variant: "dock" | "menu") => {
    const Icon = ACTION_ICONS[action];
    const meta = HANDS_FREE_ACTION_META[action];
    return (
      <button
        key={`${variant}-${action}`}
        type="button"
        onClick={() => runHandsFreeAction(action, "eye")}
        data-hands-free-action={action}
        title={`${meta.label} (${meta.shortcut})`}
        aria-label={`${meta.label}, keyboard ${meta.shortcut}`}
        className={
          variant === "dock"
            ? "inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1.5 text-[11px] font-semibold text-foreground transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring"
            : "inline-flex min-h-11 w-full items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-left text-xs font-semibold text-foreground transition-colors hover:bg-secondary"
        }
      >
        <Icon className="size-4 shrink-0" aria-hidden="true" />
        <span>{meta.label}</span>
      </button>
    );
  };

  return (
    <>
      <div aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </div>

      {handsFreeEnabled ? (
        <aside
          aria-label="Hands-free controls"
          className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card/95 px-2 py-2 shadow-[0_-6px_24px_rgba(0,0,0,0.10)] backdrop-blur-md sm:inset-x-auto sm:bottom-4 sm:left-1/2 sm:w-[min(64rem,calc(100vw-2rem))] sm:-translate-x-1/2 sm:rounded-2xl sm:border sm:px-3 sm:py-2.5 sm:shadow-xl"
        >
          {/* Row 1: one status line, pause, settings and turn off */}
          <div className="flex items-center gap-2 sm:gap-3">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <span className={`size-2.5 shrink-0 rounded-full ${dotClass}`} aria-hidden="true" />
              <p className="min-w-0 text-xs font-semibold text-foreground">
                <span className="line-clamp-2 sm:line-clamp-1">{status.text}</span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => runHandsFreeAction("pause_gestures", "menu")}
              className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-secondary/70 px-2.5 py-1.5 text-[11px] font-semibold text-foreground transition-colors hover:bg-secondary"
            >
              <Pause className="size-4" aria-hidden="true" />
              <span className="hidden md:inline">Pause / Resume</span>
              <span className="sr-only md:hidden">Pause or resume</span>
            </button>

            <span className="hidden h-8 w-px bg-border sm:block" aria-hidden="true" />

            <button
              type="button"
              onClick={() => setOpen(true)}
              aria-haspopup="dialog"
              aria-label="Open hands-free setup and settings"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[#191716] bg-[#7BD3C2] px-2.5 py-1.5 text-[11px] font-semibold text-[#141817]"
            >
              <Settings2 className="size-4" aria-hidden="true" />
              <span className="hidden sm:inline">Settings</span>
            </button>
            <button
              type="button"
              onClick={() => toggle(false)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-destructive/40 bg-destructive/10 px-2.5 py-1.5 text-[11px] font-semibold text-destructive"
            >
              <Power className="size-4" aria-hidden="true" />
              <span className="hidden sm:inline">Turn off</span>
            </button>
          </div>

          {/* Row 2: grouped quick actions */}
          <div className="mt-2 flex flex-wrap items-end gap-1.5 border-t border-border/70 pt-2">
            {ACTION_GROUPS.map((group, index) => (
              <div
                key={group.title}
                className={`flex items-end gap-1.5 ${index === 0 ? "flex" : "hidden sm:flex"}`}
              >
                <div className="flex flex-col gap-0.5">
                  <span className="px-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {group.title}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {group.actions.map((action) => actionButton(action, "dock"))}
                  </div>
                </div>
                {index < ACTION_GROUPS.length - 1 && (
                  <span className="mb-1 hidden h-8 w-px bg-border sm:block" aria-hidden="true" />
                )}
              </div>
            ))}

            {/* Small screens: remaining actions live in a More menu */}
            <details className="relative flex sm:hidden">
              <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-lg border border-border bg-secondary/70 px-3 py-1.5 text-[11px] font-semibold text-foreground">
                More
                <ChevronDown className="size-3.5" aria-hidden="true" />
              </summary>
              <div className="absolute bottom-full right-0 z-50 mb-2 w-60 space-y-2 rounded-xl border border-border bg-card p-2 shadow-xl">
                {ACTION_GROUPS.slice(1).map((group) => (
                  <div key={group.title} className="space-y-1">
                    <p className="px-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {group.title}
                    </p>
                    {group.actions.map((action) => actionButton(action, "menu"))}
                  </div>
                ))}
              </div>
            </details>

            <span className="ml-auto hidden flex-wrap items-center gap-x-2.5 gap-y-1 self-end pb-1.5 text-[10px] text-muted-foreground lg:flex">
              <span className="inline-flex items-center gap-1">
                <Camera className="size-3" aria-hidden="true" />
                {cameraActive ? "Camera on — this device only" : "Camera off"}
              </span>
              <span className="inline-flex items-center gap-1">
                <Mic className="size-3" aria-hidden="true" />
                {micActive ? "Mic on" : "Mic off"}
              </span>
              <span className="inline-flex items-center gap-1">
                <ShieldCheck
                  className="size-3 text-emerald-600 dark:text-emerald-400"
                  aria-hidden="true"
                />
                No video recorded
              </span>
            </span>
          </div>
        </aside>
      ) : /* Hands-free is opened from the Accessibility drawer; no separate floating trigger. */
      null}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex max-h-[92dvh] w-[calc(100vw-1rem)] max-w-[480px] flex-col gap-0 overflow-hidden rounded-2xl border-border bg-card p-0 max-sm:inset-x-0 max-sm:bottom-0 max-sm:top-auto max-sm:max-h-[94dvh] max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none">
          <DialogHeader className="shrink-0 space-y-1.5 border-b border-border px-5 py-4 text-left">
            <DialogTitle className="font-serif text-xl font-normal text-foreground">
              Hands-free control
            </DialogTitle>
            <DialogDescription className="text-xs leading-relaxed text-muted-foreground">
              One setup for eye gaze, Hand mode and voice. Pick one; it runs the same actions.
            </DialogDescription>
          </DialogHeader>

          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5">
            <HandsFreeSetupContent />
          </div>

          <div className="shrink-0 border-t border-border bg-card px-4 py-3 sm:px-5">
            <button
              type="button"
              onClick={() => toggle(!handsFreeEnabled)}
              aria-pressed={handsFreeEnabled}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-[#191716] bg-[#7BD3C2] px-4 py-2.5 text-sm font-semibold text-[#141817]"
            >
              <Power className="size-4" aria-hidden="true" />
              {handsFreeEnabled ? "Turn hands-free off" : "Turn hands-free on"}
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
