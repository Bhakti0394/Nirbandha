import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

/* ------------------------------------------------------------------ */
/*  Shared AI helper                                                   */
/* ------------------------------------------------------------------ */

/** Safely views unknown JSON as an array of objects (never trusts the model). */
function asRecords(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value)
    ? value.filter((v): v is Record<string, unknown> => typeof v === "object" && v !== null)
    : [];
}

function asStringList(value: unknown): string[] {
  return Array.isArray(value) ? value.map(String) : [];
}

export const DEFAULT_GEMINI_MODEL = "gemini-3.8-flash";

/** Resolve the Gemini model ID from GEMINI_MODEL env var, falling back to a current default. */
export function getGeminiModel(): string {
  const configured = process.env["GEMINI_MODEL"]?.trim();
  return configured || DEFAULT_GEMINI_MODEL;
}

export async function callAI(system: string, user: string, maxTokens = 1200) {
  const key = process.env["GEMINI_API_KEY"];
  if (!key) {
    return {
      ok: false as const,
      error: "AI is not configured. Add the GEMINI_API_KEY server-side secret, then redeploy.",
    };
  }
  try {
    const model = encodeURIComponent(getGeminiModel());
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: "user", parts: [{ text: user }] }],
          generationConfig: { maxOutputTokens: maxTokens },
        }),
      },
    );
    if (!res.ok) {
      const status = res.status;
      return {
        ok: false as const,
        error:
          status === 429
            ? "AI is busy right now. Please try again in a moment."
            : status === 401 || status === 403
              ? "The Gemini API key is invalid or does not have access to this model."
              : "We couldn't reach the AI assistant right now.",
      };
    }
    const json = (await res.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    const content =
      json.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("") ?? "";
    return { ok: true as const, content };
  } catch {
    return { ok: false as const, error: "We couldn't reach the AI assistant." };
  }
}

/* ------------------------------------------------------------------ */
/*  Before You Apply                                                  */
/* ------------------------------------------------------------------ */

const briefingInput = z.object({ brief: z.string().min(1).max(6000) });

/**
 * Generates the plain-language part of the "Before you apply" panel.
 * The payload is job + skills information only — never identity, disability or
 * gender data — and protected by session auth and rate limits.
 */
export const generateApplyBriefing = createServerFn({ method: "POST" })
  .validator((data) => briefingInput.parse(data))
  .handler(async ({ data }) => {
    const { verifyAiAuthAndRateLimit } = await import("./auth.server");
    const auth = await verifyAiAuthAndRateLimit();
    if (!auth.ok) return { ok: false as const, error: auth.error };

    const system = [
      "You advise job seekers in India on an accessibility-first job platform.",
      "Write in plain, respectful, empowering language. Never mention disability, gender identity or protected characteristics.",
      "Only use facts from the provided brief. Never invent accessibility information; if something is missing, say it is not provided.",
      'Reply with JSON only: {"advice":["2 to 4 short sentences"],"question":"one question the candidate can send to HR"}',
    ].join(" ");
    const result = await callAI(system, data.brief, 900);
    if (!result.ok) return { ok: false as const, error: result.error };
    const match = result.content.match(/\{[\s\S]*\}/);
    if (!match) return { ok: false as const, error: "The AI reply could not be read." };
    const parsed = JSON.parse(match[0]) as { advice?: unknown; question?: unknown };
    const advice = Array.isArray(parsed.advice)
      ? parsed.advice
          .map((a) => String(a))
          .filter(Boolean)
          .slice(0, 4)
      : [];
    if (!advice.length) return { ok: false as const, error: "The AI reply was empty." };
    return {
      ok: true as const,
      advice,
      question: typeof parsed.question === "string" ? parsed.question : "",
    };
  });

/* ------------------------------------------------------------------ */
/*  Career GPS — AI functions                                           */
/* ------------------------------------------------------------------ */

