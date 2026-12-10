import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import type { VoiceNavConfig, VoiceNavStatus, VoiceCommand } from "./types";
import type { FontSize } from "@/lib/app-state";
import { parseVoiceCommand, stripWakeWord } from "./command-parser";
import { matchBestAlternative } from "./fuzzy-commands";
import { runHandsFreeAction } from "@/lib/hands-free/actions";
import { playJarvisChime, speakJarvis, stopJarvis } from "./jarvis-speech";
import { ACCESSIBILITY_OPEN_EVENT } from "./events";
import {
  buildJobSearchQuery,
  cleanAnswer,
  describeChoices,
  isAffirmative,
  isCancelPhrase,
  isConsequentialLabel,
  isNegative,
  isRepeatPhrase,
  isSkipPhrase,
  looksLikeQuestion,
  matchLocation,
} from "./conversation";
import {
  renderNumberedBadgesOverlay,
  removeNumberedBadgesOverlay,
  executeClickNumber,
  executeClickText,
  executeClickLabel,
  executeFieldValue,
  executeSelectJobCard,
  executeScroll,
  executeSearchQuery,
  executeTypeText,
  executeClearInput,
  readMainPageContent,
} from "./dom-actions";

type SpeechRecognitionInstance = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  onresult: (e: SpeechRecognitionResultEvent) => void;
  onend: () => void;
  onerror: (e: SpeechRecognitionErrorEvent) => void;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

type SpeechRecognitionAlternative = { transcript: string };

type SpeechRecognitionResultEvent = {
  resultIndex: number;
  results: ArrayLike<{
    length: number;
    [index: number]: SpeechRecognitionAlternative;
    isFinal: boolean;
  }>;
};

type SpeechRecognitionErrorEvent = { error: string };

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

type WindowWithSpeech = {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
};

export type UseJarvisVoiceOptions = {
  config: VoiceNavConfig;
  onConfigChange?: (updater: (prev: VoiceNavConfig) => VoiceNavConfig) => void;
  onHelp?: () => void;
  appActions: {
    highContrast: boolean;
    setHighContrast: (v: boolean) => void;
    dyslexiaFont: boolean;
    setDyslexiaFont: (v: boolean) => void;
    readingRuler: boolean;
    setReadingRuler: (v: boolean) => void;
    liveCaptions: boolean;
    setLiveCaptions: (v: boolean) => void;
    reducedDistraction: boolean;
    setReducedDistraction: (v: boolean) => void;
    fontSize: string;
    setFontSize: (v: FontSize) => void;
    theme: "dark" | "light";
    setTheme: (t: "dark" | "light") => void;
    toggleTheme: () => void;
    setCaptionText: (t: string) => void;
    eyeTrackingEnabled: boolean;
    gesturesEnabled: boolean;
  };
};

/**
 * One pending step of the spoken conversation. The hook asks one question at a
 * time and keeps the next step in this object.
 */
type Interaction =
  | { kind: "none" }
  | { kind: "job_title" }
  | { kind: "job_location"; title: string; attempts: number }
  | { kind: "confirm"; summary: string; run: () => void }
  | { kind: "choice"; labels: string[] }
  | { kind: "field_value"; label: string };

