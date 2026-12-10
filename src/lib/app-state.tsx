import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { JOBS, type AccessFeature, type Job } from "./jobs-data";
import { useOptionalAuth } from "./auth-context";
import {
  VISUAL_SETTINGS_STORAGE_KEY,
  applyVisualSettingsToDocument,
  resolveThemeChange,
  resolveToggleTheme,
  sanitizeVisualSettings,
} from "./visual-settings";
import { type GestureConfig, DEFAULT_GESTURE_CONFIG } from "./gestures";
import { applyInputExclusivity } from "./hands-free/input-exclusivity";
import { type EyeTrackingConfig, DEFAULT_EYE_TRACKING_CONFIG } from "./eye-tracking";
import { type VoiceNavConfig, DEFAULT_VOICE_NAV_CONFIG } from "./voice";
import { type CandidateCommuteProfile, DEFAULT_COMMUTE_PROFILE } from "./commute";

export { DEFAULT_VOICE_NAV_CONFIG } from "./voice";

export type FontSize = "small" | "medium" | "large" | "x-large";
export type MotionPref = "normal" | "reduced";
export type LineSpacing = "normal" | "relaxed" | "loose";

export type HandsFreeInputs = { eye: boolean; gesture: boolean; voice: boolean };

export const DEFAULT_HANDS_FREE_INPUTS: HandsFreeInputs = {
  eye: false,
  gesture: true,
  voice: false,
};

export type Profile = {
  name: string;
  /** Name the candidate wants employers to see. Falls back to name. */
  displayName: string;
  /** Optional. Never required, never used in matching. */
  pronouns: string;
  /** Optional, only for later stages of an employer's process. Never shown by default. */
  legalName: string;
  headline: string;
  /** Contact email shared with employers on application. */
  email: string;
  skills: string[];
  education: string;
  experience: string;
  /** Self-declared experience band, used for match scoring. */
  experienceBand: "" | "Fresher" | "0-2 years" | "2-5 years" | "5+ years";
  careerInterests: string;
  certifications: string;
  preferredLocation: string;
  workPreference: "" | "Remote" | "Hybrid" | "On-site" | "No preference";
  resumeName: string;
  /** Pasted or extracted resume text, used for resume→job matching. */
  resumeText: string;
  /** Optional candidate transit and commute accessibility preferences. */
  commutePreferences?: CandidateCommuteProfile;
  /** Optional, private by default. Never shown publicly unless shared. */
  accessibilityPreferences: string[];
  shareAccessibilityWithEmployers: boolean;
  /** Privacy centre switches. Off means the field is never sent to employers. */
  sharePronouns: boolean;
  shareAccommodationsByDefault: boolean;
  shareOtherPersonal: boolean;
  /** Preferred (display) name visibility. On by default so employers can address you. */
  shareDisplayName: boolean;
  /** Legal name visibility. Off by default — only for later payroll/background stages. */
  shareLegalName: boolean;
};
export const EMPTY_PROFILE: Profile = {
  name: "",
  displayName: "",
  pronouns: "",
  legalName: "",
  headline: "",
  email: "",
  skills: [],
  education: "",
  experience: "",
  experienceBand: "",
  careerInterests: "",
  certifications: "",
  preferredLocation: "",
  workPreference: "",
  resumeName: "",
  resumeText: "",
  commutePreferences: DEFAULT_COMMUTE_PROFILE,
  accessibilityPreferences: [],
  shareAccessibilityWithEmployers: false,
  sharePronouns: false,
  shareAccommodationsByDefault: false,
  shareOtherPersonal: false,
  shareDisplayName: true,
  shareLegalName: false,
};

/** Alias for tests and consumers that use DEFAULT_PROFILE. */
export const DEFAULT_PROFILE: Profile = EMPTY_PROFILE;

/** Privacy defaults applied by "Reset privacy settings". Private-first. */
export const DEFAULT_PRIVACY = {
  shareDisplayName: true,
  shareLegalName: false,
  sharePronouns: false,
  shareAccessibilityWithEmployers: false,
  shareAccommodationsByDefault: false,
  shareOtherPersonal: false,
} as const;

export const APPLICATION_STATUSES = [
  "Applied",
  "Under Review",
  "Shortlisted",
  "Interview",
  "Offer",
  "Rejected",
] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export type AccessibilityPreset = "custom" | "blind" | "motor" | "deaf" | "cognitive";

export type Application = {
  jobId: string;
  status: ApplicationStatus;
  date: string;
  resumeName: string;
  coverLetter: string;
  /** Optional interview accommodation requests chosen by the candidate. */
  accommodations: string[];
  accommodationNote: string;
  /** Candidate decides whether accommodation requests are shared. */
  shareAccommodations: boolean;
  matchScore: number;
  nextStep: string;
  interviewDate?: string;
  interviewTime?: string;
  interviewLocation?: string;
  interviewFormat?: string;
  /** Video-call URL supplied by the employer once an interview is scheduled. */
  interviewMeetingLink?: string | undefined;
  accommodationsConfirmed?: boolean;
  emailSubject?: string;
  emailSnippet?: string;
  jobTitle?: string | undefined;
  company?: string | undefined;
  city?: string | undefined;
  workMode?: string | undefined;
};

