import type { Profile } from "./app-state";

export type QuestionKey =
  | "name"
  | "headline"
  | "email"
  | "preferredLocation"
  | "skills"
  | "education"
  | "experience"
  | "certifications";

export type ResumeQuestion = {
  key: QuestionKey;
  title: string;
  prompt: string;
  hint: string;
  multiline?: boolean;
};

export const QUESTIONS: ResumeQuestion[] = [
  {
    key: "name",
    title: "Your name",
    prompt: "What name should appear at the top of your resume?",
    hint: "Use the name you want employers to see.",
  },
  {
    key: "headline",
    title: "Professional headline",
    prompt: "What kind of role are you looking for, or what is your professional identity?",
    hint: "Example: Frontend developer building accessible web experiences.",
  },
  {
    key: "email",
    title: "Contact email",
    prompt: "What is the best email address for employers to contact you?",
    hint: "This is optional, but a resume is stronger with a contact method.",
  },
  {
    key: "preferredLocation",
    title: "Location",
    prompt: "What city or region should we show on the resume?",
    hint: "Example: Mumbai, Maharashtra or Remote, India.",
  },
  {
    key: "skills",
    title: "Skills",
    prompt: "What tools, technologies, or professional skills should we highlight?",
    hint: "Separate them with commas, for example: React, TypeScript, WCAG, Figma.",
  },
  {
    key: "education",
    title: "Education",
    prompt: "Tell me about your degree, institution, or relevant training.",
    hint: "Include the course, institution, and graduation year if you want.",
    multiline: true,
  },
  {
    key: "experience",
    title: "Experience and projects",
    prompt: "Tell me about a role, internship, project, or achievement you are proud of.",
    hint: "Mention what you did, tools you used, and the result. Bullet points work well.",
    multiline: true,
  },
  {
    key: "certifications",
    title: "Certifications",
    prompt: "Do you have certifications, courses, or awards to include?",
    hint: "You can skip this one if it does not apply.",
    multiline: true,
  },
];

export function buildResumeText(profile: Profile) {
  return [
    profile.displayName || profile.name,
    profile.headline,
    [profile.email, profile.preferredLocation, profile.workPreference].filter(Boolean).join(" | "),
    profile.skills.length ? `SKILLS\n${profile.skills.join(", ")}` : "",
    profile.experience ? `EXPERIENCE\n${profile.experience}` : "",
    profile.education ? `EDUCATION\n${profile.education}` : "",
    profile.certifications ? `CERTIFICATIONS\n${profile.certifications}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function answerFor(profile: Profile, key: QuestionKey) {
  return key === "skills" ? profile.skills.join(", ") : profile[key] || "";
}

export function skillsFromAnswer(value: string) {
  const withoutIntro = value
    .trim()
    .replace(
      /^(?:i(?:'m| am)?\s+)?(?:know|use|work with|am skilled in|have experience with)\s+/i,
      "",
    );

  return Array.from(
    new Set(
      withoutIntro
        .replace(/\s+(?:and|&)\s+/gi, ",")
        .split(/[,;\n•|]+/)
        .map((skill) =>
          skill
            .trim()
            .replace(/^[-–—]\s*/, "")
            .replace(/[.]+$/, ""),
        )
        .filter(Boolean),
    ),
  );
}

export function withAnswer(profile: Profile, key: QuestionKey, answer: string): Profile {
  const value = answer.trim();
  if (key === "skills") return { ...profile, skills: skillsFromAnswer(value) };

  return {
    ...profile,
    [key]: value,
    ...(key === "name" && !profile.displayName ? { displayName: value } : {}),
  };
}

export function firstUnansweredQuestion(profile: Profile) {
  const index = QUESTIONS.findIndex((item) => !answerFor(profile, item.key));
  return index === -1 ? QUESTIONS.length : index;
}
