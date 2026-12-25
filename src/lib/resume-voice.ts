/**
 * Small voice command parser for the Resume Builder "Speak it" flow.
 *
 * The main Janvi parser needs a wake word and full page commands. This parser
 * only handles the short answers to the read-back prompt, so it stays on the
 * page and never triggers a page action by accident.
 */

export type ResumeVoiceCommand = "yes" | "again" | "skip" | "back" | "repeat" | "stop";

/** Shown next to every Speak option in the Resume Builder. */
export const SPEECH_PRIVACY_NOTE =
  "Speaking uses your browser's speech service. Your resume text stays on your device.";

const LEAD_INS =
  /^(?:(?:please|kindly|ok|okay|janvi|hey janvi|i want to|i'd like to|i would like to|let's|just|to|can you|could you|would you|will you)\b[\s,]*)+/i;

function normalise(raw: string) {
  let text = raw
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/[.,!?;:]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  for (let i = 0; i < 3; i += 1) {
    const next = text.replace(LEAD_INS, "").trim();
    if (next === text) break;
    text = next;
  }
  return text.replace(/\s+(?:please|now)$/, "").trim();
}

const YES =
  /^(?:yes|yeah|yep|yup|yes please|yes keep|yes keep it|yes to keep|yes to keep it|keep|keep it|keep that|looks good|save|save it|correct|that's right|thats right|confirm|it is fine)$/;
const AGAIN =
  /^(?:again|redo|re do|do it again|try again|let me redo|retry|change it|change my answer|start over)$/;
const SKIP =
  /^(?:skip|skip it|skip this|skip this one|skip for now|next|next question|pass|move on)$/;
const BACK =
  /^(?:back|go back|go back one|go back to the previous question|previous|previous question|back one|last question)$/;
const REPEAT =
  /^(?:repeat|repeat that|repeat the question|repeat question|say again|say that again|say it again|read it again|read that again|what did you say|pardon|come again)$/;
const STOP =
  /^(?:stop|stop listening|stop the mic|stop mic|stop the microphone|mute|mute the mic|mute mic|turn off the mic|turn off mic|stop recording|pause listening|turn off listening|that's all|finish|done)$/;

/**
 * Maps a short spoken phrase to one read-back command.
 * Returns null when the phrase is an answer or is not a command.
 */
export function parseResumeVoiceCommand(raw: string): ResumeVoiceCommand | null {
  const text = normalise(raw);
  if (!text) return null;
  if (STOP.test(text)) return "stop";
  if (REPEAT.test(text)) return "repeat";
  if (AGAIN.test(text)) return "again";
  if (YES.test(text)) return "yes";
  if (SKIP.test(text)) return "skip";
  if (BACK.test(text)) return "back";
  return null;
}