const assessmentInput = z.object({
  profile: z.object({
    name: z.string(),
    headline: z.string(),
    skills: z.array(z.string()),
    education: z.string(),
    experience: z.string(),
    experienceBand: z.string(),
    careerInterests: z.string(),
    certifications: z.string(),
    preferredLocation: z.string(),
    workPreference: z.string(),
  }),
  additionalInfo: z.object({
    interests: z.array(z.string()),
    careerGoals: z.string(),
  }),
});

const skillGapInput = z.object({
  profileSkills: z.array(z.string()),
  careerTitle: z.string(),
});

const roadmapInput = z.object({
  careerTitle: z.string(),
  skillsToDevelop: z.array(z.string()),
});

const portfolioInput = z.object({
  careerTitle: z.string(),
  profileSkills: z.array(z.string()),
  skillsToDevelop: z.array(z.string()),
});

const interviewInput = z.object({
  careerTitle: z.string(),
  profileSkills: z.array(z.string()),
});

const accommodationInput = z.object({
  roleTitle: z.string(),
  selections: z.array(z.string()).min(1).max(30),
  note: z.string().max(500),
});

/**
 * AI Accommodation Request Assistant — drafts a concise professional
 * accommodation request. Protected by session auth and rate limits.
 */
export const generateAccommodationRequest = createServerFn({ method: "POST" })
  .validator((data) => accommodationInput.parse(data))
  .handler(async ({ data }) => {
    const { verifyAiAuthAndRateLimit } = await import("./auth.server");
    const auth = await verifyAiAuthAndRateLimit();
    if (!auth.ok) return { ok: false as const, error: auth.error };

    const system = [
      "You draft short, professional accommodation requests for job candidates in India.",
      "Use ONLY the accommodation options the candidate selected plus their optional note (covering visual, hearing/ISL, mobility, cognitive/neurodivergent, or chronic health accommodations).",
      "Never invent medical details, never diagnose anything, never mention disability status, gender or any protected identity.",
      "Write one polite sentence requesting the arrangements, then one sentence inviting the employer to suggest alternatives.",
      'Reply with JSON only: {"request":"the request text"}',
    ].join(" ");

    const brief = [
      `Role: ${data.roleTitle}`,
      `Selected accommodations: ${data.selections.join(", ")}`,
      data.note ? `Candidate note: ${data.note}` : "No additional note.",
    ].join("\n");

    const result = await callAI(system, brief, 400);
    if (!result.ok) return { ok: false as const, error: result.error };
    const match = result.content.match(/\{[\s\S]*\}/);
    if (!match) return { ok: false as const, error: "The AI reply could not be parsed." };
    const parsed = JSON.parse(match[0]) as { request?: unknown };
    const request = String(parsed["request"] ?? "").trim();
    if (!request) return { ok: false as const, error: "The AI reply was empty." };
    return { ok: true as const, request };
  });

/* ------------------------------------------------------------------ */
/*  Explainable AI — Job Match Deep Explainer                          */
/* ------------------------------------------------------------------ */

export type ExplainFallbackInput = {
  jobTitle: string;
  company: string;
  matchScore: number;
  matchedSkills: string[];
  missingSkills: string[];
  workPreference?: string | undefined;
  jobWorkMode?: string | undefined;
  accessibilityFitScore?: number | undefined;
  userQuestion?: string | undefined;
};

