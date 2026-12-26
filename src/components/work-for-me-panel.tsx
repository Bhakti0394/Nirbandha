import { useEffect, useRef, useState } from "react";
import {
  SlidersHorizontal,
  X,
  Sparkles,
  Hand,
  Eye,
  Mic,
  UserRound,
  Type,
  Contrast,
  ScanLine,
  Volume2,
  RotateCcw,
  Check,
  BookOpen,
  Focus,
  Moon,
  Sun,
  AudioLines,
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
  SheetClose,
} from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { HandsFreeSetupContent } from "@/components/hands-free-setup";
import { FaceSignInSettings } from "@/components/face-auth-settings";
import { ACCESSIBILITY_OPEN_EVENT } from "@/lib/voice/events";

const SIZES: { value: FontSize; label: string }[] = [
  { value: "medium", label: "Normal" },
  { value: "large", label: "Large" },
  { value: "x-large", label: "Largest" },
];

const LINE_SPACINGS: { value: LineSpacing; label: string }[] = [
  { value: "normal", label: "Normal" },
  { value: "relaxed", label: "Wide" },
  { value: "loose", label: "Wider" },
];

const SPEEDS = [0.8, 1.0, 1.25] as const;

const PROFILES: {
  value: Exclude<AccessibilityPreset, "custom">;
  label: string;
  hint: string;
  icon: typeof Eye;
}[] = [
  {
    value: "blind",
    label: "Hard to see",
    hint: "High contrast, large text and a calmer page.",
    icon: Eye,
  },
  {
    value: "motor",
    label: "Hard to use a mouse or touch",
    hint: "Bigger buttons and voice control turned on.",
    icon: Hand,
  },
  {
    value: "deaf",
    label: "Hard to hear",
    hint: "Live subtitles on all audio and video.",
    icon: Volume2,
  },
  {
    value: "cognitive",
    label: "Hard to focus or read",
    hint: "Easy-to-read font, wider lines and calm motion.",
    icon: BookOpen,
  },
];

type Mode = "gesture" | "eye" | "voice";

const MODE_LABEL: Record<Mode, string> = { gesture: "Hand", eye: "Eye", voice: "Voice" };

