import { extractSpokenNumber } from "./words-to-numbers";
import { matchFuzzyCommand } from "./fuzzy-commands";
import type { VoiceCommand } from "./types";

const WAKE_WORDS = ["hey janvi", "janvi", "okay janvi", "ok janvi", "hi janvi", "computer"];

export type ParseOptions = {
  wakeWordRequired?: boolean;
  isSleeping?: boolean;
  /**
   * Unmatched speech becomes a question for the project assistant. The hook
   * turns this off for speech that did not address the assistant, so a sentence
   * in the room cannot start a spoken answer.
   */
  allowQuestion?: boolean;
  /** Answer mode: a short answer such as "yes" must not become a command. */
  expectingAnswer?: boolean;
};

/**
 * Strips leading wake words from spoken speech transcript.
 * Returns { hasWakeWord: boolean, cleanText: string }
 */
export function stripWakeWord(raw: string): { hasWakeWord: boolean; cleanText: string } {
  const lower = raw.toLowerCase().trim();
  for (const w of WAKE_WORDS) {
    if (lower === w) {
      return { hasWakeWord: true, cleanText: "" };
    }
    if (lower.startsWith(`${w} `) || lower.startsWith(`${w},`)) {
      const rest = lower
        .slice(w.length)
        .replace(/^[,.\s]+/, "")
        .trim();
      return { hasWakeWord: true, cleanText: rest };
    }
  }
  return { hasWakeWord: false, cleanText: lower };
}

/** Normalize conversational speech without changing the user's intent. */
function normalizeIntentText(text: string): string {
  let normalized = text
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/[!?.,;:]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const leadIns = [
    /^(?:please|kindly)\s+/,
    /^(?:can|could|would|will)\s+you\s+/,
    /^(?:i want to|i'd like to|i would like to|help me|let's)\s+/,
  ];

  let changed = true;
  while (changed) {
    changed = false;
    for (const leadIn of leadIns) {
      if (leadIn.test(normalized)) {
        normalized = normalized.replace(leadIn, "").trim();
        changed = true;
      }
    }
  }

  return normalized.replace(/\s+(?:for me|please)$/i, "").trim();
}

/**
 * Parses raw speech input into an executable Janvi voice command.
 */