/** Build a deterministic explanation using only facts present in the input. */
export function buildFallbackMatchExplanation(data: ExplainFallbackInput) {
  const matchedSummary = data.matchedSkills.length
    ? `${data.matchedSkills.length} matched skill${data.matchedSkills.length === 1 ? "" : "s"} (${data.matchedSkills.join(", ")})`
    : "no direct skill matches recorded";

  const gapSummary = data.missingSkills.length
    ? `Missing or unrecorded skills: ${data.missingSkills.join(", ")}.`
    : "All listed required skills are present in your profile.";

  let workModeNote = "";
  if (data.workPreference && data.jobWorkMode) {
    if (data.workPreference === "No preference" || data.workPreference === data.jobWorkMode) {
      workModeNote = `Work mode (${data.jobWorkMode}) matches your preference.`;
    } else {
      workModeNote = `The job lists ${data.jobWorkMode} work mode, while your profile prefers ${data.workPreference}.`;
    }
  } else if (data.jobWorkMode) {
    workModeNote = `Job work mode is ${data.jobWorkMode}.`;
  }

  const fitNote =
    data.accessibilityFitScore !== undefined
      ? `Accessibility fit based on listed features: ${data.accessibilityFitScore}%.`
      : "";

  const answer = data.userQuestion
    ? `For ${data.jobTitle} at ${data.company}, your profile scored ${data.matchScore}% with ${matchedSummary}. ${gapSummary} ${workModeNote} ${fitNote}`.trim()
    : `Your ${data.matchScore}% score for ${data.jobTitle} at ${data.company} reflects ${matchedSummary}. ${gapSummary} ${workModeNote} ${fitNote}`.trim();

  const improvementTips = [
    ...data.missingSkills
      .slice(0, 2)
      .map((s) => `Add a project, coursework, or experience demonstrating ${s} if you have it.`),
    ...(data.matchedSkills.length
      ? [`Highlight concrete outcomes using ${data.matchedSkills[0]} on your resume.`]
      : [`Add your core skills to your profile so they can be matched against ${data.jobTitle}.`]),
    `Review the ${data.jobTitle} description for terminology that matches your experience.`,
  ];

  const accommodationAdvice = `You can ask ${data.company} about specific accommodations on the Accessibility Passport or include optional accommodation requests when applying for ${data.jobTitle}.`;

  return {
    answer,
    improvementTips,
    accommodationAdvice,
  };
}
const explainInput = z.object({
  jobTitle: z.string(),
  company: z.string(),
  matchScore: z.number(),
  matchedSkills: z.array(z.string()),
  missingSkills: z.array(z.string()),
  workPreference: z.string().optional(),
  jobWorkMode: z.string().optional(),
  accessibilityFitScore: z.number().optional(),
  userQuestion: z.string().optional(),
});

/**
 * AI Match Explainer — gives plain language explanations of match scoring,
 * gaps, and actionable steps to raise candidate employability.
 * Protected by session auth and rate limits.
 */
export const explainJobMatch = createServerFn({ method: "POST" })
  .validator((data) => explainInput.parse(data))
  .handler(async ({ data }) => {
    const { verifyAiAuthAndRateLimit } = await import("./auth.server");
    const auth = await verifyAiAuthAndRateLimit();
    if (!auth.ok) return { ok: false as const, error: auth.error };

    const system = [
      "You are an explainable AI career advisor on Nirbandha, an accessibility-first employment platform in India.",
      "Explain in transparent, empowering, and concrete terms why this job matches the candidate, what skills or experience gaps exist, and how the candidate can bridge them.",
      "If the user asked a specific question, directly address it first.",
      "Never mention disability identity, gender, or protected characteristics as factors in match scores.",
      'Reply with JSON only: {"answer":"Detailed friendly explanation addressing the question or match summary","improvementTips":["tip 1","tip 2","tip 3"],"accommodationAdvice":"Advice on what accommodations to discuss with the employer"}',
    ].join(" ");

    const brief = [
      `Role: ${data.jobTitle} at ${data.company}`,
      `Overall Match Score: ${data.matchScore}%`,
      `Matched Skills: ${data.matchedSkills.join(", ") || "None directly matched"}`,
      `Missing/Gap Skills: ${data.missingSkills.join(", ") || "None - all requirements met"}`,
      `Candidate Work Preference: ${data.workPreference || "Not specified"} vs Job Mode: ${data.jobWorkMode || "Not specified"}`,
      data.accessibilityFitScore !== undefined
        ? `Accessibility Fit: ${data.accessibilityFitScore}%`
        : "",
      data.userQuestion
        ? `Candidate Question: "${data.userQuestion}"`
        : "Question: Explain my match breakdown and how to improve.",
    ]
      .filter(Boolean)
      .join("\n");

    const result = await callAI(system, brief, 900);
    if (result.ok) {
      const match = result.content.match(/\{[\s\S]*\}/);
      if (match) {
        try {
          const parsed = JSON.parse(match[0]) as {
            answer?: unknown;
            improvementTips?: unknown;
            accommodationAdvice?: unknown;
          };
          return {
            ok: true as const,
            answer: String(parsed.answer ?? ""),
            improvementTips: asStringList(parsed.improvementTips),
            accommodationAdvice: String(parsed.accommodationAdvice ?? ""),
          };
        } catch {
          // continue to fallback
        }
      }
    }

    return {
      ok: true as const,
      ...buildFallbackMatchExplanation(data),
    };
  });

