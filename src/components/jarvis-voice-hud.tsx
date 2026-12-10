import { useCallback, useState } from "react";
import {
  Mic,
  MicOff,
  Moon,
  Sun,
  Volume2,
  VolumeX,
  HelpCircle,
  X,
  ChevronUp,
  ChevronDown,
  Layers,
  Sparkles,
  Command,
} from "lucide-react";
import { useAppState } from "@/lib/app-state";
import { useJarvisVoice } from "@/lib/voice/use-jarvis-voice";
import { VOICE_PHRASE_HINTS } from "@/lib/voice/fuzzy-commands";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/**
 * Janvi Hands-Free Voice Control HUD.
 * Designed specifically for users with zero or limited motor control (no hands).
 * Provides continuous listening, live visual feedback, wake-word standby, and click-by-number overlays.
 */
export function JarvisVoiceHud() {
  const {
    voiceNavConfig,
    eyeTrackingConfig,
    gestureConfig,
    setVoiceNavConfig,
    setHandsFreeEnabled,
    highContrast,
    setHighContrast,
    dyslexiaFont,
    setDyslexiaFont,
    readingRuler,
    setReadingRuler,
    liveCaptions,
    setLiveCaptions,
    reducedDistraction,
    setReducedDistraction,
    fontSize,
    setFontSize,
    theme,
    setTheme,
    toggleTheme,
    setCaptionText,
  } = useAppState();

  const [collapsed, setCollapsed] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [logCopied, setLogCopied] = useState(false);
  const openHelp = useCallback(() => setHelpOpen(true), []);

  const {
    status,
    isSleeping,
    liveTranscript,
    showLiveTranscript,
    toggleLiveTranscript,
    voiceLog,
    lastActionFeedback,
    announcement,
    showBadges,
    prompt,
    toggleStandby,
    toggleBadges,
    cancelInteraction,
    repeatPrompt,
    retryListening,
  } = useJarvisVoice({
    config: voiceNavConfig,
    onConfigChange: setVoiceNavConfig,
    onHelp: openHelp,
    appActions: {
      highContrast,
      setHighContrast,
      dyslexiaFont,
      setDyslexiaFont,
      readingRuler,
      setReadingRuler,
      liveCaptions,
      setLiveCaptions,
      reducedDistraction,
      setReducedDistraction,
      fontSize,
      setFontSize,
      theme,
      setTheme,
      toggleTheme,
      setCaptionText,
      eyeTrackingEnabled: eyeTrackingConfig.enabled,
      gesturesEnabled: gestureConfig.enabled,
    },
  });

  if (!voiceNavConfig.enabled) {
    return null;
  }

  const toggleSpeechFeedback = () => {
    setVoiceNavConfig((prev) => ({
      ...prev,
      speechFeedback: !prev.speechFeedback,
    }));
  };

  const copyVoiceLog = () => {
    const text = voiceLog.join("\n") || "No speech yet.";
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(text).then(() => {
        setLogCopied(true);
        setTimeout(() => setLogCopied(false), 2000);
      });
    }
  };

  return (
    <>
      {/* ARIA Live Region for Screen Readers */}
      <div aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </div>

      <aside
        data-voice-hud="true"
        aria-label="Janvi Voice Navigation HUD"
        className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 rounded-2xl border-2 border-[#191716] bg-card/95 p-3.5 shadow-[4px_4px_0px_#191716] backdrop-blur-md max-w-sm w-[min(21rem,calc(100vw-2rem))] transition-all dark:border-stone-700"
      >
        {/* Header Bar */}
        <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-2">
          <div className="flex items-center gap-2">
            {/* Pulsing Arc Reactor / Mic Orb */}
            <div className="relative flex size-6 items-center justify-center">
              {status === "listening" && !isSleeping && (
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#7BD3C2] opacity-75" />
              )}
              <div
                className={`relative flex size-6 items-center justify-center rounded-full border border-[#191716] transition-colors ${
                  isSleeping
                    ? "bg-amber-400 text-stone-900"
                    : status === "executing"
                      ? "bg-emerald-400 text-stone-900 animate-bounce"
                      : status === "listening"
                        ? "bg-[#7BD3C2] text-[#141817]"
                        : "bg-stone-300 text-stone-600"
                }`}
              >
                {isSleeping ? (
                  <Moon className="size-3.5" />
                ) : (
                  <Mic className="size-3.5 animate-pulse" />
                )}
              </div>
            </div>

            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold tracking-tight font-serif text-foreground">
                  Janvi Voice
                </span>
                <span
                  className={`rounded-full px-1.5 py-0.2 text-[9px] font-bold uppercase tracking-wider ${
                    isSleeping
                      ? "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200"
                      : status === "listening"
                        ? "bg-[#7BD3C2]/40 text-[#141817] dark:text-white"
                        : "bg-stone-100 text-stone-600 dark:bg-stone-800"
                  }`}
                >
                  {isSleeping
                    ? "Standby"
                    : status === "executing"
                      ? "Action"
                      : status === "permission_denied"
                        ? "Mic blocked"
                        : status === "unsupported"
                          ? "Unavailable"
                          : "Listening"}
                </span>
              </div>
            </div>
          </div>

          {/* Quick HUD controls */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              className="rounded p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
              title="Voice Commands Guide"
              aria-label="Open voice commands guide"
            >
              <HelpCircle className="size-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setCollapsed(!collapsed)}
              className="rounded p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
              title={collapsed ? "Expand HUD" : "Collapse HUD"}
              aria-label={collapsed ? "Expand HUD" : "Collapse HUD"}
            >
              {collapsed ? (
                <ChevronUp className="size-3.5" />
              ) : (
                <ChevronDown className="size-3.5" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setHandsFreeEnabled(false)}
              className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
              title="Turn Off Voice Control"
              aria-label="Turn off voice control"
            >
              <X className="size-3.5" />
            </button>
          </div>
        </div>

        {/* Collapsible Body */}
        {!collapsed && (
          <div className="space-y-2.5 pt-1">
            {/* Microphone problem: plain reason and a retry */}
            {(status === "permission_denied" || status === "unsupported" || status === "error") && (
              <div
                role="status"
                className="rounded-xl border border-destructive/40 bg-destructive/5 p-2.5 space-y-1.5"
              >
                <p className="flex items-start gap-1.5 text-[11px] font-semibold text-destructive">
                  <MicOff className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                  <span>{lastActionFeedback}</span>
                </p>
                {status !== "unsupported" && (
                  <button
                    type="button"
                    onClick={retryListening}
                    className="inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-2 py-1 text-xs font-semibold text-foreground"
                  >
                    <Mic className="size-3.5" aria-hidden="true" />
                    Start listening again
                  </button>
                )}
                {status === "unsupported" && (
                  <p className="text-[11px] text-muted-foreground">
                    This browser has no speech recognition. Use Chrome or Edge, or use the keyboard:
                    Alt + H for Hands-free.
                  </p>
                )}
              </div>
            )}

            {/* Live Transcript / Feedback Strip */}
            <div className="rounded-xl border border-border/80 bg-background/80 p-2.5 space-y-1">
              <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                <span className="font-semibold uppercase tracking-wider">
                  {isSleeping ? "Say 'Hey Janvi' or 'Wake up'" : "Live Speech:"}
                </span>
                <button
                  type="button"
                  onClick={toggleLiveTranscript}
                  className="underline hover:text-foreground"
                  aria-pressed={!showLiveTranscript}
                >
                  {showLiveTranscript ? "Hide live text" : "Show live text"}
                </button>
              </div>

              {showLiveTranscript ? (
                <p className="text-xs font-medium text-foreground min-h-[1.25rem] break-words">
                  {liveTranscript ? (
                    <span className="italic">"{liveTranscript}"</span>
                  ) : isSleeping ? (
                    <span className="text-muted-foreground italic">Sleeping… Say "Wake up" </span>
                  ) : (
                    <span className="text-muted-foreground italic">
                      Say "open job search", or ask a question after "Hey Janvi".
                    </span>
                  )}
                </p>
              ) : (
                <p className="text-[11px] italic text-muted-foreground">Live text is hidden.</p>
              )}

              {lastActionFeedback && (
                <div className="mt-1 flex items-start gap-1.5 rounded-lg bg-[#7BD3C2]/20 border border-[#7BD3C2]/40 px-2 py-1 text-[11px] font-semibold text-[#141817] dark:text-[#7BD3C2]">
                  <Sparkles className="mt-0.5 size-3 shrink-0" />
                  <span className="break-words">{lastActionFeedback}</span>
                </div>
              )}
            </div>

            {/* Voice log for support, plus the plain privacy note */}
            <details className="rounded-xl border border-border/60 bg-muted/40 p-2">
              <summary className="cursor-pointer text-[11px] font-semibold text-muted-foreground">
                Voice log
              </summary>
              <p className="mt-1 text-[10px] text-muted-foreground">
                Nirbandha does not record or store audio. Your browser's speech service may process
                it.
              </p>
              <textarea
                readOnly
                value={voiceLog.join("\n") || "No speech yet."}
                aria-label="Voice log"
                className="mt-1 h-24 w-full rounded border border-border bg-background p-1 font-mono text-[10px] text-foreground"
              />
              <button
                type="button"
                onClick={copyVoiceLog}
                className="mt-1 inline-flex min-h-9 w-full items-center justify-center rounded-lg border border-border bg-card px-2 py-1 text-xs font-semibold text-foreground"
              >
                {logCopied ? "Copied" : "Copy voice log"}
              </button>
            </details>

            {/* The one question Janvi is waiting on */}
            {prompt && (
              <div
                role="status"
                className="rounded-xl border border-[#191716] bg-[#7BD3C2]/30 p-2.5 space-y-1.5 dark:border-stone-700"
              >
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Waiting for your answer
                </p>
                <p className="text-xs font-semibold text-foreground break-words">{prompt}</p>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={repeatPrompt}
                    className="inline-flex min-h-9 flex-1 items-center justify-center gap-1 rounded-lg border border-border bg-card px-2 py-1 text-xs font-semibold text-foreground"
                  >
                    <Volume2 className="size-3.5" aria-hidden="true" />
                    Repeat
                  </button>
                  <button
                    type="button"
                    onClick={cancelInteraction}
                    className="inline-flex min-h-9 flex-1 items-center justify-center gap-1 rounded-lg border border-border bg-card px-2 py-1 text-xs font-semibold text-destructive"
                  >
                    <X className="size-3.5" aria-hidden="true" />
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {/* Action Buttons Toolbar */}
            <div className="grid grid-cols-3 gap-1.5">
              {/* Standby / Wake */}
              <button
                type="button"
                onClick={toggleStandby}
                className={`flex items-center justify-center gap-1 rounded-lg border py-1.5 text-xs font-semibold transition-all ${
                  isSleeping
                    ? "border-amber-500 bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200"
                    : "border-border bg-secondary/60 text-foreground hover:bg-secondary"
                }`}
                title={isSleeping ? "Wake Janvi up" : "Put Janvi in standby"}
              >
                {isSleeping ? (
                  <Sun className="size-3 text-amber-600" />
                ) : (
                  <Moon className="size-3" />
                )}
                <span>{isSleeping ? "Wake" : "Standby"}</span>
              </button>

              {/* Number Badges Toggle */}
              <button
                type="button"
                onClick={toggleBadges}
                className={`flex items-center justify-center gap-1 rounded-lg border py-1.5 text-xs font-semibold transition-all ${
                  showBadges
                    ? "border-[#191716] bg-[#7BD3C2] text-[#141817] shadow-[1px_1px_0px_#141817]"
                    : "border-border bg-secondary/60 text-muted-foreground hover:text-foreground hover:bg-secondary"
                }`}
                title="Show numbered click targets for every button and link"
              >
                <Layers className="size-3" />
                <span>Badges {showBadges ? "✓" : ""}</span>
              </button>

              {/* Voice Speech Audio Feedback */}
              <button
                type="button"
                onClick={toggleSpeechFeedback}
                className={`flex items-center justify-center gap-1 rounded-lg border py-1.5 text-xs font-semibold transition-all ${
                  voiceNavConfig.speechFeedback
                    ? "border-border bg-secondary/60 text-foreground"
                    : "border-border bg-muted text-muted-foreground"
                }`}
                title={
                  voiceNavConfig.speechFeedback
                    ? "Janvi Voice Speech: ON"
                    : "Janvi Voice Speech: Muted"
                }
              >
                {voiceNavConfig.speechFeedback ? (
                  <Volume2 className="size-3 text-brand" />
                ) : (
                  <VolumeX className="size-3" />
                )}
                <span>{voiceNavConfig.speechFeedback ? "Voice" : "Mute"}</span>
              </button>
            </div>

            {/* Quick Prompt Hint */}
            <div className="flex items-center justify-between text-[10px] text-muted-foreground border-t border-border/50 pt-1.5 px-0.5">
              <span>
                Try: <strong>"{VOICE_PHRASE_HINTS[1]}"</strong> or
                <strong> "{VOICE_PHRASE_HINTS[2]}"</strong>
              </span>
              <button
                type="button"
                onClick={() => setHelpOpen(true)}
                className="underline hover:text-foreground"
              >
                All Commands
              </button>
            </div>
          </div>
        )}
      </aside>

      {/* Voice Commands Cheatsheet Dialog */}
      <Dialog open={helpOpen} onOpenChange={setHelpOpen}>
        <DialogContent className="max-w-xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-serif text-xl font-bold">
              <span className="flex size-8 items-center justify-center rounded-full bg-[#7BD3C2] text-[#141817] text-sm">
                <Mic className="size-4" />
              </span>
              Janvi Voice Commands Reference
            </DialogTitle>
          </DialogHeader>

          <p className="text-xs text-muted-foreground">
            Janvi gives people with zero motor function (no hands) complete, hands-free mastery over
            Nirbandha. Speak normally. Plain commands work when voice is on. Questions need “Hey
            Janvi” first, and actions that send or delete information ask for a clear yes. If a word
            comes back wrong, Janvi checks near-misses and asks before it acts.
          </p>

          <p className="rounded-lg border border-border bg-muted/50 p-2 text-[11px] text-muted-foreground">
            Nirbandha does not record or store audio. Your browser's speech service may process it.
          </p>

          <div className="flex flex-wrap gap-1.5 pt-1">
            {VOICE_PHRASE_HINTS.map((hint) => (
              <span
                key={hint}
                className="rounded-full border border-border bg-background px-2 py-0.5 text-[11px] font-medium"
              >
                {hint}
              </span>
            ))}
          </div>

          <div className="space-y-4 pt-2 text-xs">
            {/* Clicking by Number */}
            <div className="rounded-xl border border-[#7BD3C2]/50 bg-[#7BD3C2]/10 p-3">
              <h4 className="font-bold text-foreground flex items-center gap-1.5 text-sm mb-1">
                <Layers className="size-4 text-brand" />
                Clicking Anything by Number (Hands-Free Mastery)
              </h4>
              <p className="text-muted-foreground mb-2">
                Say <strong>"Show numbers"</strong> to tag every button, card, and link on the page
                with a numbered badge, then say:
              </p>
              <div className="grid grid-cols-2 gap-2 font-mono text-[11px]">
                <div className="rounded bg-background p-1.5 border">"Click 3" / "Open 5"</div>
                <div className="rounded bg-background p-1.5 border">"Select 12" / "Target 7"</div>
                <div className="rounded bg-background p-1.5 border">"Show numbers"</div>
                <div className="rounded bg-background p-1.5 border">"Hide numbers"</div>
              </div>
            </div>

            {/* Navigation */}
            <div className="rounded-xl border border-border p-3 space-y-1.5">
              <h4 className="font-bold text-foreground flex items-center gap-1.5 text-sm">
                <Command className="size-4 text-muted-foreground" />
                Navigation Commands
              </h4>
              <div className="grid grid-cols-2 gap-2 text-muted-foreground">
                <div>
                  • <strong>"Go to jobs"</strong> / "Find jobs"
                </div>
                <div>
                  • <strong>"Open dashboard"</strong>
                </div>
                <div>
                  • <strong>"Go to profile"</strong>
                </div>
                <div>
                  • <strong>"My applications"</strong>
                </div>
                <div>
                  • <strong>"Resume match"</strong>
                </div>
                <div>
                  • <strong>"Employer portal"</strong>
                </div>
                <div>
                  • <strong>"Open accessibility settings"</strong>
                </div>
                <div>
                  • <strong>"Rights guide"</strong> / "Privacy"
                </div>
                <div>
                  • <strong>"Go back"</strong> / "Go forward"
                </div>
                <div>
                  • <strong>"Reload page"</strong> / "Home"
                </div>
              </div>
            </div>

            {/* Scrolling & Reading */}
            <div className="rounded-xl border border-border p-3 space-y-1.5">
              <h4 className="font-bold text-foreground flex items-center gap-1.5 text-sm">
                📜 Scrolling & Reading Aloud
              </h4>
              <div className="grid grid-cols-2 gap-2 text-muted-foreground">
                <div>
                  • <strong>"Scroll down"</strong> / "Page down"
                </div>
                <div>
                  • <strong>"Scroll up"</strong> / "Page up"
                </div>
                <div>
                  • <strong>"Scroll to top"</strong>
                </div>
                <div>
                  • <strong>"Scroll to bottom"</strong>
                </div>
                <div>
                  • <strong>"Read page"</strong> (aloud)
                </div>
                <div>
                  • <strong>"Stop speaking"</strong> / "Silence"
                </div>
              </div>
            </div>

            {/* Search & Typing */}
            <div className="rounded-xl border border-border p-3 space-y-1.5">
              <h4 className="font-bold text-foreground flex items-center gap-1.5 text-sm">
                🔍 Search & Typing
              </h4>
              <div className="grid grid-cols-2 gap-2 text-muted-foreground">
                <div>
                  • <strong>"Search for React in Mumbai"</strong>
                </div>
                <div>
                  • <strong>"Select apply now"</strong> / "click save job"
                </div>
                <div>
                  • <strong>"Clear search"</strong>
                </div>
                <div>
                  • <strong>"Submit form"</strong> (asks to confirm)
                </div>
              </div>
            </div>

            {/* Question flow */}
            <div className="rounded-xl border border-[#7BD3C2]/50 bg-[#7BD3C2]/10 p-3 space-y-1.5">
              <h4 className="font-bold text-foreground flex items-center gap-1.5 text-sm">
                <Sparkles className="size-4 text-brand" />
                Questions and confirmations
              </h4>
              <p className="text-muted-foreground">
                Say “open job search”. Janvi asks one question at a time: job title, then city.
                Answer with “data analyst” and “Pune, or skip”. Before a form is submitted or a
                delete, apply or send control runs, Janvi asks first.
              </p>
              <div className="grid grid-cols-2 gap-2 text-muted-foreground">
                <div>
                  • <strong>"Yes"</strong> / "Confirm"
                </div>
                <div>
                  • <strong>"Cancel"</strong> / "Never mind"
                </div>
                <div>
                  • <strong>"Repeat"</strong> / "Say again"
                </div>
                <div>
                  • <strong>"Skip"</strong> (answer a location)
                </div>
              </div>
            </div>

            {/* Accessibility Controls */}
            <div className="rounded-xl border border-border p-3 space-y-1.5">
              <h4 className="font-bold text-foreground flex items-center gap-1.5 text-sm">
                ♿ Accessibility Controls
              </h4>
              <div className="grid grid-cols-2 gap-2 text-muted-foreground">
                <div>
                  • <strong>"High contrast"</strong>
                </div>
                <div>
                  • <strong>"Dyslexia font"</strong>
                </div>
                <div>
                  • <strong>"Reading ruler"</strong>
                </div>
                <div>
                  • <strong>"Live captions"</strong>
                </div>
                <div>
                  • <strong>"Distraction free"</strong>
                </div>
                <div>
                  • <strong>"Bigger text"</strong> / "Smaller text"
                </div>
              </div>
            </div>

            {/* System Control */}
            <div className="rounded-xl border border-border p-3 space-y-1.5">
              <h4 className="font-bold text-foreground flex items-center gap-1.5 text-sm">
                ⚙️ Standby & System
              </h4>
              <div className="grid grid-cols-2 gap-2 text-muted-foreground">
                <div>
                  • <strong>"Janvi sleep"</strong> / "Standby"
                </div>
                <div>
                  • <strong>"Wake up"</strong> / "Hey Janvi"
                </div>
                <div>
                  • <strong>"Help"</strong> (shows this guide)
                </div>
                <div>
                  • <strong>"Turn off voice"</strong>
                </div>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
