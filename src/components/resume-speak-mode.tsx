import { useEffect, useRef, useState } from "react";
import { Mic, MicOff, Square } from "lucide-react";
import type { ResumeQuestion } from "@/lib/resume-questions";
import { SPEECH_PRIVACY_NOTE, parseResumeVoiceCommand } from "@/lib/resume-voice";
import { speakJarvis, stopJarvis } from "@/lib/voice/jarvis-speech";

type Phase = "asking" | "listening" | "confirming" | "stopped";

type SpeechResultEvent = {
  resultIndex: number;
  results: ArrayLike<{
    isFinal: boolean;
    length: number;
    [index: number]: { transcript?: string } | undefined;
  }>;
};

type SpeechRecognitionInstance = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechResultEvent) => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

type RecognitionConstructor = new () => SpeechRecognitionInstance;

type WindowWithSpeech = {
  SpeechRecognition?: RecognitionConstructor;
  webkitSpeechRecognition?: RecognitionConstructor;
};

const SILENCE_LIMIT_MS = 60_000;
const READ_BACK_HINT = "Say yes to keep, again to redo, or skip.";

export type ResumeSpeakModeProps = {
  question: ResumeQuestion | null;
  questionNumber: number;
  total: number;
  onKeep: (answer: string) => void;
  onSkip: () => void;
  onBack: () => void;
  onSwitchToType: () => void;
  /** Tests can shorten the silence limit. */
  silenceMs?: number;
};

function recognitionSupported() {
  if (typeof window === "undefined") return false;
  const win = window as unknown as WindowWithSpeech;
  return Boolean(win.SpeechRecognition || win.webkitSpeechRecognition);
}