export function parseVoiceCommand(
  rawTranscript: string,
  options: ParseOptions = {},
): VoiceCommand | null {
  const { wakeWordRequired = true, isSleeping = false } = options;
  const { hasWakeWord, cleanText } = stripWakeWord(rawTranscript);

  // If in standby/sleeping mode, only wake commands are permitted
  if (isSleeping) {
    if (
      (cleanText === "" && hasWakeWord) ||
      /\b(wake up|wake|resume|listen|start listening|i'm back|online)\b/.test(cleanText) ||
      /\b(janvi wake|wake janvi)\b/.test(rawTranscript.toLowerCase())
    ) {
      return {
        type: "wake",
        rawText: rawTranscript,
        confidence: 0.95,
      };
    }
    return null; // Ignore everything else while sleeping
  }

  // If wake word is strictly required and missing, ignore
  if (wakeWordRequired && !hasWakeWord) {
    return null;
  }

  // If user just said "Hey Janvi" with no follow-up, treat as wake/attention check
  if (hasWakeWord && cleanText === "") {
    return {
      type: "wake",
      rawText: rawTranscript,
      confidence: 1.0,
    };
  }

  const text = normalizeIntentText(cleanText);

  // 1. SLEEP & STANDBY
  if (
    /\b(sleep|go to sleep|standby|pause listening|stop listening|take a break|mute mic)\b/.test(
      text,
    )
  ) {
    return { type: "sleep", rawText: rawTranscript, confidence: 0.95 };
  }

  // 1b. CONVERSATION RECOVERY: clear words for repeat, cancel and confirm.
  // These only act on a pending question or confirmation; the hook enforces that.
  if (/^(?:repeat|repeat that|say again|say that again|what did you say)$/.test(text)) {
    return { type: "repeat", rawText: rawTranscript, confidence: 0.95 };
  }
  if (
    /^(?:cancel|cancel that|never mind|nevermind|forget it|stop|no|no thanks|leave it)$/.test(text)
  ) {
    return { type: "cancel", rawText: rawTranscript, confidence: 0.95 };
  }
  if (
    /^(?:yes|yeah|yep|yes please|confirm|confirmed|correct|do it|go ahead|go for it|sure|ok|okay|proceed|that's right)$/.test(
      text,
    )
  ) {
    return { type: "confirm", rawText: rawTranscript, confidence: 0.95 };
  }

  // 2. DISABLE / EXIT
  if (
    /\b(turn off voice|disable voice|exit voice|quit voice|deactivate voice|close voice)\b/.test(
      text,
    )
  ) {
    return { type: "disable", rawText: rawTranscript, confidence: 0.95 };
  }

  // 3. HELP & COMMANDS
  if (
    /\b(help|what can i say|show commands|list commands|voice guide|commands guide)\b/.test(text)
  ) {
    return { type: "help", rawText: rawTranscript, confidence: 0.95 };
  }

  // 4. SHOW / HIDE NUMBERED BADGES
  if (
    /\b(show numbers|show badges|show tags|show targets|display numbers|numbers on|activate numbers)\b/.test(
      text,
    )
  ) {
    return { type: "show_numbers", rawText: rawTranscript, confidence: 0.95 };
  }
  if (
    /\b(hide numbers|hide badges|hide tags|hide targets|remove numbers|numbers off)\b/.test(text)
  ) {
    return { type: "hide_numbers", rawText: rawTranscript, confidence: 0.95 };
  }

  // 4b. HANDS-FREE JOB TASK: the same action ids that gaze and gestures use.
  if (
    /\b(next|following)\s+(job|listing|result|role)\b/.test(text) ||
    text === "next" ||
    text === "next one"
  ) {
    return { type: "next_job", rawText: rawTranscript, confidence: 0.95 };
  }
  if (
    /\b(previous|prior|last)\s+(job|listing|result|role)\b/.test(text) ||
    text === "previous" ||
    text === "previous one"
  ) {
    return { type: "previous_job", rawText: rawTranscript, confidence: 0.95 };
  }
  if (
    // "open job search" is navigation, so a following "search" must not match.
    /\bopen\s+(?:(?:this|the|that|selected|current)\s+)?(?:job|listing|role)(?!\s+(?:search|board|listings|results?)\b)(?!\s+(?:number|\d)\b)(?!\s+(?:one|two|three|four|five|six|seven|eight|nine|ten|first|second|third|fourth|fifth)\b)\b/.test(
      text,
    )
  ) {
    return { type: "open_job", rawText: rawTranscript, confidence: 0.95 };
  }

  // 5. SELECT A JOB RESULT BY ITS POSITION.
  // This must precede generic click-by-number handling: "select the first job"
  // means the first result card, not numbered badge #1 elsewhere on the page.
  const selectJobMatch = text.match(
    /\b(?:select|choose|open|view|show)\s+(?:the\s+)?([a-z0-9\s-]+?)\s+(?:job|result|listing|role)\b/i,
  );
  if (selectJobMatch) {
    const position = extractSpokenNumber(selectJobMatch[1] ?? "");
    if (position !== null && position > 0) {
      return { type: "select_job", payload: position, rawText: rawTranscript, confidence: 0.94 };
    }
  }

  // 5b. PAGE CONTEXT: the job word comes before the number, as in
  // "open job 2" or "open the second job". The job list on the page decides
  // which card this means, not the numbered badges.
  const jobOrdinalMatch = text.match(
    /^(?:open|select|choose|view|show)\s+(?:job|result|listing|role)\s+(?:number\s+)?([a-z0-9\s-]+)$/i,
  );
  if (jobOrdinalMatch) {
    const position = extractSpokenNumber(jobOrdinalMatch[1] ?? "");
    if (position !== null && position > 0) {
      return { type: "select_job", payload: position, rawText: rawTranscript, confidence: 0.94 };
    }
  }

  // 6. CLICK BY NUMBER
  // e.g. "click 3", "click number 3", "press 14", "select 5", "open 2", "number 8", "choose 10"
  const clickNumberMatch = text.match(
    /\b(?:click|press|select|open|choose|target|number|item)\s+(?:number\s+)?([a-z0-9\s-]+)\b/i,
  );
  if (clickNumberMatch) {
    const num = extractSpokenNumber(clickNumberMatch[1] ?? "");
    if (num !== null && num > 0) {
      return { type: "click_number", payload: num, rawText: rawTranscript, confidence: 0.9 };
    }
  }

  // 7. SCROLLING
  if (
    /\b(scroll down|page down|move down|move the page down|go down|go down a little|down a bit)\b/.test(
      text,
    )
  ) {
    return { type: "scroll_down", rawText: rawTranscript, confidence: 0.95 };
  }
  if (/\b(scroll up|page up|move up|move the page up|go up|go up a little|up a bit)\b/.test(text)) {
    return { type: "scroll_up", rawText: rawTranscript, confidence: 0.95 };
  }
  if (/\b(scroll to top|scroll top|go to top|top of page|back to top)\b/.test(text)) {
    return { type: "scroll_top", rawText: rawTranscript, confidence: 0.95 };
  }
  if (/\b(scroll to bottom|scroll bottom|bottom of page|go to bottom)\b/.test(text)) {
    return { type: "scroll_bottom", rawText: rawTranscript, confidence: 0.95 };
  }

  // 8. NAVIGATION
  if (
    !/passport/i.test(text) &&
    (/\b(?:accessibility|accessibility settings|display settings|accessibility panel|accessibility options|accessibility preferences|a11y|make it work for me|work for me)\b/.test(
      text,
    ) ||
      /\b(?:open|show|change)\s+(?:the\s+)?(?:accessibility|a11y)\b/.test(text))
  ) {
    return { type: "nav_accessibility", rawText: rawTranscript, confidence: 0.95 };
  }

  if (
    /\b(?:go to|open|show|find|browse|take me to|bring me to|navigate to|send me to)\s+(?:the\s+)?(?:job|jobs|search|vacancies|openings|job board|job listings)\b/.test(
      text,
    ) ||
    /\b(?:job search|job board|job listings|available jobs|open roles)\b/.test(text) ||
    text === "jobs" ||
    text === "find jobs"
  ) {
    return { type: "nav_jobs", rawText: rawTranscript, confidence: 0.95 };
  }

  if (
    /\b(?:go to|open|show|take me to|bring me to|navigate to)\s+(?:the\s+)?dashboard\b/.test(
      text,
    ) ||
    text === "dashboard" ||
    text === "my dashboard"
  ) {
    return { type: "nav_dashboard", rawText: rawTranscript, confidence: 0.95 };
  }

  if (
    /\b(?:go to|open|show|edit|take me to|bring me to|navigate to|view)\s+(?:my\s+)?(?:profile|resume|cv)\b/.test(
      text,
    ) ||
    text === "profile" ||
    text === "my profile"
  ) {
    return { type: "nav_profile", rawText: rawTranscript, confidence: 0.95 };
  }

  if (
    /\b(?:go to|open|show|see|take me to|bring me to|navigate to|view|check)\s+(?:my\s+)?applications\b/.test(
      text,
    ) ||
    text === "applications" ||
    text === "applied jobs" ||
    text === "my applications"
  ) {
    return { type: "nav_applications", rawText: rawTranscript, confidence: 0.95 };
  }

  if (
    /\b(?:go to|open|run|take me to|bring me to|navigate to|use)\s+(?:the\s+)?(?:resume match|resume matcher|cv matcher)\b/.test(
      text,
    ) ||
    text === "resume match" ||
    text === "match resume"
  ) {
    return { type: "nav_resume_match", rawText: rawTranscript, confidence: 0.95 };
  }

  if (
    /\b(?:go to|open|show|take me to|bring me to|navigate to)\s+(?:the\s+)?(?:employer portal|employer|hire|recruit)\b/.test(
      text,
    ) ||
    text === "employer" ||
    text === "employer portal"
  ) {
    return { type: "nav_employer", rawText: rawTranscript, confidence: 0.95 };
  }

  if (
    /\b(?:go to|open|show|take me to|bring me to|navigate to)\s+(?:the\s+)?(?:privacy|rights|legal rights|rpwd|rights guide)\b/.test(
      text,
    ) ||
    text === "privacy" ||
    text === "rights guide"
  ) {
    return { type: "nav_privacy", rawText: rawTranscript, confidence: 0.95 };
  }

  if (
    /\b(?:go to|open|show|take me to|bring me to|navigate to)\s+(?:the\s+)?(?:home|home page|landing page)\b/.test(
      text,
    ) ||
    text === "home" ||
    text === "go home"
  ) {
    return { type: "nav_home", rawText: rawTranscript, confidence: 0.95 };
  }

  if (/\b(go back|back page|navigate back|previous page)\b/.test(text) || text === "back") {
    return { type: "nav_back", rawText: rawTranscript, confidence: 0.95 };
  }

  if (/\b(go forward|forward page|navigate forward|next page)\b/.test(text) || text === "forward") {
    return { type: "nav_forward", rawText: rawTranscript, confidence: 0.95 };
  }

  if (/\b(reload|reload page|refresh|refresh page)\b/.test(text)) {
    return { type: "nav_reload", rawText: rawTranscript, confidence: 0.95 };
  }

  // 9. SEARCH & INPUT
  const searchMatch = text.match(
    /\b(?:search for|search|find jobs for|find me|look up|look for)\s+(?:some\s+)?([a-z0-9\s,.-]+)\b/i,
  );
  if (
    searchMatch &&
    searchMatch[1]?.trim() &&
    !searchMatch[1].match(/^(jobs?|dashboard|profile)$/i)
  ) {
    return {
      type: "search_query",
      payload: searchMatch[1].trim(),
      rawText: rawTranscript,
      confidence: 0.9,
    };
  }

  const typeMatch = text.match(/\b(?:type|enter|write)\s+([a-z0-9\s,.-]+)\b/i);
  if (typeMatch && typeMatch[1]?.trim()) {
    return {
      type: "type_text",
      payload: typeMatch[1].trim(),
      rawText: rawTranscript,
      confidence: 0.85,
    };
  }

  if (/\b(clear search|clear input|clear text|reset search|erase input)\b/.test(text)) {
    return { type: "clear_input", rawText: rawTranscript, confidence: 0.95 };
  }

  if (/\b(submit|submit form|press enter|enter key|send form)\b/.test(text)) {
    return { type: "submit_form", rawText: rawTranscript, confidence: 0.95 };
  }

  // 10. ACCESSIBILITY TOGGLES
  if (/\b(high contrast|contrast)\b/.test(text)) {
    return { type: "toggle_contrast", rawText: rawTranscript, confidence: 0.95 };
  }
  if (/\b(dyslexia font|dyslexia|open dyslexic)\b/.test(text)) {
    return { type: "toggle_dyslexia", rawText: rawTranscript, confidence: 0.95 };
  }
  if (/\b(reading ruler|ruler|focus ruler|reading guide)\b/.test(text)) {
    return { type: "toggle_ruler", rawText: rawTranscript, confidence: 0.95 };
  }
  if (/\b(live captions|captions|subtitles)\b/.test(text)) {
    return { type: "toggle_captions", rawText: rawTranscript, confidence: 0.95 };
  }
  if (/\b(distraction free|distraction-free|focus mode|reduce distraction)\b/.test(text)) {
    return { type: "toggle_distraction", rawText: rawTranscript, confidence: 0.95 };
  }
  if (
    /\b(increase font|increase text|bigger font|bigger text|larger text|zoom text)\b/.test(text)
  ) {
    return { type: "font_increase", rawText: rawTranscript, confidence: 0.95 };
  }
  if (/\b(decrease font|decrease text|smaller font|smaller text)\b/.test(text)) {
    return { type: "font_decrease", rawText: rawTranscript, confidence: 0.95 };
  }
  if (/\b(reset font|normal font|medium font|default font)\b/.test(text)) {
    return { type: "font_reset", rawText: rawTranscript, confidence: 0.95 };
  }
  if (/\b(light mode|light theme|standard theme)\b/.test(text)) {
    return { type: "toggle_theme", payload: "light", rawText: rawTranscript, confidence: 0.95 };
  }
  if (/\b(dark mode|dark theme)\b/.test(text)) {
    return { type: "toggle_theme", payload: "dark", rawText: rawTranscript, confidence: 0.95 };
  }
  if (/\b(toggle theme|switch theme)\b/.test(text)) {
    return { type: "toggle_theme", rawText: rawTranscript, confidence: 0.95 };
  }

  // 11. READING ALOUD
  if (/\bread\s+(?:the\s+|my\s+|this\s+)?(?:accessibility\s+)?passport\b/.test(text)) {
    return { type: "read_passport", rawText: rawTranscript, confidence: 0.95 };
  }
  if (/\b(read page|read aloud|read this|read content|speak content|read article)\b/.test(text)) {
    return { type: "read_page", rawText: rawTranscript, confidence: 0.95 };
  }
  if (/\b(stop reading|stop speaking|stop talking|silence|quiet|shh|pause reading)\b/.test(text)) {
    return { type: "stop_speech", rawText: rawTranscript, confidence: 0.95 };
  }

  // 12. CLICK BY TEXT (e.g. "click apply", "click sign in", "select Pune")
  const clickTextMatch = text.match(
    /\b(?:click|press|tap|select|choose|activate|pick)\s+(?:the\s+)?([a-z0-9\s'&-]+)\b/i,
  );
  if (clickTextMatch && clickTextMatch[1]?.trim()) {
    const targetText = clickTextMatch[1].trim();
    return {
      type: "click_text",
      payload: targetText,
      rawText: rawTranscript,
      confidence: 0.8,
    };
  }

  // Direct standalone number e.g. "three", "number four", "seven".
  // Keep this last because speech recognition often hears "to" in commands
  // such as "go to jobs", and it must not become click target two.
  if (/^(?:number\s+)?[a-z0-9\s-]+$/i.test(text)) {
    const standaloneNum = extractSpokenNumber(text);
    if (standaloneNum !== null && standaloneNum > 0) {
      return {
        type: "click_number",
        payload: standaloneNum,
        rawText: rawTranscript,
        confidence: 0.85,
      };
    }
  }

  // 13. NEAR-MISS SPEECH: speech engines often return "open joe" for
  // "open job". This runs last, so an exact pattern always wins. It accepts a
  // match only when the phrase is close and clearly better than every other.
  const fuzzy = matchFuzzyCommand(text);
  if (fuzzy) return fuzzy.command;

  return null;
}
