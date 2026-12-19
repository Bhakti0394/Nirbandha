import { ACCESS_FEATURES, type AccessFeature } from "./jobs-data";
import { normalisePrefs } from "./prefs";

/**
 * First-run state that must survive a reload. Everything here is stored on the
 * device only (localStorage), so a signed-out visitor never needs an account.
 */
export const FIRST_RUN_KEYS = {
  coachStrip: "nirbandha:coach-strip-v1",
  coachAsk: "nirbandha:coach-ask-v1",
  welcomeDone: "nirbandha:welcome-done-v1",
  progress: "nirbandha:progress-v1",
  guestNeeds: "nirbandha:guest-needs-v1",
} as const;

/** Opens the Start here card again from the How it works help panel. */
export const SHOW_START_HERE_EVENT = "nirbandha:show-start-here";

/** Opens the existing hands-free menu. It never turns a camera or mic on. */
export const HANDS_FREE_OPEN_EVENT = "ableo:hands-free-open-settings";

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function readFlag(key: string, store: Storage | null = storage()): boolean {
  try {
    return store?.getItem(key) === "1";
  } catch {
    return false;
  }
}

export function writeFlag(key: string, value = true, store: Storage | null = storage()): void {
  try {
    if (value) store?.setItem(key, "1");
    else store?.removeItem(key);
  } catch {
    // Storage can be blocked. The UI still works for this visit.
  }
}

export type FirstRunProgress = {
  /** Opened the jobs list after saving at least one need. */
  sawJobs: boolean;
  /** Asked an employer about an unknown need. */
  askedEmployer: boolean;
};

const EMPTY_PROGRESS: FirstRunProgress = { sawJobs: false, askedEmployer: false };

export function readProgress(store: Storage | null = storage()): FirstRunProgress {
  try {
    const raw = store?.getItem(FIRST_RUN_KEYS.progress);
    if (!raw) return { ...EMPTY_PROGRESS };
    const parsed = JSON.parse(raw) as Partial<FirstRunProgress>;
    return { sawJobs: Boolean(parsed.sawJobs), askedEmployer: Boolean(parsed.askedEmployer) };
  } catch {
    return { ...EMPTY_PROGRESS };
  }
}

export function markProgress(
  patch: Partial<FirstRunProgress>,
  store: Storage | null = storage(),
): FirstRunProgress {
  const next = { ...readProgress(store), ...patch };
  try {
    store?.setItem(FIRST_RUN_KEYS.progress, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export type StartHereStep = {
  id: "needs" | "jobs" | "ask" | "apply";
  title: string;
  done: boolean;
  cta: string;
  to: "/jobs" | "/profile";
};

/**
 * The four steps of the Nirbandha story. Each one is ticked from real progress,
 * never from the fact that a screen was opened.
 */
export function startHereSteps(input: {
  hasNeeds: boolean;
  sawJobs: boolean;
  askedEmployer: boolean;
  applied: boolean;
}): StartHereStep[] {
  return [
    {
      id: "needs",
      title: "Say what helps you work",
      done: input.hasNeeds,
      cta: "Choose my needs",
      to: "/profile",
    },
    {
      id: "jobs",
      title: "See jobs rated for your needs",
      done: input.hasNeeds && input.sawJobs,
      cta: "See my matches",
      to: "/jobs",
    },
    {
      id: "ask",
      title: "Ask the employer about unknowns",
      done: input.hasNeeds && input.askedEmployer,
      cta: "Find a job to ask about",
      to: "/jobs",
    },
    {
      id: "apply",
      title: "Apply with an accommodation request",
      done: input.applied,
      cta: "Start an application",
      to: "/jobs",
    },
  ];
}

export function nextStartHereStep(steps: StartHereStep[]): StartHereStep | null {
  return steps.find((step) => !step.done) ?? null;
}

/**
 * Saves needs from the welcome flow. Signed-in users store them in their
 * profile. Signed-out visitors keep them on this device only.
 */
export function storeWelcomeNeeds(options: {
  signedIn: boolean;
  selected: string[];
  saveProfile: (needs: AccessFeature[]) => void;
  store?: Storage | null;
}): "profile" | "device" {
  const clean = normalisePrefs(options.selected);
  if (options.signedIn) {
    options.saveProfile(clean);
    return "profile";
  }
  const target = options.store === undefined ? storage() : options.store;
  try {
    target?.setItem(FIRST_RUN_KEYS.guestNeeds, JSON.stringify(clean));
  } catch {
    // ignore
  }
  options.saveProfile(clean);
  return "device";
}

export type WelcomeNeedChoice = {
  key: AccessFeature;
  label: string;
  example: string;
};

/** Plain examples under each need, shown on the first welcome screen. */
export const WELCOME_NEEDS: WelcomeNeedChoice[] = [
  {
    key: "screen_reader",
    label: ACCESS_FEATURES.screen_reader,
    example: "I use a screen reader or large text on my computer.",
  },
  {
    key: "captioned_meetings",
    label: ACCESS_FEATURES.captioned_meetings,
    example: "I need captions when people speak in meetings or interviews.",
  },
  {
    key: "text_communication",
    label: ACCESS_FEATURES.text_communication,
    example: "I prefer chat or email instead of phone calls.",
  },
  {
    key: "keyboard_friendly",
    label: ACCESS_FEATURES.keyboard_friendly,
    example: "I fill in forms with the keyboard only.",
  },
  {
    key: "step_free_access",
    label: ACCESS_FEATURES.step_free_access,
    example: "I need a ramp or lift to get into the building.",
  },
  {
    key: "accessible_washrooms",
    label: ACCESS_FEATURES.accessible_washrooms,
    example: "I need an accessible washroom at work.",
  },
  {
    key: "quiet_workspace",
    label: ACCESS_FEATURES.quiet_workspace,
    example: "A quiet place to work helps me stay focused.",
  },
  {
    key: "written_instructions",
    label: ACCESS_FEATURES.written_instructions,
    example: "I do better when tasks are written down.",
  },
  {
    key: "extended_time_assessments",
    label: ACCESS_FEATURES.extended_time_assessments,
    example: "I need extra time for tests.",
  },
  {
    key: "flexible_hours",
    label: ACCESS_FEATURES.flexible_hours,
    example: "I start and finish at different times on some days.",
  },
  {
    key: "rest_breaks",
    label: ACCESS_FEATURES.rest_breaks,
    example: "I need short breaks during the day.",
  },
  {
    key: "remote_work",
    label: ACCESS_FEATURES.remote_work,
    example: "I work from home some or all of the time.",
  },
];

/** Short list for the home page picker. */
export const HOME_NEEDS: AccessFeature[] = [
  "screen_reader",
  "captioned_meetings",
  "text_communication",
  "step_free_access",
  "quiet_workspace",
  "written_instructions",
  "extended_time_assessments",
  "flexible_hours",
  "remote_work",
];

export const THREE_STEPS = [
  "Say what helps you work",
  "See how each job supports you",
  "Ask the employer or apply",
] as const;

export const HOW_IT_WORKS_STEPS = [
  {
    title: "Say what helps you work",
    body: "Pick the support you need once. No account needed to look around.",
  },
  {
    title: "See jobs rated for your needs",
    body: "Each job shows green for confirmed, amber for unknown and red for not met.",
  },
  {
    title: "Ask the employer about unknowns",
    body: "Ask a question about anything marked unknown. The answer appears on the job.",
  },
  {
    title: "Apply with an accommodation request",
    body: "Your needs are only shared with an employer when you agree while applying.",
  },
] as const;