/** Guest/demo-only sample applications. Never persisted or shown to signed-in users. */
export const DEMO_APPLICATIONS: Application[] = [
  {
    jobId: "j1",
    status: "Interview",
    date: "1 day ago",
    resumeName: "Sample_Frontend_Resume.pdf",
    coverLetter:
      "Frontend Engineer passionate about building accessible and barrier-free web experiences.",
    accommodations: [
      "Screen-reader-compatible assessment",
      "Remote interview",
      "Additional assessment time",
    ],
    accommodationNote:
      "Require screen-reader accessible live coding environment and 15 mins setup time.",
    shareAccommodations: true,
    matchScore: 92,
    nextStep: "Sample demo: Technical Interview preview.",
    interviewDate: "2026-10-08",
    interviewTime: "15:00 - 15:45 IST",
    interviewLocation: "Google Meet",
    interviewFormat: "Remote (Google Meet with Live Captions)",
    accommodationsConfirmed: true,
  },
];

/** Career GPS types */
export type CareerAssessment = {
  education: string;
  degree: string;
  skills: string[];
  experience: string;
  interests: string[];
  careerGoals: string;
  preferredWorkMode: string;
  preferredLocation: string;
};

export type CareerPathRecommendation = {
  title: string;
  fitScore: number;
  why: string;
  relevantSkills: string[];
  skillsToDevelop: string[];
  nextAction: string;
};

export type SkillGapItem = {
  skill: string;
  status: "strong" | "develop" | "unknown";
};

export type SkillGapAnalysis = {
  careerTitle: string;
  strongSkills: SkillGapItem[];
  skillsToDevelop: SkillGapItem[];
};

export type RoadmapMilestone = {
  id: string;
  week: number;
  title: string;
  whatToDo: string;
  whyItMatters: string;
  expectedOutcome: string;
  status: "not_started" | "in_progress" | "completed";
};

export type CareerRoadmap = {
  careerTitle: string;
  milestones: RoadmapMilestone[];
};

export type CareerReadiness = {
  careerTitle: string;
  readinessScore: number;
  strongestSkill: string;
  topSkillGap: string;
  milestonesCompleted: number;
  totalMilestones: number;
  nextAction: string;
};

export type PortfolioProject = {
  title: string;
  skillsPracticed: string[];
  projectGoal: string;
  recommendedFeatures: string[];
  expectedOutcome: string;
};

export type InterviewQuestion = {
  id: string;
  question: string;
  category: string;
};

export type InterviewFeedback = {
  technicalRelevance: number;
  completeness: number;
  structure: number;
  feedback: string;
  howToImprove: string;
};

export type InterviewSession = {
  careerTitle: string;
  questions: InterviewQuestion[];
  currentQuestionIndex: number;
  answers: Record<string, string>;
  feedback: InterviewFeedback | null;
};

export type FeedbackAnswer = "Yes" | "Partially" | "No";

/** Employer inclusion action plan (Phase 6). */
export const ACTION_STATUSES = ["not_started", "in_progress", "completed"] as const;
export type ActionStatus = (typeof ACTION_STATUSES)[number];
export const ACTION_STATUS_LABEL: Record<ActionStatus, string> = {
  not_started: "Not Started",
  in_progress: "In Progress",
  completed: "Completed",
};

export type ActionItem = {
  id: string;
  label: string;
  status: ActionStatus;
};

export const FEEDBACK_CATEGORIES = [
  { key: "application", label: "Application" },
  { key: "interview", label: "Interview" },
  { key: "communication", label: "Communication" },
  { key: "assessment", label: "Assessment" },
] as const;
export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number]["key"];

export const FEEDBACK_BARRIERS = [
  "Screen-reader issue",
  "Keyboard accessibility issue",
  "Captioning issue",
  "Inaccessible assessment",
  "Communication barrier",
  "Missing accessibility information",
  "Other",
] as const;

/**
 * Accessibility feedback about a hiring process. Only aggregated ratings are
 * ever shown on an employer profile — never an individual submission.
 */
export type Feedback = {
  id: string;
  jobId: string;
  company: string;
  date: string;
  ratings: Partial<Record<FeedbackCategory, number>>;
  barriers: string[];
  note: string;
  /** Anonymous by default: no candidate name is stored with the submission. */
  anonymous: boolean;
  status: "Recorded";
};

