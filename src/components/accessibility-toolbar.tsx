import { useEffect, useState } from "react";
import {
  Contrast,
  Eye,
  Hand,
  Ear,
  Brain,
  Mic,
  RotateCcw,
  Subtitles,
  Type,
  Volume2,
  BookOpen,
  Moon,
  Sun,
  Accessibility,
  ScanLine,
  AlignJustify,
  Focus,
  ChevronDown,
  Check,
  SlidersHorizontal,
  Sparkles,
  AudioLines,
  UserRound,
} from "lucide-react";
import {
  useAppState,
  type FontSize,
  type LineSpacing,
  type MotionPref,
  type AccessibilityPreset,
} from "@/lib/app-state";
import { useTextToSpeech } from "@/lib/speech";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { HandsFreeSettingsSection } from "@/components/hands-free-setup";
import { ACCESSIBILITY_OPEN_EVENT } from "@/lib/voice/events";

const SIZES: { value: FontSize; label: string }[] = [
  { value: "medium", label: "Normal" },
  { value: "large", label: "Large" },
  { value: "x-large", label: "Extra large" },
];

const LINE_SPACINGS: { value: LineSpacing; label: string }[] = [
  { value: "normal", label: "1x Line" },
  { value: "relaxed", label: "1.8x Line" },
  { value: "loose", label: "2.2x Line" },
];

const SPEEDS = [0.8, 1.0, 1.25] as const;

/** Collapsible drawer section with a consistent heading. */
function DrawerSection({
  icon: Icon,
  title,
  summary,
  children,
  defaultOpen = false,
  highlighted = false,
}: {
  icon: typeof Eye;
  title: string;
  summary?: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
  highlighted?: boolean;
}) {
  return (
    <details
      open={defaultOpen}
      className={`group rounded-xl border bg-card open:shadow-sm ${
        highlighted
          ? "border-2 border-[#191716] dark:border-[#7BD3C2] bg-gradient-to-br from-[#7BD3C2]/20 to-transparent"
          : "border-border"
      }`}
    >
      <summary className="flex cursor-pointer list-none items-center gap-2.5 px-4 py-3.5">
        <span
          className={`flex size-8 shrink-0 items-center justify-center rounded-full text-foreground ${
            highlighted ? "bg-[#7BD3C2]" : "bg-brand/20"
          }`}
        >
          <Icon className="size-4" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-foreground">{title}</span>
          {summary && (
            <span className="block text-[11px] leading-snug text-muted-foreground">{summary}</span>
          )}
        </span>
        <ChevronDown
          className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
          aria-hidden="true"
        />
      </summary>
      <div className="space-y-3 border-t border-border/70 px-4 py-4">{children}</div>
    </details>
  );
}

