import { ACCESS_FEATURES, type AccessFeature } from "./jobs-data";

/**
 * Shared need-preference normalisation. Kept in its own module so the Passport
 * logic and the fit helpers can both use it without a circular import.
 */
const LEGACY_PREFS: Record<string, AccessFeature> = {
  "screen reader user": "screen_reader",
  "keyboard-only navigation": "keyboard_friendly",
  "magnification / large text": "screen_reader",
  "captions for meetings": "captioned_meetings",
  "captions-first meetings": "captioned_meetings",
  "sign language interpreter": "sign_interpreter",
  "text-based communication": "text_communication",
  "chat-based interview": "text_communication",
  "step-free access": "step_free_access",
  "accessible washrooms": "accessible_washrooms",
  "accessible parking / transport": "accessible_transport",
  "plain language": "plain_language",
  "quiet workspace": "quiet_workspace",
  "written instructions": "written_instructions",
  "extended assessment time": "extended_time_assessments",
  "flexible hours": "flexible_hours",
  "remote days": "remote_work",
  "rest breaks": "rest_breaks",
  "leave flexibility": "leave_flexibility",
  "assistive technology at work": "assistive_tech",
  "flexible or remote working": "flexible_hours",
  "accessible interview format": "accessible_interview",
  neuro_quiet_workspace: "quiet_workspace",
  neuro_written_instructions: "written_instructions",
  neuro_extended_time: "extended_time_assessments",
  health_flexible_hours: "flexible_hours",
  health_rest_breaks: "rest_breaks",
  health_medical_leave: "leave_flexibility",
  health_wfh_flares: "remote_work",
};

/**
 * Duplicate need names that now share one key. Every list, card and filter
 * reads the canonical key, so the same need always has the same word.
 */
export const NEED_MERGES: Record<string, AccessFeature> = {
  captions_first: "captioned_meetings",
  chat_interviews: "text_communication",
  flexible_work: "flexible_hours",
  remote_days: "remote_work",
  remote_hybrid_option: "remote_work",
};

/** All keys that mean the same need as the given key (the key itself included). */
export function needAliases(key: AccessFeature): AccessFeature[] {
  const merged = Object.entries(NEED_MERGES)
    .filter(([, canonical]) => canonical === key)
    .map(([alias]) => alias as AccessFeature);
  return [key, ...merged];
}

export function canonicalNeed(key: AccessFeature): AccessFeature {
  return NEED_MERGES[key] ?? key;
}

export function normalisePrefs(list: string[] | undefined = []): AccessFeature[] {
  if (!list || !Array.isArray(list)) return [];
  const keys = Object.keys(ACCESS_FEATURES) as AccessFeature[];
  const out: AccessFeature[] = [];
  for (const raw of list) {
    if (typeof raw !== "string") continue;
    const direct = keys.find((k) => k === raw);
    const legacy = LEGACY_PREFS[raw.toLowerCase()];
    const byLabel = keys.find(
      (k) =>
        ACCESS_FEATURES[canonicalNeed(k)].toLowerCase() === raw.toLowerCase() &&
        !(k in NEED_MERGES),
    );
    const found = direct ?? legacy ?? byLabel;
    if (!found) continue;
    const key = canonicalNeed(found);
    if (!out.includes(key)) out.push(key);
  }
  return out;
}

export function prefLabels(list: string[]) {
  return normalisePrefs(list).map((k) => ACCESS_FEATURES[k]);
}