type State = {
  theme: "dark" | "light";
  setTheme: (t: "dark" | "light") => void;
  toggleTheme: () => void;
  highContrast: boolean;
  setHighContrast: (v: boolean) => void;
  fontSize: FontSize;
  setFontSize: (v: FontSize) => void;
  motion: MotionPref;
  setMotion: (v: MotionPref) => void;
  savedJobs: string[];
  toggleSaved: (id: string) => void;
  isSaved: (id: string) => boolean;
  profile: Profile;
  saveProfile: (p: Profile) => void;
  profileCompletion: number;
  applications: Application[];
  apply: (app: Omit<Application, "status" | "date" | "nextStep"> & { nextStep?: string }) => void;
  setApplicationStatus: (jobId: string, status: ApplicationStatus, nextStep?: string) => void;
  setInterviewMeetingLink: (jobId: string, meetingLink: string) => void;
  hasApplied: (jobId: string) => boolean;
  getApplication: (jobId: string) => Application | undefined;
  employerJobs: Job[];
  publicJobsLoaded: boolean;
  addEmployerJob: (job: Job) => void;
  updateEmployerJob: (job: Job) => void;
  feedback: Feedback[];
  addFeedback: (f: Omit<Feedback, "id" | "date" | "status">) => void;
  hasFeedback: (jobId: string) => boolean;
  allJobs: Job[];
  findJob: (id: string) => Job | undefined;
  /* Career GPS */
  careerAssessment: CareerAssessment | null;
  saveCareerAssessment: (a: CareerAssessment) => void;
  careerDiscoveries: CareerPathRecommendation[];
  setCareerDiscoveries: (d: CareerPathRecommendation[]) => void;
  selectedCareer: string;
  setSelectedCareer: (c: string) => void;
  skillGap: SkillGapAnalysis | null;
  setSkillGap: (g: SkillGapAnalysis) => void;
  roadmap: CareerRoadmap | null;
  setRoadmap: (r: CareerRoadmap) => void;
  updateMilestoneStatus: (id: string, status: RoadmapMilestone["status"]) => void;
  portfolioProject: PortfolioProject | null;
  setPortfolioProject: (p: PortfolioProject) => void;
  interviewSession: InterviewSession | null;
  setInterviewSession: (s: InterviewSession) => void;
  updateInterviewAnswer: (questionId: string, answer: string) => void;
  setInterviewFeedback: (f: InterviewFeedback) => void;
  /* Phase 6 — Inclusion Intelligence */
  actionPlans: Record<string, ActionItem[]>;
  setActionItems: (company: string, items: ActionItem[]) => void;
  setActionStatus: (company: string, itemId: string, status: ActionStatus) => void;
  /* Disability & Multi-Modal Accessibility Features */
  dyslexiaFont: boolean;
  setDyslexiaFont: (v: boolean) => void;
  lineSpacing: LineSpacing;
  setLineSpacing: (v: LineSpacing) => void;
  reducedDistraction: boolean;
  setReducedDistraction: (v: boolean) => void;
  liveCaptions: boolean;
  setLiveCaptions: (v: boolean) => void;
  captionText: string;
  setCaptionText: (text: string) => void;
  activePreset: AccessibilityPreset;
  applyPreset: (preset: AccessibilityPreset) => void;
  voiceAssistantOpen: boolean;
  setVoiceAssistantOpen: (v: boolean) => void;
  readingRuler: boolean;
  setReadingRuler: (v: boolean) => void;
  readingRulerHeight: number;
  setReadingRulerHeight: (v: number) => void;
  ttsRate: number;
  setTtsRate: (v: number) => void;
  accessUpdates: Record<string, AccessFeature[]>;
  updateJobAccess: (jobId: string, keys: AccessFeature[]) => void;
  isEmployerMode: boolean;
  setIsEmployerMode: (v: boolean) => void;
  gestureConfig: GestureConfig;
  setGestureConfig: React.Dispatch<React.SetStateAction<GestureConfig>>;
  setGestureEnabled: (enabled: boolean) => void;
  eyeTrackingConfig: EyeTrackingConfig;
  setEyeTrackingConfig: React.Dispatch<React.SetStateAction<EyeTrackingConfig>>;
  setEyeTrackingEnabled: (enabled: boolean) => void;
  voiceNavConfig: VoiceNavConfig;
  setVoiceNavConfig: React.Dispatch<React.SetStateAction<VoiceNavConfig>>;
  setVoiceNavEnabled: (enabled: boolean) => void;
  /** One master switch for eye gaze, Hand mode and voice together. */
  handsFreeEnabled: boolean;
  setHandsFreeEnabled: (enabled: boolean) => void;
  /** Which of the three inputs participate when hands-free is on. */
  handsFreeInputs: HandsFreeInputs;
  setHandsFreeInput: (input: keyof HandsFreeInputs, enabled: boolean) => void;
};

const Ctx = createContext<State | null>(null);
const KEY = "accesspath:state:v5";