/** One consistent segmented control, with a check icon on the active option. */
function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="space-y-1.5">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        {label}
      </p>
      <div
        role="group"
        aria-label={label}
        className="flex flex-wrap gap-1 rounded-xl border border-border bg-secondary/40 p-1"
      >
        {options.map((option) => {
          const active = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              onClick={() => onChange(option.value)}
              aria-pressed={active}
              className={`inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                active
                  ? "bg-brand text-[#141817]"
                  : "text-muted-foreground hover:bg-background hover:text-foreground"
              }`}
            >
              {active && <Check className="size-3.5 shrink-0" aria-hidden="true" />}
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Toggle row with a check icon when it is on. */
function ToggleRow({
  icon: Icon,
  label,
  hint,
  active,
  onClick,
  extraClass = "",
}: {
  icon: typeof Eye;
  label: string;
  hint?: string;
  active: boolean;
  onClick: () => void;
  extraClass?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`flex w-full items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition-colors ${
        active
          ? "border-[#191716] bg-brand/25 text-foreground dark:border-brand"
          : "border-border bg-background text-foreground hover:bg-secondary"
      } ${extraClass}`}
    >
      <Icon className="size-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="block">{label}</span>
        {hint && (
          <span className="block text-[11px] font-normal leading-snug text-muted-foreground">
            {hint}
          </span>
        )}
      </span>
      {active && <Check className="size-4 shrink-0" aria-hidden="true" />}
    </button>
  );
}

const PRESETS: {
  value: Exclude<AccessibilityPreset, "custom">;
  label: string;
  hint: string;
  icon: typeof Eye;
  activeText: string;
}[] = [
  {
    value: "blind",
    label: "Vision",
    hint: "High contrast, large text, calmer page.",
    icon: Eye,
    activeText: "Vision mode active: high contrast, large text, calmer page.",
  },
  {
    value: "motor",
    label: "Motor",
    hint: "Enlarged touch targets, voice control enabled.",
    icon: Hand,
    activeText: "Motor mode active: enlarged touch targets, voice control enabled.",
  },
  {
    value: "deaf",
    label: "Hearing",
    hint: "Live subtitles enabled across audio/video.",
    icon: Ear,
    activeText: "Hearing mode active: live subtitles enabled across audio/video.",
  },
  {
    value: "cognitive",
    label: "Focus",
    hint: "Dyslexia-friendly font, wider lines, calm motion.",
    icon: Brain,
    activeText: "Focus mode active: dyslexia-friendly font, wider lines, calm motion.",
  },
];

/**
 * Reusable accessibility controls panel with clean editorial styling.
 */
export function AccessibilityControlsContent({ inDrawer = false }: { inDrawer?: boolean }) {
  const {
    theme,
    toggleTheme,
    highContrast,
    setHighContrast,
    fontSize,
    setFontSize,
    lineSpacing,
    setLineSpacing,
    reducedDistraction,
    setReducedDistraction,
    motion,
    setMotion,
    dyslexiaFont,
    setDyslexiaFont,
    liveCaptions,
    setLiveCaptions,
    setCaptionText,
    activePreset,
    applyPreset,
    readingRuler,
    setReadingRuler,
    ttsRate,
    setTtsRate,
    handsFreeEnabled,
    setHandsFreeEnabled,
  } = useAppState();

  const tts = useTextToSpeech();

  const readPage = () => {
    const main = document.getElementById("main");
    const text = (main?.innerText || "").replace(/\s+/g, " ").trim().slice(0, 4000);
    if (text) {
      setCaptionText(text.slice(0, 250));
      tts.play(text, ttsRate);
    }
  };

  const activePresetText = PRESETS.find((preset) => preset.value === activePreset)?.activeText;

  return (
    <div className="space-y-3">
      {/* Flagship feature: hands-free control, always first */}
      <section
        aria-labelledby="a11y-hands-free-hero"
        className="relative overflow-hidden rounded-2xl border-2 border-[#191716] bg-gradient-to-br from-[#7BD3C2]/45 via-[#7BD3C2]/20 to-background p-4 dark:border-[#7BD3C2]/70"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#191716]/70 bg-background/80 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-foreground">
            <Sparkles className="size-3" aria-hidden="true" />
            Flagship feature
          </span>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[10px] font-bold uppercase tracking-wider ${
              handsFreeEnabled ? "bg-emerald-600 text-white" : "bg-secondary text-muted-foreground"
            }`}
          >
            <span
              className={`size-1.5 rounded-full ${handsFreeEnabled ? "bg-white" : "bg-stone-400"}`}
              aria-hidden="true"
            />
            {handsFreeEnabled ? "On" : "Off"}
          </span>
        </div>

        <h2
          id="a11y-hands-free-hero"
          className="mt-2.5 font-serif text-2xl font-normal leading-tight text-foreground"
        >
          Hands-free control
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-foreground/80">
          Move the pointer with your eyes or one finger, or speak a command. No mouse needed, and no
          hands needed.
        </p>

        <button
          type="button"
          onClick={() => setHandsFreeEnabled(!handsFreeEnabled)}
          aria-pressed={handsFreeEnabled}
          className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-[#191716] bg-[#7BD3C2] px-4 py-2.5 text-sm font-bold text-[#141817] shadow-[2px_2px_0px_#191716] transition-transform hover:-translate-y-0.5"
        >
          <Mic className="size-4" aria-hidden="true" />
          {handsFreeEnabled ? "Turn off hands-free" : "Start hands-free"}
        </button>
        <p className="mt-2 text-[11px] text-foreground/70">
          One switch turns it on. Pick one input: eye gaze, Hand mode or voice.
        </p>
      </section>

      {/* Hands-free setup stays open, right below the highlight card */}
      <DrawerSection
        icon={Sparkles}
        title="Hands-free setup"
        summary="Choose eye gaze, Hand mode or voice"
        defaultOpen
        highlighted
      >
        <HandsFreeSettingsSection hideHeader />
      </DrawerSection>

      {/* Reset is at the top, before anything else */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-0 flex-1 basis-40 text-xs text-muted-foreground">
          {activePresetText ?? "Choose a profile or set each option yourself."}
        </p>
        <button
          type="button"
          onClick={() => applyPreset("custom")}
          aria-pressed={activePreset !== "custom"}
          className="inline-flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-card px-3 py-1 text-xs font-semibold text-foreground hover:bg-secondary"
        >
          <RotateCcw className="size-3.5" aria-hidden="true" />
          Reset to defaults
        </button>
      </div>

      {/* Active preset: one status line with icon and text */}
      {activePreset !== "custom" && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#191716]/20 bg-[#7BD3C2]/20 px-3 py-2.5 text-xs text-foreground"
        >
          <div className="flex min-w-0 items-center gap-2">
            <span className="size-2 shrink-0 rounded-full bg-[#191716]" aria-hidden="true" />
            <span className="font-medium">{activePresetText}</span>
          </div>
          <button
            type="button"
            onClick={() => applyPreset("custom")}
            className="rounded-full border border-border bg-background/80 px-2.5 py-0.5 text-xs font-semibold text-destructive hover:bg-background"
          >
            Turn off
          </button>
        </div>
      )}

      {/* 1. Disability Profiles */}
      <DrawerSection icon={UserRound} title="Profiles" summary="One switch for a group of settings">
        <div className="grid grid-cols-2 gap-2">
          {PRESETS.map((preset) => {
            const active = activePreset === preset.value;
            const Icon = preset.icon;
            return (
              <button
                key={preset.value}
                type="button"
                onClick={() => applyPreset(active ? "custom" : preset.value)}
                aria-pressed={active}
                className={`flex items-start gap-2 rounded-xl border p-3 text-left transition-colors ${
                  active
                    ? "border-[#191716] bg-brand/20 dark:border-brand"
                    : "border-border bg-background hover:bg-secondary"
                }`}
              >
                <Icon className="mt-0.5 size-4 shrink-0 text-foreground" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1 text-xs font-semibold text-foreground">
                    {preset.label}
                    {active && <Check className="size-3.5" aria-hidden="true" />}
                  </span>
                  <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">
                    {preset.hint}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </DrawerSection>

      {/* 2. Text and display */}
      <DrawerSection icon={Type} title="Text and display" summary="Size, spacing and font">
        <Segmented label="Text size" options={SIZES} value={fontSize} onChange={setFontSize} />
        <Segmented
          label="Line spacing"
          options={LINE_SPACINGS}
          value={lineSpacing}
          onChange={setLineSpacing}
        />
        <div className="rounded-xl border border-border bg-background p-3">
          <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            <AlignJustify className="size-3" aria-hidden="true" />
            Preview
          </p>
          <p
            className={`mt-1 font-serif text-foreground ${
              fontSize === "x-large" ? "text-xl" : fontSize === "large" ? "text-lg" : "text-base"
            }`}
          >
            Nirbandha makes each career step clear.
          </p>
        </div>
        <ToggleRow
          icon={BookOpen}
          label="Dyslexia Font"
          hint="Rounder letters with wider spacing."
          active={dyslexiaFont}
          onClick={() => setDyslexiaFont(!dyslexiaFont)}
        />
        <ToggleRow
          icon={Focus}
          label="Distraction-Free"
          hint="Hide decorative elements and simplify visual layout"
          active={reducedDistraction}
          onClick={() => setReducedDistraction(!reducedDistraction)}
        />
      </DrawerSection>

      {/* 3. Contrast and colour */}
      <DrawerSection icon={Contrast} title="Contrast and colour" summary="Contrast and theme">
        <ToggleRow
          icon={Contrast}
          label="High Contrast"
          active={highContrast}
          onClick={() => setHighContrast(!highContrast)}
        />
        <ToggleRow
          icon={theme === "dark" || highContrast ? Sun : Moon}
          label={theme === "dark" || highContrast ? "Light Mode" : "Dark Mode"}
          active={theme === "dark" || highContrast}
          onClick={toggleTheme}
        />
      </DrawerSection>

      {/* 4. Reading aids */}
      <DrawerSection icon={ScanLine} title="Reading aids" summary="Ruler and captions">
        <ToggleRow
          icon={ScanLine}
          label="Reading Ruler"
          hint="Toggle focus reading ruler (Alt+Up/Down to resize)"
          active={readingRuler}
          onClick={() => setReadingRuler(!readingRuler)}
        />
        <ToggleRow
          icon={Subtitles}
          label="Live Subtitles"
          active={liveCaptions}
          onClick={() => setLiveCaptions(!liveCaptions)}
        />
      </DrawerSection>

      {/* 5. Audio */}
      <DrawerSection icon={AudioLines} title="Audio" summary="Speech and speed">
        {tts.supported && (
          <ToggleRow
            icon={Volume2}
            label={tts.state !== "idle" ? "Stop reading" : "Read page aloud"}
            active={tts.state !== "idle"}
            onClick={tts.state !== "idle" ? tts.stop : readPage}
          />
        )}
        <Segmented
          label="Speed"
          options={SPEEDS.map((rate) => ({ value: String(rate), label: `${rate}x` }))}
          value={String(ttsRate)}
          onChange={(value) => setTtsRate(Number(value) as (typeof SPEEDS)[number])}
        />
      </DrawerSection>
    </div>
  );
}

/**
 * Dedicated Section component to embed on the Dashboard or Landing Page.
 */
export function AccessibilitySection({ className = "" }: { className?: string }) {
  return (
    <section
      aria-labelledby="a11y-section-heading"
      className={`rounded-2xl border border-[#191716]/15 dark:border-stone-800 bg-[#FAF7F2] dark:bg-[#1C1A18] p-6 shadow-[0_2px_12px_rgba(0,0,0,0.03)] ${className}`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6 pb-4 border-b border-[#191716]/10 dark:border-stone-800">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[#191716]/20 bg-[#7BD3C2]/20 px-3 py-0.5 text-xs font-serif italic text-stone-800 dark:text-stone-200 mb-2">
            <Accessibility className="size-3.5 text-[#191716] dark:text-stone-200" />
            <span>Multi-Modal Assistive Suite</span>
          </div>
          <h2
            id="a11y-section-heading"
            className="font-serif text-xl sm:text-2xl font-normal text-stone-900 dark:text-stone-100"
          >
            Accessibility & Adaptive Workspace
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-stone-600 dark:text-stone-400 font-sans">
            Customize Nirbandha for your comfort — choose assistive disability presets, resize text,
            enable high contrast, activate reading ruler, or control via voice.
          </p>
        </div>
      </div>

      <AccessibilityControlsContent />
    </section>
  );
}

/**
 * Clean Slide-over Sheet / Drawer trigger for the Site Header.
 */
export function AccessibilitySheetTrigger() {
  const [open, setOpen] = useState(false);
  const { activePreset } = useAppState();

  // Voice navigation opens this same drawer instead of a separate panel.
  useEffect(() => {
    const openFromVoice = () => setOpen(true);
    window.addEventListener(ACCESSIBILITY_OPEN_EVENT, openFromVoice);
    return () => window.removeEventListener(ACCESSIBILITY_OPEN_EVENT, openFromVoice);
  }, []);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <button
          type="button"
          className="inline-flex h-[48px] shrink-0 items-center gap-1.5 rounded-full border border-[#191716]/15 bg-card px-3 text-sm font-medium leading-none text-foreground transition-all hover:bg-secondary hover:border-foreground/40 active:scale-95 whitespace-nowrap sm:px-3.5"
          aria-label="Ally: open accessibility and display preferences"
          title="Open accessibility preferences"
        >
          <Accessibility className="size-4 text-foreground" />
          <span className="hidden font-sans font-semibold sm:inline">Ally</span>
          {activePreset !== "custom" && (
            <span className="size-1.5 rounded-full bg-[#191716] dark:bg-white" />
          )}
        </button>
      </SheetTrigger>
      <SheetContent
        side="right"
        className="flex w-full flex-col gap-0 overflow-hidden border-l border-border bg-[#FAF7F2] p-0 dark:bg-[#1C1A18] sm:max-w-[420px] lg:max-w-[480px]"
      >
        <SheetHeader className="shrink-0 space-y-1.5 border-b border-border px-5 py-4 text-left">
          <div className="flex items-center gap-2">
            <span className="flex size-8 items-center justify-center rounded-full bg-[#7BD3C2] text-sm font-bold text-[#141817]">
              ♿
            </span>
            <SheetTitle className="font-serif text-xl font-normal text-foreground">
              Accessibility Settings
            </SheetTitle>
          </div>
          <SheetDescription className="text-xs leading-relaxed text-muted-foreground">
            Hands-free control with eye gaze, Hand mode and voice comes first. Visual contrast, font
            sizes, reading aids and disability presets are below it.
          </SheetDescription>
        </SheetHeader>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5">
          <AccessibilityControlsContent inDrawer />
        </div>

        <div className="shrink-0 border-t border-border bg-[#FAF7F2] px-4 py-3 dark:bg-[#1C1A18] sm:px-5">
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-[#191716] bg-[#7BD3C2] px-4 py-2.5 text-sm font-semibold text-[#141817]"
          >
            <SlidersHorizontal className="size-4" aria-hidden="true" />
            Done
          </button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

/**
 * Backward compatibility stub: does not render the disruptive top banner anymore.
 */
export function AccessibilityToolbar() {
  return null;
}
