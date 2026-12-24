import type { Profile } from "./app-state";

/**
 * Fair resume check. Runs fully on the device and never stores or sends text.
 *
 * The rules look for labelled or clearly personal details only, so normal job
 * text such as "single-page application" or "age verification system" stays
 * clean.
 */

export type BiasCategory = "birth" | "marital" | "religion" | "caste" | "family" | "health";

export type BiasField =
  "name" | "headline" | "location" | "education" | "experience" | "certifications" | "skills";

export type BiasMatch = {
  category: BiasCategory;
  label: string;
  reason: string;
  match: string;
};

export type BiasFinding = BiasMatch & { id: string; field: BiasField };

export const FAIR_CHECK_CLEAN =
  "No bias-prone details found. Your resume is ready for a skills-first review.";
export const DISABILITY_NOTE =
  "You never need to share a disability to use Nirbandha or to apply. Sharing is your choice.";

type Rule = { category: BiasCategory; label: string; reason: string; patterns: RegExp[] };

const RULES: Rule[] = [
  {
    category: "birth",
    label: "Date of birth or age",
    reason: "Age can cause age bias. Your skills and work show what you can do.",
    patterns: [
      /\b(?:d\.?\s?o\.?\s?b\.?|date\s+of\s+birth|birth\s*date|born\s+on)\b(?:\s*[:\-–]?\s*(?:\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{4}-\d{2}-\d{2}|[A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4}|\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4}))?/gi,
      /\bage\s*[:\-–]\s*\d{1,2}\b/gi,
      /\bage\s+(?:is\s+)?\d{1,2}\b/gi,
      /\b\d{1,2}\s*(?:years?|yrs?)\s*old\b/gi,
    ],
  },
  {
    category: "marital",
    label: "Marital status",
    reason:
      "Marital status is personal and can cause bias. It is not needed to review your skills.",
    patterns: [
      /\b(?:marital\s+status|married|unmarried|divorced|widowed|widow|separated)\b/gi,
      /\bstatus\s*[:\-–]\s*(?:single|married|divorced|widowed)\b/gi,
    ],
  },
  {
    category: "religion",
    label: "Religion",
    reason: "Religion is personal and can cause bias. It is not needed to review your skills.",
    patterns: [
      /\b(?:religion|religious\s+beliefs?|hindu|hinduism|muslim|islam|christian|christianity|catholic|sikh|sikhism|buddhist|buddhism|jain|jainism|parsi|zoroastrian)\b/gi,
    ],
  },
  {
    category: "caste",
    label: "Caste or community",
    reason:
      "Caste and community are personal and can cause bias. They are not needed to review your skills.",
    patterns: [
      /\b(?:caste|sub-?caste|scheduled\s+(?:caste|tribe)|obc|creamy\s+layer|general\s+category|ews\s+category)\b/gi,
      /\bcommunity\s*[:\-–]/gi,
    ],
  },
  {
    category: "family",
    label: "Parents' or spouse's name",
    reason:
      "Parents' or spouse's names can reveal caste, religion, or marital status. They are not needed on a resume.",
    patterns: [
      /\b(?:father|mother|husband|wife|spouse|guardian)(?:'s|s')?\s*(?:name)?\s*[:\-–]/gi,
      /\b(?:s\/o|d\/o|w\/o|son\s+of|daughter\s+of|wife\s+of)\b/gi,
      /\bparents\s*[:\-–]/gi,
    ],
  },
  {
    category: "health",
    label: "Health or disability",
    reason:
      "Health and disability details are private. You never need to share them to use Nirbandha or to apply.",
    patterns: [
      /\b(?:i\s+(?:have|am)\s+(?:a\s+)?(?:disability|disabled)|person\s+with\s+(?:a\s+)?disabilit(?:y|ies)|living\s+with\s+(?:a\s+)?disabilit(?:y|ies)|disabilit(?:y|ies)\s*[:\-–]|disabled|differently\s+abled|physically\s+challenged|health\s+(?:condition|status|issues?)|medical\s+(?:condition|history)|chronic\s+(?:illness|disease)|blood\s+group|mental\s+(?:illness|health)|wheelchair\s+user|hearing\s+impaired|visually\s+impaired|low\s+vision)\b/gi,
    ],
  },
];

/** Pure text scan. Returns one match per rule, longest match first, no overlap. */
export function detectBiasInText(text: string): BiasMatch[] {
  if (!text) return [];
  const found: BiasMatch[] = [];
  for (const rule of RULES) {
    const matches: string[] = [];
    for (const pattern of rule.patterns) {
      const flags = pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`;
      const regex = new RegExp(pattern.source, flags);
      for (const hit of text.matchAll(regex)) {
        const value = hit[0].replace(/\s+/g, " ").trim();
        if (!value) continue;
        if (matches.some((item) => item.toLowerCase() === value.toLowerCase())) continue;
        matches.push(value);
      }
    }
    // Drop a match that sits inside a longer match of the same rule.
    const unique = matches.filter(
      (value, index) =>
        !matches.some(
          (other, otherIndex) =>
            otherIndex !== index &&
            other.length > value.length &&
            other.toLowerCase().includes(value.toLowerCase()),
        ),
    );
    for (const match of unique) {
      found.push({ category: rule.category, label: rule.label, reason: rule.reason, match });
    }
  }
  return found;
}

function stripMatch(text: string, match: string): string {
  if (!text || !match) return text;
  const escaped = match.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const without = text.replace(new RegExp(escaped, "gi"), " ");
  return without
    .split("\n")
    .map((line) =>
      line
        .replace(/[ \t]+/g, " ")
        .replace(/^[\s,;:|\-–—]+|[\s,;:|\-–—]+$/g, "")
        .trim(),
    )
    .filter((line) => line !== "")
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Scans the text parts of the resume draft (the builder has no photo field). */
export function findBiasDetails(profile: Profile): BiasFinding[] {
  const segments: [BiasField, string][] = [
    ["name", profile.displayName || profile.name],
    ["headline", profile.headline],
    ["location", profile.preferredLocation],
    ["education", profile.education],
    ["experience", profile.experience],
    ["certifications", profile.certifications],
    ...profile.skills.map((skill): [BiasField, string] => ["skills", skill]),
  ];
  const findings = new Map<string, BiasFinding>();
  for (const [field, text] of segments) {
    for (const match of detectBiasInText(text)) {
      const id = `${field}:${match.category}:${match.match.toLowerCase()}`;
      if (!findings.has(id)) findings.set(id, { ...match, id, field });
    }
  }
  return Array.from(findings.values());
}

/** Deletes the found text from the resume draft. */
export function removeBiasDetail(profile: Profile, finding: BiasFinding): Profile {
  const strip = (value: string) => stripMatch(value, finding.match);
  switch (finding.field) {
    case "name":
      return { ...profile, name: strip(profile.name), displayName: strip(profile.displayName) };
    case "headline":
      return { ...profile, headline: strip(profile.headline) };
    case "location":
      return { ...profile, preferredLocation: strip(profile.preferredLocation) };
    case "education":
      return { ...profile, education: strip(profile.education) };
    case "experience":
      return { ...profile, experience: strip(profile.experience) };
    case "certifications":
      return { ...profile, certifications: strip(profile.certifications) };
    case "skills":
      return {
        ...profile,
        skills: profile.skills.map(strip).filter((skill) => skill.trim() !== ""),
      };
    default:
      return profile;
  }
}