const TRY_SAYING = ['"open job"', '"go back"', '"scroll down"', '"read page"'];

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
              className={`inline-flex min-h-12 flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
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

function ToggleRow({
  icon: Icon,
  label,
  hint,
  active,
  onClick,
}: {
  icon: typeof Eye;
  label: string;
  hint?: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`flex w-full min-h-[48px] items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition-colors ${
        active
          ? "border-[#191716] bg-brand/25 text-foreground dark:border-brand"
          : "border-border bg-background text-foreground hover:bg-secondary"
      }`}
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
      <span className="text-[11px] font-bold">{active ? "On" : "Off"}</span>
    </button>
  );
}

export function AccessibilitySheetTrigger() {
  const [open, setOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [stageMode, setStageMode] = useState<Mode>("gesture");
  const [resetMsg, setResetMsg] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);

  const state = useAppState();
  const tts = useTextToSpeech();

  const {
    theme,
    setTheme,
    highContrast,
    setHighContrast,
    fontSize,
    setFontSize,
    lineSpacing,
    setLineSpacing,
    motion,
    setMotion,
    dyslexiaFont,
    setDyslexiaFont,
    reducedDistraction,
    setReducedDistraction,
    liveCaptions,
    setLiveCaptions,
    readingRuler,
    setReadingRuler,
    ttsRate,
    setTtsRate,
    activePreset,
    applyPreset,
    handsFreeEnabled,
    setHandsFreeEnabled,
    handsFreeInputs,
    setHandsFreeInput,
  } = state;

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 640px)");
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const openFromVoice = () => setOpen(true);
    window.addEventListener(ACCESSIBILITY_OPEN_EVENT, openFromVoice);
    return () => window.removeEventListener(ACCESSIBILITY_OPEN_EVENT, openFromVoice);
  }, []);

  useEffect(() => {
    const running = (Object.keys(handsFreeInputs) as Mode[]).find(
      (m) => (handsFreeInputs as Record<Mode, boolean>)[m],
    );
    if (handsFreeEnabled && running) setStageMode(running);
  }, [handsFreeEnabled, handsFreeInputs]);

  const runningMode: Mode | null = handsFreeEnabled
    ? ((Object.keys(handsFreeInputs) as Mode[]).find(
        (m) => (handsFreeInputs as Record<Mode, boolean>)[m],
      ) ?? null)
    : null;

  const startMode = (mode: Mode) => {
    setHandsFreeInput(mode, true);
    setHandsFreeEnabled(true);
    setStageMode(mode);
  };

  const stopMode = () => setHandsFreeEnabled(false);

  const resetDefaults = () => {
    applyPreset("custom");
    setTheme("light");
    setHighContrast(false);
    setFontSize("medium");
    setLineSpacing("normal");
    setMotion("normal");
    setDyslexiaFont(false);
    setReducedDistraction(false);
    setLiveCaptions(false);
    setReadingRuler(false);
    setTtsRate(1);
    setHandsFreeEnabled(false);
    setResetMsg("Settings reset.");
    window.setTimeout(() => setResetMsg(""), 3000);
  };

  const readPage = () => {
    const main = document.getElementById("main");
    const text = (main?.innerText || "").replace(/\s+/g, " ").trim().slice(0, 4000);
    if (text) {
      state.setCaptionText(text.slice(0, 250));
      tts.play(text, ttsRate);
    }
  };

  const modeIcon = (mode: Mode) => (mode === "gesture" ? Hand : mode === "eye" ? Eye : Mic);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <button
          type="button"
          aria-expanded={open}
          aria-controls="work-for-me-panel"
          aria-label="Make it work for me"
          className="inline-flex h-[48px] shrink-0 items-center gap-1.5 rounded-full border border-[#191716]/15 bg-card px-3 text-sm font-medium leading-none text-foreground transition-all hover:bg-secondary hover:border-foreground/40 active:scale-95 whitespace-nowrap sm:px-3.5"
          title="Open accessibility preferences"
        >
          <SlidersHorizontal className="size-4 text-foreground" />
          <span className="sm:hidden font-sans font-semibold">Work for me</span>
          <span className="hidden sm:inline font-sans font-semibold">Make it work for me</span>
          {state.activePreset !== "custom" && (
            <span className="size-1.5 rounded-full bg-[#191716] dark:bg-white" />
          )}
        </button>
      </SheetTrigger>
      <SheetContent
        id="work-for-me-panel"
        side={isMobile ? "bottom" : "right"}
        className={
          isMobile
            ? "flex h-[92vh] w-full flex-col gap-0 overflow-hidden rounded-t-2xl border-t border-border bg-[#FAF7F2] p-0 dark:bg-[#1C1A18]"
            : "flex h-full w-full flex-col gap-0 overflow-hidden border-l border-border bg-[#FAF7F2] p-0 dark:bg-[#1C1A18] sm:max-w-[520px]"
        }
      >
        <SheetHeader className="shrink-0 space-y-1.5 border-b border-border px-5 py-4 text-left">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex size-8 items-center justify-center rounded-full bg-[#7BD3C2] text-sm font-bold text-[#141817]">
                <SlidersHorizontal className="size-4" />
              </span>
              <SheetTitle
                id="work-for-me-title"
                className="font-serif text-xl font-normal text-foreground"
              >
                Make Nirbandha work for you
              </SheetTitle>
            </div>
            <SheetClose asChild>
              <button
                type="button"
                className="inline-flex min-h-12 items-center gap-1.5 rounded-full border border-border bg-card px-3 text-xs font-semibold"
              >
                <X className="size-4" /> Close
              </button>
            </SheetClose>
          </div>
          <SheetDescription className="text-xs leading-relaxed text-muted-foreground">
            Pick what helps you. Changes apply right away and stay on this device.
          </SheetDescription>
          {handsFreeEnabled && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white">
              <span className="size-1.5 rounded-full bg-white" /> Hands-free is on
            </span>
          )}
        </SheetHeader>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5">
          <div className="space-y-4">
            {/* Card 1: Hands-free */}
            <section
              aria-labelledby="wfm-handsfree"
              className="relative overflow-hidden rounded-2xl border-2 border-[#191716] bg-[#0E2F2B] p-4 text-white"
            >
              <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#BFE3DB]">
                No mouse? No problem
              </div>
              <h2 id="wfm-handsfree" className="mt-1 font-serif text-2xl font-normal leading-tight">
                Use Nirbandha with your <em className="text-[#7DE0CF]">hands, eyes or voice.</em>
              </h2>
              <p className="mt-1 text-xs text-[#CFE4DE]">Pick one. Only one mode runs at a time.</p>

              <div className="mt-4 flex gap-2">
                {(["gesture", "eye", "voice"] as Mode[]).map((mode) => {
                  const Icon = modeIcon(mode);
                  const running = runningMode === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setStageMode(mode)}
                      aria-pressed={stageMode === mode}
                      className={`relative flex min-h-[176px] flex-1 min-w-0 flex-col items-center gap-2 rounded-[999px_999px_22px_22px] border p-4 box-border ${
                        running
                          ? "bg-gradient-to-b from-[#DDF7EF] to-[#7DE0CF] text-[#0A2420] border-[#7DE0CF]"
                          : "bg-white/6 text-white border-[#7DE0CF]/30"
                      }`}
                    >
                      {running && (
                        <span className="absolute left-1/2 top-[-6px] h-3.5 w-3.5 -translate-x-1/2 rounded-full bg-[#FBBF24] shadow-[0_0_0_5px_rgba(251,191,36,.3),0_0_18px_#FBBF24]" />
                      )}
                      <span
                        className={`flex h-[68px] w-[68px] items-center justify-center rounded-full ${running ? "bg-[#0A2420]/12" : "bg-[#7DE0CF]/14"}`}
                      >
                        <Icon className="size-9" />
                      </span>
                      <b className="font-serif text-xl font-semibold">{MODE_LABEL[mode]}</b>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${running ? "bg-[#0A2420] text-[#7DE0CF]" : "bg-white/10 text-[#CFE4DE]"}`}
                      >
                        {running ? "On" : "Off"}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="mt-4 rounded-2xl bg-[#0A2420] border border-[#7DE0CF]/28 p-4">
                {stageMode === "voice" && (
                  <>
                    <div className="flex items-center justify-center gap-1 h-14">
                      {Array.from({ length: 24 }).map((_, i) => (
                        <span
                          key={i}
                          className="w-1 rounded-sm bg-[#7DE0CF]"
                          style={{ height: `${8 + ((i * 7) % 36)}px` }}
                        />
                      ))}
                    </div>
                    <div className="mt-2 text-center">
                      <span className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-bold text-[#14231F]">
                        <Mic className="size-4 text-[#0F766E]" /> Heard: &quot;open job&quot;
                      </span>
                    </div>
                    <p className="mt-3 text-center text-sm text-[#CFE4DE]">
                      Say &quot;Hey Janvi&quot;, then a command.
                    </p>
                    <div className="mt-3 text-center text-[11px] font-bold uppercase tracking-wider text-[#8FB8AE]">
                      Try saying
                    </div>
                    <div className="mt-2 flex flex-wrap justify-center gap-2">
                      {TRY_SAYING.map((c) => (
                        <span
                          key={c}
                          className="rounded-full border border-[#7DE0CF]/40 px-3 py-1.5 text-xs font-semibold text-[#E8F3F0]"
                        >
                          {c}
                        </span>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => (runningMode === "voice" ? stopMode() : startMode("voice"))}
                      className="mt-4 flex w-full min-h-[56px] items-center justify-center gap-2 rounded-full bg-white text-[#0A2420] font-bold text-lg"
                    >
                      <Mic className="size-5" />{" "}
                      {runningMode === "voice" ? "Turn off voice control" : "Turn on voice control"}
                    </button>
                    <p className="mt-3 flex items-start justify-center gap-1.5 text-xs text-[#8FB8AE]">
                      <span>🔒</span> Your browser&apos;s speech service may process your voice.
                    </p>
                  </>
                )}
                {stageMode === "eye" && (
                  <>
                    <div className="flex items-center justify-center gap-3 py-4">
                      <span className="flex h-16 w-16 items-center justify-center rounded-full border-4 border-[#7DE0CF] text-[#7DE0CF]">
                        <Eye className="size-7" />
                      </span>
                      <div className="text-sm text-[#CFE4DE]">
                        <p className="font-semibold text-white">Gaze ring ready</p>
                        <p className="text-xs">
                          Look at a control and hold. Dwell countdown shows on the ring.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        window.dispatchEvent(new CustomEvent("ableo:eye-start-calibration"));
                        startMode("eye");
                      }}
                      className="flex w-full min-h-[48px] items-center justify-center gap-2 rounded-full border border-[#7DE0CF] bg-transparent text-[#7DE0CF] font-semibold"
                    >
                      Calibrate
                    </button>
                    <button
                      type="button"
                      onClick={() => (runningMode === "eye" ? stopMode() : startMode("eye"))}
                      className="mt-3 flex w-full min-h-[56px] items-center justify-center gap-2 rounded-full bg-white text-[#0A2420] font-bold text-lg"
                    >
                      <Eye className="size-5" />{" "}
                      {runningMode === "eye" ? "Turn off eye control" : "Turn on eye control"}
                    </button>
                    <p className="mt-3 flex items-start justify-center gap-1.5 text-xs text-[#8FB8AE]">
                      <span>🔒</span> Camera video is processed on this device.
                    </p>
                  </>
                )}
                {stageMode === "gesture" && (
                  <>
                    <div className="py-2 text-sm text-[#CFE4DE]">
                      <p className="font-semibold text-white">Pointer state: idle</p>
                      <p className="text-xs">Current target: none</p>
                      <div className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
                        {["Point", "Hold to click", "Two fingers scroll", "Fist pauses"].map(
                          (t) => (
                            <span
                              key={t}
                              className="rounded-lg border border-[#7DE0CF]/30 bg-[#7DE0CF]/10 px-2 py-1.5 text-center font-medium text-[#E8F3F0]"
                            >
                              {t}
                            </span>
                          ),
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        runningMode === "gesture" ? stopMode() : startMode("gesture")
                      }
                      className="mt-3 flex w-full min-h-[56px] items-center justify-center gap-2 rounded-full bg-white text-[#0A2420] font-bold text-lg"
                    >
                      <Hand className="size-5" />{" "}
                      {runningMode === "gesture" ? "Turn off hand control" : "Turn on hand control"}
                    </button>
                    <p className="mt-3 flex items-start justify-center gap-1.5 text-xs text-[#8FB8AE]">
                      <span>🔒</span> Camera video is processed on this device.
                    </p>
                  </>
                )}
              </div>

              <details className="mt-4 rounded-xl border border-white/10 bg-white/5 p-3 text-xs text-[#CFE4DE]">
                <summary className="cursor-pointer font-semibold text-white">
                  Hands-free setup (advanced)
                </summary>
                <div className="mt-3">
                  <HandsFreeSetupContent hideHeader />
                </div>
              </details>
            </section>

            {/* Card 2: Quick setups */}
            <section className="rounded-2xl border border-border bg-white p-6">
              <div className="flex items-center gap-3">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#DDF3EC]">
                  <Sparkles className="size-6 text-[#0B5F58]" />
                </span>
                <div>
                  <h3 className="font-serif text-2xl font-semibold text-foreground">
                    Quick setups
                  </h3>
                  <p className="text-sm text-[#4A5A55]">
                    Pick what is hard for you. One tap turns on a set of helpful settings.
                  </p>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap gap-3">
                {PROFILES.map((p) => {
                  const Icon = p.icon;
                  const active = activePreset === p.value;
                  return (
                    <button
                      key={p.value}
                      type="button"
                      onClick={() => applyPreset(active ? "custom" : p.value)}
                      aria-pressed={active}
                      className={`flex min-h-[132px] flex-1 basis-[200px] flex-col gap-2 rounded-2xl border-2 p-4 text-left ${
                        active ? "border-[#0F766E] bg-[#DDF3EC]" : "border-[#CDBFA6] bg-[#FAF6EE]"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <Icon className="size-7 text-[#0B5F58]" />
                        <span
                          className={`rounded-full px-3 py-1 text-xs font-bold ${active ? "bg-[#0F766E] text-white" : "bg-[#F1EADB] text-[#3F4F4A] border border-[#CDBFA6]"}`}
                        >
                          {active ? "On" : "Off"}
                        </span>
                      </div>
                      <b className="text-base font-semibold text-foreground">{p.label}</b>
                      <span className="text-sm text-[#3F4F4A]">{p.hint}</span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-3 text-sm text-[#3F4F4A]">
                You can pick more than one. You can still change every setting below.
              </p>
            </section>

            {/* Card 3: Text */}
            <section className="rounded-2xl border border-border bg-white p-6">
              <div className="flex items-center gap-3">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#DDF3EC]">
                  <Type className="size-6 text-[#0B5F58]" />
                </span>
                <div>
                  <h3 className="font-serif text-2xl font-semibold text-foreground">Text</h3>
                  <p className="text-sm text-[#4A5A55]">Make words easier to read</p>
                </div>
              </div>
              <div className="mt-4 space-y-4">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#4A5A55] mb-2">
                    Text size
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {SIZES.map((s) => {
                      const active = fontSize === s.value;
                      return (
                        <button
                          key={s.value}
                          type="button"
                          onClick={() => setFontSize(s.value)}
                          aria-pressed={active}
                          className={`flex min-h-[92px] flex-1 items-center justify-center gap-2 rounded-2xl border px-3 ${
                            active
                              ? "border-[#0F766E] bg-[#DDF3EC]"
                              : "border-[#CDBFA6] bg-[#FAF6EE]"
                          }`}
                        >
                          {active && <Check className="size-4 text-[#0F766E]" />}
                          <div className="text-center">
                            <b
                              className="font-serif block"
                              style={{
                                fontSize:
                                  s.value === "x-large" ? 36 : s.value === "large" ? 28 : 20,
                              }}
                            >
                              Aa
                            </b>
                            <span className="text-sm font-semibold">{s.label}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#4A5A55] mb-2">
                    Space between lines
                  </p>
                  <Segmented
                    label="Space between lines"
                    options={LINE_SPACINGS}
                    value={lineSpacing}
                    onChange={setLineSpacing}
                  />
                </div>
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#4A5A55] mb-2">
                    Font
                  </p>
                  <ToggleRow
                    icon={BookOpen}
                    label="Easy-to-read font"
                    hint="Rounder letters with wider spacing."
                    active={dyslexiaFont}
                    onClick={() => setDyslexiaFont(!dyslexiaFont)}
                  />
                </div>
                <div className="rounded-xl border border-dashed border-[#CDBFA6] bg-[#FAF6EE] p-3">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#4A5A55]">
                    Preview
                  </div>
                  <div className="mt-1 text-lg font-semibold leading-relaxed text-foreground">
                    Captioned meetings: Met
                  </div>
                </div>
                <ToggleRow
                  icon={Focus}
                  label="Distraction-free"
                  hint="Hide decorative elements and simplify visual layout."
                  active={reducedDistraction}
                  onClick={() => setReducedDistraction(!reducedDistraction)}
                />
              </div>
            </section>

            {/* Card 4: Colours and contrast */}
            <section className="rounded-2xl border border-border bg-white p-6">
              <div className="flex items-center gap-3">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#DDF3EC]">
                  <Contrast className="size-6 text-[#0B5F58]" />
                </span>
                <div>
                  <h3 className="font-serif text-2xl font-semibold text-foreground">
                    Colours and contrast
                  </h3>
                  <p className="text-sm text-[#4A5A55]">Make things easier to tell apart</p>
                </div>
              </div>
              <div className="mt-4 space-y-4">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#4A5A55] mb-2">
                    Contrast
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setHighContrast(false)}
                      aria-pressed={!highContrast}
                      className={`flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-2xl border px-3 font-semibold ${!highContrast ? "border-[#0F766E] bg-[#DDF3EC]" : "border-[#CDBFA6] bg-[#FAF6EE]"}`}
                    >
                      {!highContrast && <Check className="size-4 text-[#0F766E]" />} Standard
                    </button>
                    <button
                      type="button"
                      onClick={() => setHighContrast(true)}
                      aria-pressed={highContrast}
                      className={`flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-2xl border px-3 font-semibold ${highContrast ? "border-[#0F766E] bg-[#DDF3EC]" : "border-[#CDBFA6] bg-[#FAF6EE]"}`}
                    >
                      {highContrast && <Check className="size-4 text-[#0F766E]" />} High
                    </button>
                  </div>
                </div>
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#4A5A55] mb-2">
                    Colours
                  </p>
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setHighContrast(false);
                        setTheme("light");
                      }}
                      aria-pressed={theme === "light" && !highContrast}
                      className={`flex flex-1 basis-[120px] flex-col gap-2 rounded-2xl border-2 p-3 ${theme === "light" && !highContrast ? "border-[#0F766E]" : "border-[#CDBFA6]"}`}
                    >
                      <span className="block h-16 rounded-xl bg-[#FAF6EE] p-2.5">
                        <i className="block h-2 w-3/5 rounded bg-[#14231F]" />
                        <i className="mt-2 block h-2 w-2/5 rounded bg-[#0F766E]" />
                      </span>
                      <b className="text-sm">Sand</b>
                      <span className="text-xs text-[#4A5A55]">Warm and light. The default.</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setHighContrast(false);
                        setTheme("dark");
                      }}
                      aria-pressed={theme === "dark" && !highContrast}
                      className={`flex flex-1 basis-[120px] flex-col gap-2 rounded-2xl border-2 p-3 ${theme === "dark" && !highContrast ? "border-[#0F766E]" : "border-[#CDBFA6]"}`}
                    >
                      <span className="block h-16 rounded-xl bg-[#0A2420] p-2.5">
                        <i className="block h-2 w-3/5 rounded bg-[#E8F3F0]" />
                        <i className="mt-2 block h-2 w-2/5 rounded bg-[#7DE0CF]" />
                      </span>
                      <b className="text-sm">Midnight</b>
                      <span className="text-xs text-[#4A5A55]">Dark. Less glare at night.</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setHighContrast(true)}
                      aria-pressed={highContrast}
                      className={`flex flex-1 basis-[120px] flex-col gap-2 rounded-2xl border-2 p-3 ${highContrast ? "border-[#0F766E]" : "border-[#CDBFA6]"}`}
                    >
                      <span className="block h-16 rounded-xl bg-black p-2.5">
                        <i className="block h-2 w-3/5 rounded bg-white" />
                        <i className="mt-2 block h-2 w-2/5 rounded bg-[#FFD400]" />
                      </span>
                      <b className="text-sm">High contrast</b>
                      <span className="text-xs text-[#4A5A55]">Strongest contrast.</span>
                    </button>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-3 rounded-2xl bg-[#FAF6EE] border border-[#E4DCCB] p-4">
                  <div>
                    <b className="text-base">Stop animations</b>
                    <div className="text-sm text-[#4A5A55]">
                      Turns off moving and fading effects.
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Switch
                      checked={motion === "reduced"}
                      onCheckedChange={(v) => setMotion(v ? "reduced" : "normal")}
                      aria-label="Stop animations"
                    />
                    <span className="text-sm font-semibold">
                      {motion === "reduced" ? "On" : "Off"}
                    </span>
                  </div>
                </div>
              </div>
            </section>

            {/* Card 5: Reading help */}
            <section className="rounded-2xl border border-border bg-white p-6">
              <div className="flex items-center gap-3">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#DDF3EC]">
                  <ScanLine className="size-6 text-[#0B5F58]" />
                </span>
                <div>
                  <h3 className="font-serif text-2xl font-semibold text-foreground">
                    Reading help
                  </h3>
                  <p className="text-sm text-[#4A5A55]">Keep your place and follow the words</p>
                </div>
              </div>
              <div className="mt-4 space-y-3">
                <ToggleRow
                  icon={ScanLine}
                  label="Reading ruler"
                  hint="A highlighted line that follows your pointer so you keep your place."
                  active={readingRuler}
                  onClick={() => setReadingRuler(!readingRuler)}
                />
                <ToggleRow
                  icon={Volume2}
                  label="Live subtitles"
                  hint="Shows captions on audio and video."
                  active={liveCaptions}
                  onClick={() => setLiveCaptions(!liveCaptions)}
                />
              </div>
            </section>

            {/* Card 6: Sound and speech */}
            <section className="rounded-2xl border border-border bg-white p-6">
              <div className="flex items-center gap-3">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#DDF3EC]">
                  <AudioLines className="size-6 text-[#0B5F58]" />
                </span>
                <div>
                  <h3 className="font-serif text-2xl font-semibold text-foreground">
                    Sound and speech
                  </h3>
                  <p className="text-sm text-[#4A5A55]">Read pages aloud and control speed</p>
                </div>
              </div>
              <div className="mt-4 space-y-4">
                <ToggleRow
                  icon={Volume2}
                  label={tts.state !== "idle" ? "Stop reading" : "Read this page aloud"}
                  hint="Reads the job or page you are on. You can pause any time."
                  active={tts.state !== "idle"}
                  onClick={tts.state !== "idle" ? tts.stop : readPage}
                />
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#4A5A55] mb-2">
                    Speaking speed
                  </p>
                  <Segmented
                    label="Speaking speed"
                    options={SPEEDS.map((r) => ({
                      value: String(r),
                      label: r === 0.8 ? "Slow" : r === 1.25 ? "Fast" : "Normal",
                    }))}
                    value={String(ttsRate)}
                    onChange={(v) => setTtsRate(Number(v) as (typeof SPEEDS)[number])}
                  />
                </div>
              </div>
            </section>

            {/* Card 7: Face sign-in on this device */}
            <FaceSignInSettings />
          </div>
        </div>

        <div className="shrink-0 border-t border-border bg-white px-4 py-3 sm:px-5">
          {resetMsg && <p className="mb-2 text-xs text-muted-foreground">{resetMsg}</p>}
          <div className="flex gap-3">
            <button
              type="button"
              onClick={resetDefaults}
              className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-full border border-[#CDBFA6] bg-white px-4 text-sm font-semibold text-foreground"
            >
              <RotateCcw className="size-4" /> Reset to default
            </button>
            <SheetClose asChild>
              <button
                type="button"
                className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-full bg-[#0F766E] px-4 text-sm font-semibold text-white"
              >
                Done
              </button>
            </SheetClose>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

export function AccessibilityToolbar() {
  return null;
}
