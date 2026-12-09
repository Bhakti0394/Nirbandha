import { useCallback, useEffect, useMemo, useState, type ComponentType } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Camera,
  CornerUpLeft,
  Eye,
  FolderOpen,
  Hand,
  Mic,
  Pause,
  Send,
  Settings2,
  ShieldCheck,
  Square,
  Volume2,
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
 * The single hands-free menu: one setup, one on/off control, one action bar.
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

  return (
    <>
      <div aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </div>

      {handsFreeEnabled ? (
        <aside
          aria-label="Hands-free controls"
          className="fixed bottom-3 left-1/2 z-40 w-[min(34rem,calc(100vw-1rem))] -translate-x-1/2 rounded-2xl border-2 border-[#191716]/80 bg-card/95 p-2.5 shadow-[3px_3px_0px_#191716] backdrop-blur-md dark:border-stone-700"
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 pb-2 text-[10px]">
            {cameraActive && (
              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300">
                <span className="relative flex size-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-75" />
                  <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
                </span>
                <Camera className="size-3" aria-hidden="true" />
                Camera active — on this device only
              </span>
            )}
            {cameraRequested && !cameraActive && (
              <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-300">
                <Camera className="size-3" aria-hidden="true" />
                Camera starting or blocked
              </span>
            )}
            {micActive && (
              <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                <Mic className="size-3" aria-hidden="true" />
                Mic listening
              </span>
            )}
            {handsFreeInputs.eye && (
              <span className="inline-flex items-center gap-1 text-muted-foreground">
                <Eye className="size-3" aria-hidden="true" /> Eye
              </span>
            )}
            {handsFreeInputs.gesture && (
              <span className="inline-flex items-center gap-1 text-muted-foreground">
                <Hand className="size-3" aria-hidden="true" /> Hand
              </span>
            )}
            <span className="ml-auto inline-flex items-center gap-1 text-muted-foreground">
              <ShieldCheck
                className="size-3 text-emerald-600 dark:text-emerald-400"
                aria-hidden="true"
              />
              Video is never uploaded
            </span>
          </div>

          {speaking && (
            <p className="mb-1.5 rounded-lg bg-[#7BD3C2]/25 px-2 py-1 text-[11px] font-medium text-foreground">
              Reading aloud… press stop or say “stop reading”.
            </p>
          )}

          <div className="flex flex-wrap items-center gap-1.5">
            {HANDS_FREE_ACTION_ORDER.map((action) => {
              const Icon = ACTION_ICONS[action];
              const meta = HANDS_FREE_ACTION_META[action];
              return (
                <button
                  key={action}
                  type="button"
                  onClick={() => runHandsFreeAction(action, "eye")}
                  data-hands-free-action={action}
                  title={`${meta.label} (${meta.shortcut})`}
                  aria-label={`${meta.label}, keyboard ${meta.shortcut}`}
                  className="inline-flex min-h-9 items-center gap-1 rounded-full border border-border bg-secondary/60 px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Icon className="size-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">{meta.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setOpen(true)}
              aria-haspopup="dialog"
              aria-label="Open hands-free setup and settings"
              className="ml-auto inline-flex min-h-9 items-center gap-1 rounded-full border border-[#191716] bg-[#7BD3C2] px-2.5 py-1.5 text-xs font-semibold text-[#141817]"
            >
              <Settings2 className="size-3.5" aria-hidden="true" />
              Setup
            </button>
            <button
              type="button"
              onClick={() => toggle(false)}
              className="inline-flex min-h-9 items-center rounded-full border border-destructive/40 bg-destructive/10 px-2.5 py-1.5 text-xs font-semibold text-destructive"
            >
              Turn off
            </button>
          </div>
        </aside>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
          className="fixed bottom-3 left-3 z-40 rounded-full border border-border bg-card/95 px-2.5 py-1 text-xs font-semibold text-foreground shadow-md backdrop-blur-md hover:bg-secondary"
        >
          Hands-free
          <kbd className="ml-1.5 rounded border border-border bg-muted px-1 font-mono text-[10px]">
            Alt H
          </kbd>
        </button>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[88vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-serif text-xl">Hands-free</DialogTitle>
            <DialogDescription className="text-xs">
              One setup and one switch for eye gaze, Hand mode and voice. All three run the same
              actions, and every action also has a keyboard equivalent.
            </DialogDescription>
          </DialogHeader>
          <HandsFreeSetupContent />
        </DialogContent>
      </Dialog>
    </>
  );
}