export function useJarvisVoice({
  config,
  onConfigChange,
  onHelp,
  appActions,
}: UseJarvisVoiceOptions) {
  const [status, setStatus] = useState<VoiceNavStatus>("idle");
  const [isSleeping, setIsSleeping] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState("");
  const [lastCommand, setLastCommand] = useState<VoiceCommand | null>(null);
  const [lastActionFeedback, setLastActionFeedback] = useState<string>("");
  const [announcement, setAnnouncement] = useState("");
  const [showBadgesLocal, setShowBadgesLocal] = useState(config.showNumberedBadges);
  const [prompt, setPrompt] = useState<string | null>(null);
  const [restartToken, setRestartToken] = useState(0);
  /** The user can hide the live words for privacy on a shared screen. */
  const [showLiveTranscript, setShowLiveTranscript] = useState(true);
  /** Short, copyable record of what the microphone heard and what it matched. */
  const [voiceLog, setVoiceLog] = useState<string[]>([]);

  const navigate = useNavigate();
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const shouldListenRef = useRef(config.enabled);
  const isSleepingRef = useRef(isSleeping);
  const configRef = useRef(config);
  const appActionsRef = useRef(appActions);
  const interactionRef = useRef<Interaction>({ kind: "none" });
  const promptRef = useRef<string | null>(null);
  const lastFeedbackRef = useRef("");
  const dedupeRef = useRef<{ text: string; at: number }>({ text: "", at: 0 });
  // After the user says "Hey Janvi", accept a short sequence of follow-up
  // commands. Each accepted command refreshes the window for hands-free use.
  const commandWindowUntilRef = useRef(0);
  const voiceLogRef = useRef<string[]>([]);
  const micReadyRef = useRef(false);

  /** Keeps the last 50 speech events so the user can copy them for support. */
  const logVoice = useCallback((message: string) => {
    const stamp = new Date().toLocaleTimeString();
    voiceLogRef.current = [...voiceLogRef.current.slice(-49), `${stamp}  ${message}`];
    setVoiceLog(voiceLogRef.current);
  }, []);

  // Sync refs
  useEffect(() => {
    shouldListenRef.current = config.enabled;
    configRef.current = config;
    setShowBadgesLocal(config.showNumberedBadges);
  }, [config]);

  useEffect(() => {
    isSleepingRef.current = isSleeping;
  }, [isSleeping]);

  useEffect(() => {
    appActionsRef.current = appActions;
  }, [appActions]);

  const rememberFeedback = useCallback((text: string) => {
    lastFeedbackRef.current = text;
    setLastActionFeedback(text);
    setAnnouncement(text);
    appActionsRef.current.setCaptionText(`JANVI: "${text}"`);
  }, []);

  /** Speaks a reply and shows the same words on screen. */
  const respond = useCallback(
    (speech: string, feedbackText?: string) => {
      rememberFeedback(feedbackText || speech);
      const conf = configRef.current;
      if (conf.soundEffects) playJarvisChime("confirm");
      if (conf.speechFeedback) speakJarvis(speech, { rate: conf.ttsRate, lang: conf.lang });
    },
    [rememberFeedback],
  );

  const clearInteraction = useCallback(() => {
    interactionRef.current = { kind: "none" };
    promptRef.current = null;
    setPrompt(null);
  }, []);

  /** Asks one question and remembers what the next answer means. */
  const ask = useCallback(
    (text: string, interaction: Interaction) => {
      interactionRef.current = interaction;
      promptRef.current = text;
      setPrompt(text);
      rememberFeedback(text);
      const conf = configRef.current;
      if (conf.speechFeedback) speakJarvis(text, { rate: conf.ttsRate, lang: conf.lang });
    },
    [rememberFeedback],
  );

  const cancelInteraction = useCallback(() => {
    const hadPrompt = interactionRef.current.kind !== "none";
    clearInteraction();
    respond(
      hadPrompt ? "Cancelled. Nothing was changed." : "There is nothing to cancel.",
      hadPrompt ? "Cancelled" : "Nothing to cancel",
    );
  }, [clearInteraction, respond]);

  const repeatPrompt = useCallback(() => {
    const text = promptRef.current || lastFeedbackRef.current;
    if (!text) return;
    setAnnouncement(text);
    const conf = configRef.current;
    if (conf.speechFeedback) speakJarvis(text, { rate: conf.ttsRate, lang: conf.lang });
  }, []);

  /** Runs a named control, but asks first when the action is consequential. */
  const runOrConfirm = useCallback(
    (label: string, run: () => void) => {
      if (!isConsequentialLabel(label)) {
        run();
        return;
      }
      ask(`Do you want to ${label}? Say yes to confirm, or cancel.`, {
        kind: "confirm",
        summary: label,
        run: () => {
          clearInteraction();
          run();
        },
      });
    },
    [ask, clearInteraction],
  );

  const finishJobSearch = useCallback(
    (title: string, location: string) => {
      const query = buildJobSearchQuery({ title, location });
      clearInteraction();
      navigate({ to: "/jobs", search: { q: query }, replace: true } as never);
      respond(
        location
          ? `Searching for ${title} near ${location}. Say "open the first job" or "show numbers".`
          : `Searching for ${title}. Say "open the first job" or "show numbers".`,
        location ? `Searching ${title} in ${location}` : `Searching ${title}`,
      );
    },
    [clearInteraction, navigate, respond],
  );

  // Execute a recognized voice command
  const executeCommand = useCallback(
    (command: VoiceCommand) => {
      setLastCommand(command);
      const conf = configRef.current;
      const actions = appActionsRef.current;

      switch (command.type) {
        // --- Navigation ---
        case "nav_jobs": {
          const spokenQuery = typeof command.payload === "string" ? command.payload.trim() : "";
          navigate({ to: "/jobs", search: { q: spokenQuery } } as never);
          if (spokenQuery) {
            respond(`Searching jobs for ${spokenQuery}.`, `Searching "${spokenQuery}"`);
          } else {
            ask("Job search is open. What job title are you looking for?", { kind: "job_title" });
          }
          break;
        }

        case "nav_dashboard":
          respond("Opening your dashboard.", "Navigated to Dashboard");
          navigate({ to: "/dashboard" as never });
          break;

        case "nav_profile":
          respond("Opening your profile.", "Navigated to Profile");
          navigate({ to: "/profile" as never });
          break;

        case "nav_applications":
          respond("Opening your submitted applications.", "Navigated to Applications");
          navigate({ to: "/applications" as never });
          break;

        case "nav_resume_match":
          respond("Opening resume matching engine.", "Navigated to Resume Match");
          navigate({ to: "/resume-match" as never });
          break;

        case "nav_employer":
          respond("Opening employer portal.", "Navigated to Employer Portal");
          navigate({ to: "/employer" as never });
          break;

        case "nav_privacy":
          respond("Opening privacy and India rights guide.", "Navigated to Privacy & Rights");
          navigate({ to: "/privacy" as never });
          break;

        case "nav_accessibility": {
          if (typeof window === "undefined") {
            respond("Accessibility settings are not available on this page.");
            break;
          }
          window.dispatchEvent(new CustomEvent(ACCESSIBILITY_OPEN_EVENT));
          respond(
            "Opening accessibility settings. You can say high contrast, bigger text, or dark mode.",
            "Opened Accessibility Settings",
          );
          break;
        }

        case "nav_home":
          respond("Returning to home page.", "Navigated to Home");
          navigate({ to: "/" as never });
          break;

        case "nav_back": {
          const result = runHandsFreeAction("back", "voice");
          rememberFeedback(result.message);
          break;
        }

        case "nav_forward":
          respond("Going forward.", "Navigated Forward");
          if (typeof window !== "undefined") window.history.forward();
          break;

        case "nav_reload":
          respond("Reloading page.", "Reloaded Page");
          if (typeof window !== "undefined") window.location.reload();
          break;

        // --- Scrolling ---
        case "scroll_down":
          executeScroll("down");
          respond("Scrolling down.");
          break;

        case "scroll_up":
          executeScroll("up");
          respond("Scrolling up.");
          break;

        case "scroll_top":
          executeScroll("top");
          respond("Scrolled to top.");
          break;

        case "scroll_bottom":
          executeScroll("bottom");
          respond("Scrolled to bottom.");
          break;

        // --- Click by Number ---
        case "click_number": {
          const num = typeof command.payload === "number" ? command.payload : 0;
          const preview = executeClickNumber(num, { dryRun: true });
          if (!preview.success) {
            respond(
              `Could not find clickable number ${num}. Say show numbers to view the targets.`,
              `Number ${num} not found`,
            );
            break;
          }
          const label = preview.label || "that control";
          runOrConfirm(label, () => {
            executeClickNumber(num);
            respond(`Selected item ${num}: ${label}.`, `Selected [${num}] ${label}`);
          });
          break;
        }

        // --- Click by accessible name ---
        case "click_text": {
          const query = typeof command.payload === "string" ? command.payload : "";
          const preview = executeClickText(query, { dryRun: true });

          if (preview.ambiguous && preview.alternatives?.length) {
            ask(
              `I found more than one control: ${describeChoices(preview.alternatives)}. Which one?`,
              { kind: "choice", labels: preview.alternatives },
            );
            break;
          }

          if (preview.success && preview.label) {
            const label = preview.label;
            if (preview.field === "text") {
              // A named field: ask for its value instead of clicking it and leaving it empty.
              executeClickLabel(label);
              ask(`What should I enter in ${label}?`, { kind: "field_value", label });
              break;
            }
            runOrConfirm(label, () => {
              executeClickLabel(label);
              respond(`Selected ${label}.`, `Selected "${label}"`);
            });
            break;
          }

          respond(
            `I could not find "${query}" on this page. Say show numbers to pick it, or say the name again.`,
            `"${query}" not found`,
          );
          break;
        }

        // --- Shared hands-free job task ---
        case "next_job":
        case "previous_job": {
          const result = runHandsFreeAction(
            command.type === "next_job" ? "next_job" : "previous_job",
            "voice",
          );
          rememberFeedback(result.message);
          break;
        }

        case "open_job": {
          const result = runHandsFreeAction("open_job", "voice");
          rememberFeedback(result.message);
          if (!result.ok) respond("Say open jobs first, then open job.");
          break;
        }

        case "read_passport": {
          const result = runHandsFreeAction("read_passport", "voice");
          rememberFeedback(result.message);
          break;
        }

        // --- Select a result card by spoken ordinal ---
        case "select_job": {
          const position = typeof command.payload === "number" ? command.payload : 0;
          const result = executeSelectJobCard(position);
          if (result.success) {
            respond(`Opening job ${position}.`, `Opened job ${position}: ${result.label || ""}`);
          } else {
            respond(
              `I could not find job ${position} on this page. Open Jobs first, then try again.`,
              `Job ${position} not found`,
            );
          }
          break;
        }

        // --- Number Badges Overlay ---
        case "show_numbers":
          setShowBadgesLocal(true);
          onConfigChange?.((prev) => ({ ...prev, showNumberedBadges: true }));
          renderNumberedBadgesOverlay();
          respond(
            "Showing numbered click targets. Say click followed by any number.",
            "Numbered Badges Displayed",
          );
          break;

        case "hide_numbers":
          setShowBadgesLocal(false);
          onConfigChange?.((prev) => ({ ...prev, showNumberedBadges: false }));
          removeNumberedBadgesOverlay();
          respond("Numbered targets hidden.", "Numbered Badges Hidden");
          break;

        // --- Search & Input ---
        case "search_query": {
          const q = typeof command.payload === "string" ? command.payload : "";
          const ok = executeSearchQuery(q);
          if (ok) {
            respond(`Searching for ${q}.`, `Searched for "${q}"`);
          } else {
            respond(`Searching jobs for ${q}.`, `Searched for "${q}"`);
            navigate({ to: "/jobs", search: { q } } as never);
          }
          break;
        }

        case "type_text": {
          const text = typeof command.payload === "string" ? command.payload : "";
          const typed = executeTypeText(text);
          if (typed) {
            respond(`Typed ${text}.`, `Typed "${text}"`);
          } else {
            respond("No field is focused. Say select, then the field name, or click it first.");
          }
          break;
        }

        case "clear_input":
          executeClearInput();
          respond("Input cleared.");
          break;

        case "submit_form": {
          if (typeof document === "undefined") break;
          const active = document.activeElement;
          const form = active?.closest("form") || document.querySelector("form");
          if (!form) {
            respond("I cannot find a form on this page.");
            break;
          }
          const formName =
            form.getAttribute("aria-label") || form.getAttribute("name") || "this form";
          ask(`This will submit ${formName}. Say yes to confirm, or cancel.`, {
            kind: "confirm",
            summary: "submit the form",
            run: () => {
              clearInteraction();
              form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
              respond("Form submitted.", "Form Submitted");
            },
          });
          break;
        }

        // --- Accessibility Controls ---
        case "toggle_contrast": {
          const next = !actions.highContrast;
          actions.setHighContrast(next);
          respond(next ? "High contrast mode activated." : "Standard contrast restored.");
          break;
        }

        case "toggle_dyslexia": {
          const next = !actions.dyslexiaFont;
          actions.setDyslexiaFont(next);
          respond(next ? "Dyslexia-friendly font enabled." : "Standard typography restored.");
          break;
        }

        case "toggle_ruler": {
          const next = !actions.readingRuler;
          actions.setReadingRuler(next);
          respond(next ? "Reading ruler enabled." : "Reading ruler disabled.");
          break;
        }

        case "toggle_captions": {
          const next = !actions.liveCaptions;
          actions.setLiveCaptions(next);
          respond(next ? "Live captions enabled." : "Live captions disabled.");
          break;
        }

        case "toggle_distraction": {
          const next = !actions.reducedDistraction;
          actions.setReducedDistraction(next);
          respond(next ? "Distraction-free focus mode enabled." : "Standard view restored.");
          break;
        }

        case "font_increase": {
          const next =
            actions.fontSize === "small"
              ? "medium"
              : actions.fontSize === "medium"
                ? "large"
                : "x-large";
          actions.setFontSize(next);
          respond(`Font size increased to ${next}.`);
          break;
        }

        case "font_decrease": {
          const next =
            actions.fontSize === "x-large"
              ? "large"
              : actions.fontSize === "large"
                ? "medium"
                : "small";
          actions.setFontSize(next);
          respond(`Font size decreased to ${next}.`);
          break;
        }

        case "font_reset":
          actions.setFontSize("medium");
          respond("Font size reset to normal.");
          break;

        case "toggle_theme": {
          if (command.payload === "light") {
            actions.setTheme("light");
            respond("Light theme enabled.");
            break;
          }
          if (command.payload === "dark") {
            actions.setTheme("dark");
            respond("Dark theme enabled.");
            break;
          }
          const wasVisualDark =
            actions.theme === "dark" ||
            actions.highContrast ||
            (typeof document !== "undefined" &&
              (document.documentElement.classList.contains("dark") ||
                document.documentElement.classList.contains("hc")));
          actions.toggleTheme();
          respond(wasVisualDark ? "Light theme enabled." : "Dark theme enabled.");
          break;
        }

        // --- Reading Aloud ---
        case "read_page": {
          const content = readMainPageContent();
          if (content) {
            respond("Reading main page content aloud.", "Reading Content Aloud");
            speakJarvis(content, { rate: conf.ttsRate, lang: conf.lang });
          } else {
            respond("No readable text found on this page.");
          }
          break;
        }

        case "stop_speech":
          stopJarvis();
          respond("Speech stopped.", "Speech Stopped");
          break;

        // --- Conversation control ---
        case "repeat":
          repeatPrompt();
          break;

        case "cancel":
          cancelInteraction();
          break;

        case "confirm":
          respond("There is nothing waiting for confirmation.", "Nothing to confirm");
          break;

        // --- System States ---
        case "sleep":
          clearInteraction();
          setIsSleeping(true);
          if (conf.soundEffects) playJarvisChime("sleep");
          respond(
            "Standby mode activated. Say 'Hey Janvi' or 'Wake up' to resume listening.",
            "Janvi in Standby",
          );
          break;

        case "wake":
          setIsSleeping(false);
          if (conf.soundEffects) playJarvisChime("wake");
          respond("Janvi online and ready. What can I do for you?", "Janvi Ready");
          break;

        case "help":
          respond(
            "You can say: open job search, open accessibility settings, select apply, show numbers, high contrast, or Janvi sleep. After a question, say repeat, cancel, or the answer.",
            "Command Options Available",
          );
          onHelp?.();
          break;

        case "disable":
          clearInteraction();
          if (onConfigChange) {
            onConfigChange((prev) => ({ ...prev, enabled: false }));
          }
          respond("Voice navigation deactivated. Goodbye.", "Voice Navigation Off");
          break;

        default:
          break;
      }
    },
    [
      navigate,
      onConfigChange,
      onHelp,
      ask,
      clearInteraction,
      rememberFeedback,
      repeatPrompt,
      respond,
      runOrConfirm,
      cancelInteraction,
    ],
  );

  /** Handles the answer to the current question. */
  const handleAnswer = useCallback(
    (answerText: string) => {
      const interaction = interactionRef.current;

      if (interaction.kind === "confirm") {
        if (isAffirmative(answerText)) {
          const summary = interaction.summary;
          clearInteraction();
          interaction.run();
          rememberFeedback(`Confirmed: ${summary}`);
          return;
        }
        if (isNegative(answerText)) {
          cancelInteraction();
          return;
        }
        // Anything else is not a yes. Never run the action on a guess.
        ask(`I did not catch a yes. Say yes to confirm, or cancel.`, interaction);
        return;
      }

      if (interaction.kind === "choice") {
        const spoken = answerText.toLowerCase().trim();
        const direct = executeClickLabel(answerText, { dryRun: true });
        const candidate =
          (direct.success ? direct.label : undefined) ||
          interaction.labels.find((label) => label.toLowerCase() === spoken) ||
          interaction.labels.find(
            (label) => label.toLowerCase().includes(spoken) || spoken.includes(label.toLowerCase()),
          );

        if (!candidate) {
          ask(
            `I did not catch that. The choices are ${describeChoices(interaction.labels)}. Which one?`,
            interaction,
          );
          return;
        }
        clearInteraction();
        runOrConfirm(candidate, () => {
          executeClickLabel(candidate);
          respond(`Selected ${candidate}.`, `Selected "${candidate}"`);
        });
        return;
      }

      if (interaction.kind === "field_value") {
        const value = answerText.trim();
        if (executeFieldValue(interaction.label, value)) {
          clearInteraction();
          respond(`Entered ${value} in ${interaction.label}.`, `Filled ${interaction.label}`);
        } else {
          clearInteraction();
          respond(`I could not find the ${interaction.label} field now.`);
        }
        return;
      }

      if (interaction.kind === "job_title") {
        const title = cleanAnswer(answerText);
        // "software engineer in Pune" answers both questions at once.
        const split = title.match(/^(.+?)\s+in\s+(.+)$/);
        if (split?.[1] && split[2]) {
          const location = matchLocation(split[2]);
          if (location) {
            finishJobSearch(cleanAnswer(split[1]), location);
            return;
          }
        }
        if (!title) {
          ask("I did not catch a job title. Please say the role, for example data analyst.", {
            kind: "job_title",
          });
          return;
        }
        ask(`Which city for ${title}? You can say remote, or skip.`, {
          kind: "job_location",
          title,
          attempts: 0,
        });
        return;
      }

      if (interaction.kind === "job_location") {
        if (isSkipPhrase(answerText)) {
          finishJobSearch(interaction.title, "");
          return;
        }
        const location = matchLocation(answerText);
        if (location) {
          finishJobSearch(interaction.title, location);
          return;
        }
        if (interaction.attempts === 0) {
          ask("I did not catch a city. Say a city like Pune or Mumbai, say remote, or say skip.", {
            ...interaction,
            attempts: 1,
          });
          return;
        }
        finishJobSearch(interaction.title, "");
        return;
      }

      clearInteraction();
    },
    [
      ask,
      cancelInteraction,
      clearInteraction,
      finishJobSearch,
      rememberFeedback,
      respond,
      runOrConfirm,
    ],
  );

  /** One final transcript, from speech to action. */
  const handleFinal = useCallback(
    (rawTranscript: string) => {
      const heard = rawTranscript.trim();
      if (!heard) return;

      const { hasWakeWord, cleanText } = stripWakeWord(heard);
      const spoken = cleanText.trim();
      if (!spoken) {
        if (hasWakeWord) {
          respond("I am listening. Say open job search, or help.", "Janvi Ready");
        }
        return;
      }

      // Recognition often sends the same final result twice. Ignore the copy.
      const now = Date.now();
      if (dedupeRef.current.text === spoken.toLowerCase() && now - dedupeRef.current.at < 1200) {
        return;
      }
      dedupeRef.current = { text: spoken.toLowerCase(), at: now };

      setLiveTranscript(heard);
      const interaction = interactionRef.current;

      // Repeat and cancel work at any time, so the user is never stuck.
      if (isCancelPhrase(spoken) && (interaction.kind !== "none" || hasWakeWord)) {
        cancelInteraction();
        if (isSleepingRef.current) setIsSleeping(false);
        return;
      }
      if (isRepeatPhrase(spoken) && (interaction.kind !== "none" || hasWakeWord)) {
        repeatPrompt();
        return;
      }

      if (interaction.kind === "confirm" || interaction.kind === "choice") {
        handleAnswer(spoken);
        return;
      }

      if (
        interaction.kind === "job_title" ||
        interaction.kind === "job_location" ||
        interaction.kind === "field_value"
      ) {
        // A wake-word command leaves the question flow instead of becoming an answer.
        if (hasWakeWord) {
          const command = parseVoiceCommand(heard, {
            wakeWordRequired: true,
            isSleeping: isSleepingRef.current,
            allowQuestion: true,
          });
          if (
            command &&
            !["ask_question", "confirm", "cancel", "repeat", "wake"].includes(command.type)
          ) {
            clearInteraction();
            setStatus("executing");
            commandWindowUntilRef.current = Date.now() + 5_000;
            executeCommand(command);
            return;
          }
        }
        handleAnswer(spoken);
        return;
      }

      const command = parseVoiceCommand(heard, {
        wakeWordRequired: configRef.current.wakeWordRequired,
        isSleeping: isSleepingRef.current,
        // Questions need the wake phrase, so nearby conversation cannot start one.
        allowQuestion: hasWakeWord && looksLikeQuestion(spoken),
      });

      if (!command) {
        // A wake word with no clear intent gets help, not a guess.
        if (hasWakeWord && !looksLikeQuestion(spoken)) {
          respond(
            "I did not catch a command. Try open job search, open accessibility settings, or help.",
            "Command not understood",
          );
        }
        return;
      }

      if (command.type === "repeat" || command.type === "cancel" || command.type === "confirm") {
        // These parsed without a wake word, but nothing is pending.
        if (!hasWakeWord) return;
      }

      if (command.type !== "sleep" && command.type !== "disable") {
        // Keep the hands-free session open for 5 seconds after each accepted
        // command, so repeated "scroll down" commands work.
        commandWindowUntilRef.current = Date.now() + 5_000;
      } else {
        commandWindowUntilRef.current = 0;
      }

      setStatus("executing");
      executeCommand(command);
      setTimeout(() => {
        if (shouldListenRef.current) {
          setStatus(isSleepingRef.current ? "sleeping" : "listening");
        }
      }, 80);
    },
    [cancelInteraction, clearInteraction, executeCommand, handleAnswer, repeatPrompt, respond],
  );

  /**
   * Chooses the best of the recognition alternatives. Strict patterns run on
   * every alternative first, so an exact phrase always wins. Only when none
   * matches does the tolerant matcher look at near-miss words such as
   * "open joe" for "open job". A weak near-miss asks first.
   */
  const handleAlternatives = useCallback(
    (alternatives: string[]) => {
      const heard = alternatives.map((text) => text.trim()).filter(Boolean);
      if (!heard.length) {
        return;
      }

      logVoice(`heard: ${heard.join(" | ")}`);

      // A question that is waiting takes the top hearing as its answer.
      if (interactionRef.current.kind !== "none") {
        handleFinal(heard[0]!);
        return;
      }

      let best: { text: string; confidence: number; type: string } | null = null;
      for (const text of heard) {
        const { hasWakeWord, cleanText } = stripWakeWord(text);
        const command = parseVoiceCommand(text, {
          wakeWordRequired: configRef.current.wakeWordRequired,
          isSleeping: isSleepingRef.current,
          allowQuestion: hasWakeWord && looksLikeQuestion(cleanText),
        });
        const confidence = command?.confidence ?? 0;
        if (command && (!best || confidence > best.confidence)) {
          best = { text, confidence, type: command.type };
        }
      }

      if (best) {
        logVoice(`match: ${best.type}`);
        handleFinal(best.text);
        return;
      }

      // Near-miss matching needs the wake word, or a session that does not use one.
      const addressed = heard.some((text) => stripWakeWord(text).hasWakeWord);
      if (!addressed && configRef.current.wakeWordRequired) {
        return;
      }

      const fuzzy = matchBestAlternative(heard);
      if (!fuzzy) {
        logVoice("match: none");
        if (addressed) {
          respond(
            "I did not catch a command. Try open job search, open accessibility settings, or help.",
            "Command not understood",
          );
        }
        return;
      }

      logVoice(`near match: ${fuzzy.corrected} (${fuzzy.confidence.toFixed(2)})`);

      if (fuzzy.confidence >= 0.75) {
        clearInteraction();
        setStatus("executing");
        commandWindowUntilRef.current = Date.now() + 5_000;
        executeCommand(fuzzy.command);
        logVoice(`action: ${fuzzy.command.type}`);
        return;
      }

      // Low confidence: ask the user, never act on a guess.
      ask(`Did you mean ${fuzzy.corrected}? Say yes, or say the command again.`, {
        kind: "confirm",
        summary: fuzzy.corrected,
        run: () => {
          clearInteraction();
          executeCommand(fuzzy.command);
        },
      });
    },
    [ask, clearInteraction, executeCommand, handleFinal, logVoice, respond],
  );

  const handleFinalRef = useRef(handleFinal);
  useEffect(() => {
    handleFinalRef.current = handleFinal;
  }, [handleFinal]);

  const handleAlternativesRef = useRef(handleAlternatives);
  useEffect(() => {
    handleAlternativesRef.current = handleAlternatives;
  }, [handleAlternatives]);

  // Initialize and manage Web Speech API Recognition
  useEffect(() => {
    if (typeof window === "undefined") return;

    const win = window as unknown as WindowWithSpeech;
    const SpeechRecognitionClass = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRecognitionClass) {
      setStatus("unsupported");
      return;
    }

    if (!config.enabled) {
      setStatus("idle");
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // Browser may have already stopped listening.
        }
        recognitionRef.current = null;
      }
      removeNumberedBadgesOverlay();
      return;
    }

    let isUnmounted = false;

    function startRecognition() {
      if (isUnmounted || !shouldListenRef.current || !SpeechRecognitionClass) return;

      // Ask for the microphone with echo and noise control once. The speech
      // engine then reuses this capture setup, so the assistant speaker echo is
      // less likely to be heard as a command.
      if (!micReadyRef.current && typeof navigator !== "undefined" && navigator.mediaDevices) {
        micReadyRef.current = true;
        void navigator.mediaDevices
          .getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          })
          .then((stream) => stream.getTracks().forEach((track) => track.stop()))
          .catch(() => {
            micReadyRef.current = false;
          });
      }

      try {
        const rec = new SpeechRecognitionClass();
        recognitionRef.current = rec;
        rec.continuous = true;
        rec.interimResults = true;
        rec.lang = configRef.current.lang || "en-IN";
        // The engine often hears several near-misses. Compare them all.
        rec.maxAlternatives = 5;

        rec.onresult = (e) => {
          let interim = "";
          const finalAlternatives: string[] = [];

          for (let i = e.resultIndex; i < e.results.length; i++) {
            const result = e.results[i];
            if (!result) continue;

            if (result.isFinal) {
              const count = Math.max(result.length || 1, 1);
              for (let index = 0; index < count; index++) {
                const transcript = result[index]?.transcript?.trim();
                if (transcript) finalAlternatives.push(transcript);
              }
            } else if (!interim && result[0]?.transcript) {
              interim = result[0].transcript;
            }
          }

          // Show what was heard, even before it is final.
          setLiveTranscript((interim || finalAlternatives[0] || "").trim());

          if (finalAlternatives.length) {
            handleAlternativesRef.current(finalAlternatives);
            setTimeout(() => {
              if (!isUnmounted) setLiveTranscript("");
            }, 2500);
          }
        };

        rec.onerror = (e) => {
          if (e.error === "not-allowed" || e.error === "service-not-allowed") {
            setStatus("permission_denied");
            rememberFeedback(
              "The microphone is blocked. Allow it in your browser site settings, then select Start listening again.",
            );
          } else if (e.error === "audio-capture") {
            setStatus("error");
            rememberFeedback(
              "I cannot reach a microphone. Check that one is connected, then select Start listening again.",
            );
          } else if (e.error === "network") {
            setStatus("error");
            rememberFeedback(
              "Speech recognition lost its connection. Select Start listening to try again.",
            );
          } else if (e.error === "no-speech") {
            // Normal silence timeout. The loop restarts itself.
          } else {
            console.debug("Speech recognition event:", e.error);
          }
        };

        rec.onend = () => {
          if (!isUnmounted && shouldListenRef.current) {
            setTimeout(() => {
              if (!isUnmounted && shouldListenRef.current) {
                startRecognition();
              }
            }, 50);
          } else {
            setStatus("idle");
          }
        };

        rec.start();
        setStatus(isSleepingRef.current ? "sleeping" : "listening");
      } catch (err) {
        console.debug("Failed to start speech recognition:", err);
      }
    }

    startRecognition();

    return () => {
      isUnmounted = true;
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // Recognition is already closed.
        }
        recognitionRef.current = null;
      }
    };
  }, [config.enabled, executeCommand, restartToken, rememberFeedback]);

  // Manage numbered badges overlay sync
  useEffect(() => {
    if (!config.enabled || !showBadgesLocal) {
      removeNumberedBadgesOverlay();
      return;
    }

    renderNumberedBadgesOverlay();

    const handleUpdate = () => {
      if (showBadgesLocal) {
        renderNumberedBadgesOverlay();
      }
    };

    window.addEventListener("scroll", handleUpdate, { passive: true });
    window.addEventListener("resize", handleUpdate, { passive: true });

    return () => {
      window.removeEventListener("scroll", handleUpdate);
      window.removeEventListener("resize", handleUpdate);
      removeNumberedBadgesOverlay();
    };
  }, [config.enabled, showBadgesLocal]);

  /** Restarts the microphone loop after a permission or device error. */
  const retryListening = useCallback(() => {
    setRestartToken((token) => token + 1);
    setStatus("listening");
    setLiveTranscript("");
    respond("Listening again.", "Microphone restarted");
  }, [respond]);

  // Toggle Standby
  const toggleStandby = useCallback(() => {
    setIsSleeping((prev) => {
      const next = !prev;
      if (next) {
        clearInteraction();
        if (config.soundEffects) playJarvisChime("sleep");
        rememberFeedback("Janvi in Standby");
      } else {
        if (config.soundEffects) playJarvisChime("wake");
        rememberFeedback("Janvi Ready");
        speakJarvis("Janvi ready.", { rate: config.ttsRate, lang: config.lang });
      }
      return next;
    });
  }, [clearInteraction, config.soundEffects, config.ttsRate, config.lang, rememberFeedback]);

  // Toggle Number Badges
  const toggleBadges = useCallback(() => {
    const next = !showBadgesLocal;
    setShowBadgesLocal(next);
    onConfigChange?.((current) => ({ ...current, showNumberedBadges: next }));
    if (next) {
      renderNumberedBadgesOverlay();
      if (config.speechFeedback) {
        speakJarvis("Showing numbered targets.", { rate: config.ttsRate, lang: config.lang });
      }
    } else {
      removeNumberedBadgesOverlay();
    }
  }, [showBadgesLocal, config.speechFeedback, config.ttsRate, config.lang, onConfigChange]);

  const toggleLiveTranscript = useCallback(() => {
    setShowLiveTranscript((current) => !current);
  }, []);

  return {
    status,
    isSleeping,
    liveTranscript,
    showLiveTranscript,
    toggleLiveTranscript,
    voiceLog,
    lastCommand,
    lastActionFeedback,
    announcement,
    showBadges: showBadgesLocal,
    prompt,
    pendingKind: interactionRef.current.kind,
    toggleStandby,
    toggleBadges,
    executeCommand,
    cancelInteraction,
    repeatPrompt,
    retryListening,
  };
}