export function ResumeSpeakMode({
  question,
  questionNumber,
  total,
  onKeep,
  onSkip,
  onBack,
  onSwitchToType,
  silenceMs = SILENCE_LIMIT_MS,
}: ResumeSpeakModeProps) {
  const [supported, setSupported] = useState<boolean | null>(null);
  const [phase, setPhase] = useState<Phase>("asking");
  const [heard, setHeard] = useState<string | null>(null);
  const [stoppedNote, setStoppedNote] = useState("Listening stopped.");
  const [restartKey, setRestartKey] = useState(0);

  const onKeepRef = useRef(onKeep);
  const onSkipRef = useRef(onSkip);
  const onBackRef = useRef(onBack);
  const stopExternalRef = useRef<(note: string) => void>(() => {});

  useEffect(() => {
    onKeepRef.current = onKeep;
  }, [onKeep]);
  useEffect(() => {
    onSkipRef.current = onSkip;
  }, [onSkip]);
  useEffect(() => {
    onBackRef.current = onBack;
  }, [onBack]);

  useEffect(() => {
    setSupported(recognitionSupported());
  }, []);

  const questionKey = question?.key ?? null;
  const promptText = question?.prompt ?? "";

  useEffect(() => {
    if (!supported || !questionKey) return;
    const win = window as unknown as WindowWithSpeech;
    const SpeechRecognitionClass = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRecognitionClass) return;
    const RecognitionClass = SpeechRecognitionClass;

    let disposed = false;
    let rec: SpeechRecognitionInstance | null = null;
    let silenceTimer: ReturnType<typeof setTimeout> | null = null;
    let currentPhase: Phase = "asking";
    let currentAnswer: string | null = null;
    let speakToken = 0;

    function clearSilence() {
      if (silenceTimer) {
        clearTimeout(silenceTimer);
        silenceTimer = null;
      }
    }

    function stopRec() {
      if (!rec) return;
      const instance = rec;
      rec = null;
      instance.onend = null;
      instance.onresult = null;
      instance.onerror = null;
      try {
        instance.abort();
      } catch {
        // The browser may have already stopped listening.
      }
    }

    function setPhaseBoth(next: Phase) {
      currentPhase = next;
      setPhase(next);
    }

    function finish(note: string) {
      clearSilence();
      stopRec();
      speakToken += 1;
      stopJarvis();
      setStoppedNote(note);
      setPhaseBoth("stopped");
    }

    stopExternalRef.current = finish;

    function armSilence() {
      clearSilence();
      silenceTimer = setTimeout(() => {
        if (!disposed) finish("Stopped listening after 60 seconds of silence.");
      }, silenceMs);
    }

    function speak(text: string, after: () => void) {
      stopRec();
      clearSilence();
      const token = (speakToken += 1);
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        speakJarvis(text, {
          onEnd: () => {
            if (!disposed && token === speakToken) after();
          },
        });
      } else {
        setTimeout(() => {
          if (!disposed && token === speakToken) after();
        }, 50);
      }
    }

    function handleHeard(raw: string) {
      if (disposed) return;
      const text = raw.trim();
      if (!text) return;
      armSilence();
      const command = parseResumeVoiceCommand(text);

      if (currentPhase === "listening") {
        if (command === "stop") {
          finish("Listening stopped.");
          return;
        }
        if (command === "repeat") {
          askPrompt();
          return;
        }
        if (command === "skip") {
          setHeard(null);
          setPhaseBoth("asking");
          stopRec();
          onSkipRef.current();
          return;
        }
        if (command === "back") {
          setHeard(null);
          setPhaseBoth("asking");
          stopRec();
          onBackRef.current();
          return;
        }
        currentAnswer = text;
        setHeard(text);
        setPhaseBoth("confirming");
        speak(`I heard: ${text}. ${READ_BACK_HINT}`, () => {
          if (!disposed && currentPhase === "confirming") {
            startListening();
            armSilence();
          }
        });
        return;
      }

      if (currentPhase !== "confirming") return;

      if (command === "stop") {
        finish("Listening stopped.");
        return;
      }
      if (command === "yes") {
        const kept = currentAnswer ?? "";
        currentAnswer = null;
        setPhaseBoth("asking");
        stopRec();
        onKeepRef.current(kept);
        return;
      }
      if (command === "again") {
        currentAnswer = null;
        setHeard(null);
        askPrompt();
        return;
      }
      if (command === "skip") {
        currentAnswer = null;
        setHeard(null);
        setPhaseBoth("asking");
        stopRec();
        onSkipRef.current();
        return;
      }
      if (command === "back") {
        currentAnswer = null;
        setHeard(null);
        setPhaseBoth("asking");
        stopRec();
        onBackRef.current();
        return;
      }
      if (command === "repeat") {
        speak(`I heard: ${currentAnswer ?? ""}. ${READ_BACK_HINT}`, () => {
          if (!disposed && currentPhase === "confirming") {
            startListening();
            armSilence();
          }
        });
        return;
      }
      // Unknown words during read-back: ask again, never guess.
      speak(`I heard: ${currentAnswer ?? ""}. ${READ_BACK_HINT}`, () => {
        if (!disposed && currentPhase === "confirming") {
          startListening();
          armSilence();
        }
      });
    }

    function startListening() {
      if (disposed) return;
      stopRec();
      const instance = new RecognitionClass();
      rec = instance;
      instance.lang = "en-IN";
      instance.continuous = true;
      instance.interimResults = true;
      instance.maxAlternatives = 1;
      instance.onresult = (event) => {
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          if (result?.isFinal) {
            const text = (result[0]?.transcript || "").trim();
            if (text) handleHeard(text);
          }
        }
      };
      instance.onerror = (event) => {
        if (event?.error === "not-allowed" || event?.error === "service-not-allowed") {
          finish("Microphone access is blocked. Allow the microphone, or use Type mode.");
        }
      };
      instance.onend = () => {
        // Some browsers end continuous listening. Re-open it while it should be on.
        if (
          !disposed &&
          rec === instance &&
          (currentPhase === "listening" || currentPhase === "confirming")
        ) {
          try {
            instance.start();
          } catch {
            // Already started.
          }
        }
      };
      try {
        instance.start();
      } catch {
        // Start can throw when the engine is still closing.
      }
    }

    function askPrompt() {
      if (disposed) return;
      clearSilence();
      stopRec();
      setHeard(null);
      setStoppedNote("Listening stopped.");
      setPhaseBoth("asking");
      speak(promptText, () => {
        if (disposed || currentPhase !== "asking") return;
        setPhaseBoth("listening");
        startListening();
        armSilence();
      });
    }

    askPrompt();

    return () => {
      disposed = true;
      clearSilence();
      stopRec();
      speakToken += 1;
      stopJarvis();
      stopExternalRef.current = () => {};
    };
  }, [supported, questionKey, promptText, restartKey, silenceMs]);

  const statusLine = !question
    ? "All questions asked."
    : phase === "asking"
      ? "Janvi is asking"
      : phase === "listening"
        ? "Listening"
        : phase === "confirming"
          ? `I heard: ${heard ?? ""}.`
          : stoppedNote;

  const micOn =
    Boolean(question) && (phase === "listening" || phase === "confirming") && supported === true;

  return (
    <section
      aria-label="Speak it: Listening panel"
      data-speak-panel="true"
      className="rounded-[28px] border border-brand/30 bg-card p-5 shadow-sm sm:p-6"
    >
      <div className="flex items-start gap-3">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-brand text-brand-foreground">
          <Mic className="size-6" aria-hidden="true" />
        </span>
        <div>
          {question && (
            <p className="text-xs font-semibold uppercase tracking-wider text-brand">
              Speak it · {questionNumber} of {total}
            </p>
          )}
          <h2 className="font-display text-2xl font-semibold">Listening</h2>
        </div>
      </div>

      {question && (
        <p data-speak-prompt="true" className="mt-4 text-base font-medium text-foreground">
          {question.prompt}
        </p>
      )}

      {!question ? (
        <div className="mt-4">
          <p className="text-sm text-muted-foreground">
            Your answers are saved in the builder. Switch to Type mode to review and save your
            resume.
          </p>
          <button
            type="button"
            onClick={onSwitchToType}
            className="mt-3 inline-flex min-h-12 items-center justify-center rounded-2xl bg-primary px-5 text-sm font-semibold text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Switch to Type
          </button>
        </div>
      ) : supported === false ? (
        <div
          className="mt-4 rounded-2xl border border-border bg-background p-4"
          data-speak-unsupported="true"
        >
          <p className="text-base font-medium">
            Speech recognition is not available in this browser.
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            Type mode works the same way and keeps all your answers.
          </p>
          <button
            type="button"
            onClick={onSwitchToType}
            className="mt-3 inline-flex min-h-12 items-center justify-center rounded-2xl bg-primary px-5 text-sm font-semibold text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Switch to Type
          </button>
        </div>
      ) : (
        <>
          <div className="mt-4 rounded-2xl border border-border bg-background p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Status
            </p>
            <p
              role="status"
              aria-live="polite"
              data-speak-status="true"
              className="mt-1 text-base font-medium text-foreground"
            >
              {statusLine}
            </p>
            {micOn && (
              <p className="mt-1 text-sm font-semibold text-brand" data-mic-on="true">
                Microphone is on
              </p>
            )}
            {phase === "confirming" && heard && (
              <p className="mt-2 text-sm text-muted-foreground">
                Say “yes” to keep, “again” to redo, or “skip”. You can also say “back”, “repeat”, or
                “stop listening”.
              </p>
            )}
          </div>

          {supported === null ? (
            <p className="mt-3 text-sm text-muted-foreground">Checking microphone support…</p>
          ) : phase === "stopped" ? (
            <button
              type="button"
              onClick={() => setRestartKey((key) => key + 1)}
              className="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary px-5 text-base font-semibold text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Mic className="size-5" aria-hidden="true" /> Start listening
            </button>
          ) : (
            <button
              type="button"
              onClick={() => stopExternalRef.current?.("Listening stopped.")}
              className="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border-2 border-destructive/60 bg-background px-5 text-base font-semibold text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Square className="size-5" aria-hidden="true" /> Stop listening
            </button>
          )}

          <p className="mt-3 flex items-start gap-2 text-xs text-muted-foreground">
            <MicOff className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {SPEECH_PRIVACY_NOTE}
          </p>
        </>
      )}
    </section>
  );
}