/* ------------------------------------------------------------------ */
/* JARVIS — read-only project-aware voice assistant                    */
/* ------------------------------------------------------------------ */

const jarvisQuestionInput = z.object({
  question: z.string().trim().min(3).max(1200),
});

type ProjectFile = { path: string; content: string };
let projectIndexPromise: Promise<ProjectFile[]> | null = null;
const FALLBACK_PROJECT_CONTEXT = `Nirbandha is a TanStack Start + React + TypeScript accessibility-first job platform.
The root app is in src/routes/__root.tsx. Main routes include jobs, dashboard, profile, applications, resume-match, employer, login, and privacy.
Voice navigation lives in src/lib/voice, including command-parser.ts, use-jarvis-voice.ts, dom-actions.ts, and jarvis-speech.ts.
Application state and persisted accessibility preferences live in src/lib/app-state.tsx. Job data and matching logic live in src/lib/jobs-data.ts and src/lib/matching.ts.
AI server functions live in src/lib/ai.functions.ts and call Gemini server-side with authentication and rate limiting. Camera features use MediaPipe for optional eye tracking and hand gestures.
Jarvis voice commands require a wake word when that safety setting is enabled. Project questions use a read-only, redacted project index and never execute arbitrary commands or expose secrets.`;

function redactProjectText(value: string): string {
  return value
    .replace(
      /(api[_-]?key|secret|token|password|authorization)\s*[:=]\s*[^\s,;]+/gi,
      "$1=[redacted]",
    )
    .replace(/(AIza[0-9A-Za-z_-]{20,})/g, "[redacted-key]");
}

async function getProjectIndex(): Promise<ProjectFile[]> {
  if (projectIndexPromise) return projectIndexPromise;

  projectIndexPromise = (async () => {
    const { readdir, readFile } = await import("node:fs/promises");
    const path = await import("node:path");
    const root = process.cwd();
    const allowed = /\.(ts|tsx|js|jsx|json|md|css|html|sh)$/i;
    const ignored = new Set(["node_modules", ".git", ".output", "dist", "build", ".next"]);
    const files: ProjectFile[] = [];

    async function visit(directory: string) {
      if (files.reduce((sum, file) => sum + file.content.length, 0) >= 180_000) return;
      for (const entry of await readdir(directory, { withFileTypes: true })) {
        if (ignored.has(entry.name) || entry.name.startsWith(".")) continue;
        const fullPath = path.join(directory, entry.name);
        if (entry.isDirectory()) {
          await visit(fullPath);
        } else if (entry.isFile() && allowed.test(entry.name)) {
          try {
            const raw = await readFile(fullPath, "utf8");
            files.push({
              path: path.relative(root, fullPath),
              content: redactProjectText(raw).slice(0, 7000),
            });
          } catch {
            // Ignore unreadable files and keep the assistant available.
          }
        }
      }
    }

    await visit(path.join(root, "src"));
    for (const fileName of [
      "package.json",
      "README.md",
      "AGENTS.md",
      "vite.config.ts",
      "tsconfig.json",
    ]) {
      try {
        const raw = await readFile(path.join(root, fileName), "utf8");
        files.push({ path: fileName, content: redactProjectText(raw).slice(0, 7000) });
      } catch {
        // Optional project files.
      }
    }
    return files;
  })();

  return projectIndexPromise;
}