function read<T>(fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    // Clear out any old v4/v3 state that had stuck "blind" / "vision" mode or dark high contrast
    try {
      const oldKeys = ["accesspath:state:v4", "accesspath:state:v3", "accesspath:state:v2"];
      for (const oldKey of oldKeys) {
        const oldRaw = window.localStorage.getItem(oldKey);
        if (oldRaw) {
          try {
            const oldData = JSON.parse(oldRaw);
            // If old data had stuck blind preset or high contrast, clean it
            if (oldData.activePreset === "blind" || oldData.highContrast) {
              oldData.activePreset = "custom";
              oldData.highContrast = false;
              if (oldData.fontSize === "x-large") oldData.fontSize = "medium";
            }
            if (!window.localStorage.getItem(KEY)) {
              window.localStorage.setItem(
                KEY,
                JSON.stringify({
                  ...fallback,
                  ...oldData,
                  activePreset: "custom",
                  highContrast: false,
                }),
              );
            }
          } catch {
            void 0;
          }
          window.localStorage.removeItem(oldKey);
        }
      }
    } catch {
      void 0;
    }

    const raw = window.localStorage.getItem(KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return { ...fallback, ...parsed };
  } catch {
    return fallback;
  }
}

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [theme, setTheme] = useState<"dark" | "light">("light");
  const [highContrast, setHighContrast] = useState(false);
  const [fontSize, setFontSize] = useState<FontSize>("medium");
  const [motion, setMotion] = useState<MotionPref>("normal");
  const [savedJobs, setSavedJobs] = useState<string[]>([]);
  const [profile, setProfile] = useState<Profile>(EMPTY_PROFILE);
  const [applications, setApplications] = useState<Application[]>([]);
  const [employerJobs, setEmployerJobs] = useState<Job[]>([]);
  const [publicJobsLoaded, setPublicJobsLoaded] = useState(false);
  const [feedback, setFeedback] = useState<Feedback[]>([]);
  /* Disability & Multi-Modal Accessibility Features */
  const [dyslexiaFont, setDyslexiaFont] = useState(false);
  const [lineSpacing, setLineSpacing] = useState<LineSpacing>("normal");
  const [reducedDistraction, setReducedDistraction] = useState(false);
  const [liveCaptions, setLiveCaptions] = useState(false);
  const [captionText, setCaptionText] = useState("");
  const [activePreset, setActivePresetState] = useState<AccessibilityPreset>("custom");
  const [voiceAssistantOpen, setVoiceAssistantOpen] = useState(false);
  const [readingRuler, setReadingRuler] = useState(false);
  const [readingRulerHeight, setReadingRulerHeight] = useState(60);
  const [ttsRate, setTtsRate] = useState(1);
  const [gestureConfig, setGestureConfig] = useState<GestureConfig>(() => ({
    ...DEFAULT_GESTURE_CONFIG,
  }));
  const [eyeTrackingConfig, setEyeTrackingConfig] = useState<EyeTrackingConfig>(() => ({
    ...DEFAULT_EYE_TRACKING_CONFIG,
    enabled: false,
  }));
  const [voiceNavConfig, setVoiceNavConfig] = useState<VoiceNavConfig>(() => ({
    ...DEFAULT_VOICE_NAV_CONFIG,
  }));
  const [handsFreeEnabled, setHandsFreeEnabledState] = useState(false);
  const [handsFreeInputs, setHandsFreeInputs] = useState<HandsFreeInputs>({
    ...DEFAULT_HANDS_FREE_INPUTS,
  });
  const handsFreeEnabledRef = useRef(false);
  handsFreeEnabledRef.current = handsFreeEnabled;
  const handsFreeInputsRef = useRef(handsFreeInputs);
  handsFreeInputsRef.current = handsFreeInputs;
  /* Career GPS */
  const [careerAssessment, setCareerAssessment] = useState<CareerAssessment | null>(null);
  const [careerDiscoveries, setCareerDiscoveries] = useState<CareerPathRecommendation[]>([]);
  const [selectedCareer, setSelectedCareer] = useState("");
  const [skillGap, setSkillGap] = useState<SkillGapAnalysis | null>(null);
  const [roadmap, setRoadmap] = useState<CareerRoadmap | null>(null);
  const [portfolioProject, setPortfolioProject] = useState<PortfolioProject | null>(null);
  const [interviewSession, setInterviewSession] = useState<InterviewSession | null>(null);
  const [actionPlans, setActionPlans] = useState<Record<string, ActionItem[]>>({});
  const [accessUpdates, setAccessUpdates] = useState<Record<string, AccessFeature[]>>({});
  const [isEmployerMode, setIsEmployerMode] = useState(false);

  useEffect(() => {
    const s = read({
      theme: "light" as "dark" | "light",
      highContrast: false,
      fontSize: "medium" as FontSize,
      savedJobs: [] as string[],
      profile: EMPTY_PROFILE,
      applications: [] as Application[],
      employerJobs: [] as Job[],
      feedback: [] as Feedback[],
      motion: "normal" as MotionPref,
      dyslexiaFont: false,
      lineSpacing: "normal" as LineSpacing,
      reducedDistraction: false,
      liveCaptions: false,
      activePreset: "custom" as AccessibilityPreset,
      readingRuler: false,
      readingRulerHeight: 60,
      ttsRate: 1,
      careerAssessment: null as CareerAssessment | null,
      careerDiscoveries: [] as CareerPathRecommendation[],
      selectedCareer: "",
      skillGap: null as SkillGapAnalysis | null,
      roadmap: null as CareerRoadmap | null,
      portfolioProject: null as PortfolioProject | null,
      interviewSession: null as InterviewSession | null,
      actionPlans: {} as Record<string, ActionItem[]>,
      accessUpdates: {} as Record<string, AccessFeature[]>,
      isEmployerMode: false,
      gestureConfig: DEFAULT_GESTURE_CONFIG as GestureConfig,
      eyeTrackingConfig: DEFAULT_EYE_TRACKING_CONFIG as EyeTrackingConfig,
      voiceNavConfig: DEFAULT_VOICE_NAV_CONFIG as VoiceNavConfig,
      handsFreeInputs: DEFAULT_HANDS_FREE_INPUTS as HandsFreeInputs,
    });
    // Sensors always start off. The previous session's master switch is not
    // restored, so a camera or microphone never starts without a fresh choice.
    setHandsFreeEnabledState(false);
    // Only one input is allowed, so an older saved state with several inputs on
    // keeps the first one in priority order: Hand mode, then eye gaze, then voice.
    const savedInputs = { ...DEFAULT_HANDS_FREE_INPUTS, ...(s.handsFreeInputs ?? {}) };
    const selectedInput = savedInputs.gesture
      ? "gesture"
      : savedInputs.eye
        ? "eye"
        : savedInputs.voice
          ? "voice"
          : null;
    setHandsFreeInputs({
      eye: selectedInput === "eye",
      gesture: selectedInput === "gesture",
      voice: selectedInput === "voice",
    });
    if (s.gestureConfig) {
      setGestureConfig({
        ...DEFAULT_GESTURE_CONFIG,
        ...s.gestureConfig,
        // SECURITY: Always force enabled=false on load. The camera must never
        // auto-start from persisted settings — the user must opt-in each session.
        enabled: false,
      });
    }
    if (s.eyeTrackingConfig) {
      setEyeTrackingConfig({
        ...DEFAULT_EYE_TRACKING_CONFIG,
        ...s.eyeTrackingConfig,
        // SECURITY: Always force enabled=false on load.
        enabled: false,
        // The feature-model estimator was reverted: it won a small validation
        // split but compressed the vertical range in real use. Keep the old
        // calibration surface unless the user explicitly chose the model.
        estimatorPreference:
          s.eyeTrackingConfig.estimatorPreference === "model" ? "model" : "legacy",
        // The old edge bands are back; the right-edge rail is opt-in again.
        scrollRailEnabled: false,
        magicPointingEnabled: false,
      });
    }
    if (s.voiceNavConfig) {
      setVoiceNavConfig({
        ...DEFAULT_VOICE_NAV_CONFIG,
        ...s.voiceNavConfig,
        // Microphone requires explicit activation or preset selection each session
        enabled: false,
        // Plain commands work when voice is on. Questions and confirmations
        // still need the wake phrase or a clear yes.
        wakeWordRequired: false,
      });
    }
    setTheme(s.theme ?? "light");
    setHighContrast(s.highContrast ?? false);
    setFontSize(s.fontSize ?? "medium");
    setMotion(s.motion ?? "normal");
    setDyslexiaFont(s.dyslexiaFont ?? false);
    setLineSpacing(s.lineSpacing ?? "normal");
    setReducedDistraction(s.reducedDistraction ?? false);
    setLiveCaptions(s.liveCaptions ?? false);
    setActivePresetState(s.activePreset ?? "custom");
    setReadingRuler(s.readingRuler ?? false);
    setReadingRulerHeight(s.readingRulerHeight ?? 60);
    setTtsRate(s.ttsRate ?? 1);
    setSavedJobs(s.savedJobs);
    setProfile({ ...EMPTY_PROFILE, ...s.profile });
    // Applications are loaded from the authenticated server account. Do not
    // reuse the older shared-browser/demo records from localStorage.
    setApplications([]);
    setEmployerJobs(s.employerJobs);
    setFeedback(s.feedback);
    setCareerAssessment(s.careerAssessment);
    setCareerDiscoveries(s.careerDiscoveries);
    setSelectedCareer(s.selectedCareer);
    setSkillGap(s.skillGap);
    setRoadmap(s.roadmap);
    setPortfolioProject(s.portfolioProject);
    setInterviewSession(s.interviewSession);
    setActionPlans(s.actionPlans);
    setAccessUpdates(s.accessUpdates);
    setIsEmployerMode(s.isEmployerMode ?? false);
    setHydrated(true);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function loadPublicJobs() {
      try {
        const { listPublicJobs } = await import("./jobs.functions");
        const res = await listPublicJobs({ data: undefined });
        if (!cancelled && res.ok && Array.isArray(res.jobs)) {
          const { employerJobToJob } = await import("./jobs-data");
          const converted = res.jobs.map(employerJobToJob);
          setEmployerJobs((prev) => {
            const serverIds = new Set(converted.map((j) => j.id));
            const localOnly = prev.filter((j) => !serverIds.has(j.id));
            return [...converted, ...localOnly];
          });
        }
      } catch {
        // Fall back gracefully to local/demo state
      } finally {
        if (!cancelled) setPublicJobsLoaded(true);
      }
    }
    void loadPublicJobs();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    window.localStorage.setItem(
      KEY,
      JSON.stringify({
        theme,
        highContrast,
        fontSize,
        motion,
        dyslexiaFont,
        lineSpacing,
        reducedDistraction,
        liveCaptions,
        activePreset,
        readingRuler,
        readingRulerHeight,
        ttsRate,
        savedJobs,
        profile,
        applications,
        employerJobs,
        feedback,
        careerAssessment,
        careerDiscoveries,
        selectedCareer,
        skillGap,
        roadmap,
        portfolioProject,
        interviewSession,
        actionPlans,
        accessUpdates,
        isEmployerMode,
        gestureConfig,
        eyeTrackingConfig,
        voiceNavConfig,
        handsFreeInputs,
      }),
    );
  }, [
    hydrated,
    theme,
    highContrast,
    fontSize,
    motion,
    dyslexiaFont,
    lineSpacing,
    reducedDistraction,
    liveCaptions,
    activePreset,
    readingRuler,
    readingRulerHeight,
    ttsRate,
    savedJobs,
    profile,
    applications,
    employerJobs,
    feedback,
    careerAssessment,
    careerDiscoveries,
    selectedCareer,
    skillGap,
    roadmap,
    portfolioProject,
    interviewSession,
    actionPlans,
    accessUpdates,
    isEmployerMode,
    gestureConfig,
    eyeTrackingConfig,
    voiceNavConfig,
    handsFreeInputs,
  ]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    // High contrast uses the dark palette, so both classes stay in sync.
    document.documentElement.classList.toggle("dark", theme === "dark" || highContrast);
    document.documentElement.classList.toggle("hc", highContrast);
    document.documentElement.dataset["fontSize"] = fontSize;
    document.documentElement.dataset["motion"] = motion;
  }, [theme, highContrast, fontSize, motion]);

  const toggleSaved = useCallback((id: string) => {
    setSavedJobs((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [id, ...prev]));
  }, []);

  const profileCompletion = useMemo(() => {
    const checks = [
      profile.name,
      profile.headline,
      profile.skills.length > 0,
      profile.education,
      profile.experience,
      profile.experienceBand,
      profile.careerInterests,
      profile.certifications,
      profile.preferredLocation,
      profile.workPreference,
      profile.resumeName || profile.resumeText,
    ];
    const done = checks.filter(Boolean).length;
    return Math.round((done / checks.length) * 100);
  }, [profile]);

  const allJobs = useMemo(() => {
    const base = [...employerJobs, ...JOBS];
    // Employer transparency updates flow straight to future candidates. Updates
    // always appear as "Employer provided" — never as Verified.
    return base.map((j) => {
      const extra = accessUpdates[j.id];
      if (!extra?.length) return j;
      return {
        ...j,
        access: Array.from(new Set([...j.access, ...extra])),
        accessUpdated: true,
      } as Job;
    });
  }, [employerJobs, accessUpdates]);

  const applyPreset = useCallback((preset: AccessibilityPreset) => {
    setActivePresetState(preset);
    if (preset === "blind") {
      // Screen Reader mode: dark high-contrast palette, large text, calm motion,
      // roomier lines and a quieter page. Subtitles stay on for spoken audio cues.
      setHighContrast(true);
      setFontSize("large");
      setMotion("reduced");
      setLineSpacing("relaxed");
      setReducedDistraction(true);
      setLiveCaptions(true);
      setDyslexiaFont(false);
      setReadingRuler(false);
    } else if (preset === "motor") {
      setHighContrast(false);
      setFontSize("large");
      setMotion("reduced");
      setLineSpacing("normal");
      setReducedDistraction(false);
      setLiveCaptions(false);
      setDyslexiaFont(false);
      setReadingRuler(false);
      setVoiceAssistantOpen(false);
      setHandsFreeEnabledState(true);
      handsFreeEnabledRef.current = true;
      handsFreeInputsRef.current = { eye: false, gesture: false, voice: true };
      setHandsFreeInputs({ eye: false, gesture: false, voice: true });
      setEyeTrackingConfig((c) => ({ ...c, enabled: false }));
      setVoiceNavConfig((c) => ({
        ...c,
        enabled: true,
        wakeWordRequired: false,
        showNumberedBadges: true,
      }));
      // Motor mode is intentionally voice-first. Do not activate the camera or
      // require hand movement from people with limited or no hand mobility.
      setGestureConfig((c) => ({ ...c, enabled: false }));
    } else if (preset === "deaf") {
      // Hearing mode: captions on, everything else back to a calm default.
      setLiveCaptions(true);
      setHighContrast(false);
      setDyslexiaFont(false);
      setMotion("normal");
      setFontSize("medium");
      setLineSpacing("normal");
      setReducedDistraction(false);
      setReadingRuler(false);
    } else if (preset === "cognitive") {
      // Focus mode: easier reading and fewer visual distractions.
      setDyslexiaFont(true);
      setMotion("reduced");
      setFontSize("large");
      setLineSpacing("relaxed");
      setReducedDistraction(true);
      setLiveCaptions(false);
      setHighContrast(false);
      setReadingRuler(false);
    } else if (preset === "custom") {
      // Full reset, so no setting from an earlier preset stays behind.
      setHighContrast(false);
      setFontSize("medium");
      setMotion("normal");
      setDyslexiaFont(false);
      setLineSpacing("normal");
      setReducedDistraction(false);
      setLiveCaptions(false);
      setReadingRuler(false);
      setVoiceAssistantOpen(false);
      setVoiceNavConfig((c) => ({ ...c, enabled: false, showNumberedBadges: false }));
    }
  }, []);

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.dataset["dyslexia"] = dyslexiaFont ? "true" : "false";
  }, [dyslexiaFont]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.dataset["lineSpacing"] = lineSpacing;
  }, [lineSpacing]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.dataset["reducedDistraction"] = reducedDistraction ? "true" : "false";
  }, [reducedDistraction]);

  // Hand mode and eye gaze never share the camera: enabling one disables the
  // other at the state level, which stops its stream and listeners.
  const setGestureEnabled = useCallback((enabled: boolean) => {
    if (enabled) {
      handsFreeEnabledRef.current = true;
      setHandsFreeEnabledState(true);
      handsFreeInputsRef.current = { eye: false, gesture: true, voice: false };
      setHandsFreeInputs({ eye: false, gesture: true, voice: false });
      setEyeTrackingConfig((c) => ({ ...c, enabled: false }));
      setVoiceNavConfig((c) => ({ ...c, enabled: false }));
    }
    setGestureConfig((c) => ({ ...c, enabled }));
  }, []);

  const setEyeTrackingEnabled = useCallback((enabled: boolean) => {
    if (enabled) {
      handsFreeEnabledRef.current = true;
      setHandsFreeEnabledState(true);
      handsFreeInputsRef.current = { eye: true, gesture: false, voice: false };
      setHandsFreeInputs({ eye: true, gesture: false, voice: false });
      setGestureConfig((c) => ({ ...c, enabled: false }));
      setVoiceNavConfig((c) => ({ ...c, enabled: false }));
    }
    setEyeTrackingConfig((c) => ({ ...c, enabled }));
  }, []);

  const setHandsFreeInput = useCallback((input: keyof HandsFreeInputs, enabled: boolean) => {
    const { inputs, disabled } = applyInputExclusivity(handsFreeInputsRef.current, input, enabled);
    setHandsFreeInputs(inputs);
    handsFreeInputsRef.current = inputs;

    for (const key of disabled) {
      if (key === "eye") setEyeTrackingConfig((c) => ({ ...c, enabled: false }));
      if (key === "gesture") setGestureConfig((c) => ({ ...c, enabled: false }));
      if (key === "voice") setVoiceNavConfig((c) => ({ ...c, enabled: false }));
    }

    if (!handsFreeEnabledRef.current) return;
    if (input === "eye") setEyeTrackingConfig((c) => ({ ...c, enabled }));
    if (input === "gesture") setGestureConfig((c) => ({ ...c, enabled }));
    if (input === "voice") setVoiceNavConfig((c) => ({ ...c, enabled }));
  }, []);

  const setHandsFreeEnabled = useCallback((enabled: boolean) => {
    handsFreeEnabledRef.current = enabled;
    setHandsFreeEnabledState(enabled);
    const inputs = handsFreeInputsRef.current;
    setGestureConfig((c) => ({ ...c, enabled: enabled && inputs.gesture }));
    setEyeTrackingConfig((c) => ({ ...c, enabled: enabled && inputs.eye }));
    setVoiceNavConfig((c) => ({ ...c, enabled: enabled && inputs.voice }));
  }, []);

  const setVoiceNavEnabled = useCallback((enabled: boolean) => {
    if (enabled) {
      handsFreeEnabledRef.current = true;
      setHandsFreeEnabledState(true);
      handsFreeInputsRef.current = { eye: false, gesture: false, voice: true };
      setHandsFreeInputs({ eye: false, gesture: false, voice: true });
      setGestureConfig((c) => ({ ...c, enabled: false }));
      setEyeTrackingConfig((c) => ({ ...c, enabled: false }));
    }
    setVoiceNavConfig((c) => ({ ...c, enabled }));
  }, []);

  const value: State = {
    isEmployerMode,
    setIsEmployerMode,
    gestureConfig,
    setGestureConfig,
    setGestureEnabled,
    eyeTrackingConfig,
    setEyeTrackingConfig,
    setEyeTrackingEnabled,
    voiceNavConfig,
    setVoiceNavConfig,
    setVoiceNavEnabled,
    handsFreeEnabled,
    setHandsFreeEnabled,
    handsFreeInputs,
    setHandsFreeInput,
    theme,
    setTheme,
    toggleTheme: () => {
      // The theme button doubles as an escape hatch from the black high-contrast
      // preset: the first click restores the normal light palette.
      if (highContrast) {
        setTheme("light");
      } else {
        setTheme((t) => (t === "dark" ? "light" : "dark"));
      }
      setHighContrast(false);
      setActivePresetState((preset) => (preset === "blind" ? "custom" : preset));
    },
    highContrast,
    setHighContrast,
    fontSize,
    setFontSize,
    motion,
    setMotion,
    dyslexiaFont,
    setDyslexiaFont,
    lineSpacing,
    setLineSpacing,
    reducedDistraction,
    setReducedDistraction,
    liveCaptions,
    setLiveCaptions,
    captionText,
    setCaptionText,
    activePreset,
    applyPreset,
    voiceAssistantOpen,
    setVoiceAssistantOpen,
    readingRuler,
    setReadingRuler,
    readingRulerHeight,
    setReadingRulerHeight,
    ttsRate,
    setTtsRate,
    savedJobs,
    toggleSaved,
    isSaved: (id) => savedJobs.includes(id),
    profile,
    saveProfile: setProfile,
    profileCompletion,
    applications,
    apply: (app) =>
      setApplications((prev) =>
        prev.some((a) => a.jobId === app.jobId)
          ? prev
          : [
              {
                ...app,
                status: "Applied" as ApplicationStatus,
                date: new Date().toISOString().slice(0, 10),
                nextStep: app.nextStep ?? "Employer review — you'll see status changes here.",
              },
              ...prev,
            ],
      ),
    setApplicationStatus: (jobId, status, nextStep) =>
      setApplications((prev) =>
        prev.map((a) =>
          a.jobId === jobId ? { ...a, status, nextStep: nextStep ?? NEXT_STEPS[status] } : a,
        ),
      ),
    setInterviewMeetingLink: (jobId, meetingLink) =>
      setApplications((prev) =>
        prev.map((a) =>
          a.jobId === jobId ? { ...a, interviewMeetingLink: meetingLink.trim() } : a,
        ),
      ),
    hasApplied: (jobId) => applications.some((a) => a.jobId === jobId),
    getApplication: (jobId) => applications.find((a) => a.jobId === jobId),
    employerJobs,
    publicJobsLoaded,
    addEmployerJob: (job) => setEmployerJobs((prev) => [job, ...prev]),
    updateEmployerJob: (job) =>
      setEmployerJobs((prev) => prev.map((existing) => (existing.id === job.id ? job : existing))),
    feedback,
    addFeedback: (f) =>
      setFeedback((prev) => [
        {
          ...f,
          id: `${f.jobId}-${Date.now()}`,
          date: new Date().toISOString().slice(0, 10),
          status: "Recorded" as const,
        },
        ...prev,
      ]),
    hasFeedback: (jobId) => feedback.some((f) => f.jobId === jobId),
    allJobs,
    findJob: (id) => allJobs.find((j) => j.id === id),
    /* Career GPS */
    careerAssessment,
    saveCareerAssessment: setCareerAssessment,
    careerDiscoveries,
    setCareerDiscoveries,
    selectedCareer,
    setSelectedCareer,
    skillGap,
    setSkillGap,
    roadmap,
    setRoadmap,
    updateMilestoneStatus: (id, status) =>
      setRoadmap((prev) =>
        prev
          ? {
              ...prev,
              milestones: prev.milestones.map((m) => (m.id === id ? { ...m, status } : m)),
            }
          : prev,
      ),
    portfolioProject,
    setPortfolioProject,
    interviewSession,
    setInterviewSession,
    updateInterviewAnswer: (questionId, answer) =>
      setInterviewSession((prev) =>
        prev ? { ...prev, answers: { ...prev.answers, [questionId]: answer } } : prev,
      ),
    setInterviewFeedback: (feedback) =>
      setInterviewSession((prev) => (prev ? { ...prev, feedback } : prev)),
    /* Phase 6 */
    actionPlans,
    setActionItems: (company, items) => setActionPlans((prev) => ({ ...prev, [company]: items })),
    setActionStatus: (company, itemId, status) =>
      setActionPlans((prev) => ({
        ...prev,
        [company]: (prev[company] ?? []).map((a) => (a.id === itemId ? { ...a, status } : a)),
      })),
    accessUpdates,
    updateJobAccess: (jobId, keys) =>
      setAccessUpdates((prev) => ({
        ...prev,
        [jobId]: Array.from(new Set([...(prev[jobId] ?? []), ...keys])),
      })),
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const NEXT_STEPS: Record<ApplicationStatus, string> = {
  Applied: "Employer review — you'll see status changes here.",
  "Under Review": "The hiring team is reviewing your profile and resume.",
  Shortlisted: "Expect an interview invitation with format and accessibility details.",
  Interview: "Confirm your interview slot and any accommodation you requested.",
  Offer: "Review the offer details and respond to the employer.",
  Rejected: "Not this time. Your match insights can guide the next application.",
};

export function useAppState() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useAppState must be used inside AppStateProvider");
  return ctx;
}
