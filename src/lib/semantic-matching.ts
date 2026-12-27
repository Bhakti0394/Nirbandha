/**
 * Candidate-side semantic recommendations. The model identifies supported skill
 * relationships, not scores or hiring decisions. No access needs or identity
 * fields are accepted by this contract.
 */
export const SEMANTIC_JOB_LIMIT = 10;
export const SEMANTIC_SKILL_LIMIT = 40;
export const SEMANTIC_REQUIREMENT_LIMIT = 20;

export type SemanticRequest = {
  skills: string[];
  jobs: { required: string[]; preferred: string[] }[];
};

export type SemanticPair = {
  requirement: number;
  skill: number;
  relation: "equivalent" | "transferable";
};

export type SemanticJob = { job: number; pairs: SemanticPair[] };

export type SemanticResult =
  | { source: "gemini"; jobs: SemanticJob[] }
  | { source: "rules"; reason: string };

function labels(values: readonly string[], limit: number): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(
    (value) => value.length > 0 && value.length <= 80 && !/[@\r\n]|https?:\/\//i.test(value),
  ))].slice(0, limit);
}

/** The raw resume and all private profile fields stay on the device. */
export function buildSemanticRequest(
  skills: readonly string[],
  jobs: readonly { requiredSkills: string[]; preferredSkills: string[] }[],
): SemanticRequest {
  return {
    skills: labels(skills, SEMANTIC_SKILL_LIMIT),
    jobs: jobs.slice(0, SEMANTIC_JOB_LIMIT).map((job) => ({
      required: labels(job.requiredSkills, SEMANTIC_REQUIREMENT_LIMIT),
      preferred: labels(job.preferredSkills, SEMANTIC_REQUIREMENT_LIMIT),
    })),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validIndex(value: unknown, length: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value < length;
}

/** Reject the entire batch if a model invents indices, duplicates or relations. */
export function parseSemanticResponse(raw: string, input: SemanticRequest): SemanticJob[] | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || !Array.isArray(parsed["jobs"]) ||
        parsed["jobs"].length !== input.jobs.length) return null;
    const seen = new Set<number>();
    const result: SemanticJob[] = [];
    for (const row of parsed["jobs"] as unknown[]) {
      if (!isRecord(row) || !validIndex(row["job"], input.jobs.length) ||
          seen.has(row["job"]) || !Array.isArray(row["pairs"])) return null;
      const job = input.jobs[row["job"]]!;
      const length = job.required.length + job.preferred.length;
      if (row["pairs"].length > length) return null;
      const used = new Set<number>();
      const pairs: SemanticPair[] = [];
      for (const pair of row["pairs"] as unknown[]) {
        if (!isRecord(pair) || !validIndex(pair["requirement"], length) ||
            !validIndex(pair["skill"], input.skills.length) || used.has(pair["requirement"]) ||
            (pair["relation"] !== "equivalent" && pair["relation"] !== "transferable")) return null;
        const requirement = [...job.required, ...job.preferred][pair["requirement"]]!;
        const skill = input.skills[pair["skill"]]!;
        // Explicitly prevent a common false equivalence even if the model asserts it.
        const normalized = [skill, requirement].map((v) => v.toLowerCase().replace(/[^a-z]/g, ""));
        if (normalized.includes("java") && normalized.includes("javascript")) return null;
        used.add(pair["requirement"]);
        pairs.push({ requirement: pair["requirement"], skill: pair["skill"], relation: pair["relation"] });
      }
      seen.add(row["job"]);
      result.push({ job: row["job"], pairs });
    }
    return result.sort((a, b) => a.job - b.job);
  } catch {
    return null;
  }
}

export type BaselineMatch = {
  total: number;
  skills: number;
  experience: number;
  career: number;
  workPreference: number;
  educationBonus: number;
  required: string[];
  preferred: string[];
  matchedRequired: string[];
  matchedPreferred: string[];
};

export type SkillEvidence = { requirement: string; skill: string; relation: SemanticPair["relation"] };
export type SemanticRank = {
  job: number;
  score: number;
  evidence: SkillEvidence[];
  missing: string[];
};

/** Preserve direct skill matches; credit transferable skill evidence only partially.
 * Unknown/unsupported requirements earn no additional credit. The result is an
 * advisory job-fit estimate, not a qualification or employer selection decision.
 */
export function rankSemanticMatches(
  input: SemanticRequest,
  result: SemanticResult,
  baselines: readonly BaselineMatch[],
): SemanticRank[] {
  return baselines.map((base, job): SemanticRank => {
    const request = input.jobs[job];
    const analysis = result.source === "gemini" ? result.jobs.find((row) => row.job === job) : undefined;
    const required = new Map(base.matchedRequired.map((skill) => [skill, 1]));
    const preferred = new Map(base.matchedPreferred.map((skill) => [skill, 1]));
    const evidence: SkillEvidence[] = [];
    for (const pair of analysis?.pairs ?? []) {
      if (!request) continue;
      const isRequired = pair.requirement < request.required.length;
      const requirement = isRequired
        ? request.required[pair.requirement]
        : request.preferred[pair.requirement - request.required.length];
      const skill = input.skills[pair.skill];
      if (!requirement || !skill) continue;
      const original = (isRequired ? base.required : base.preferred).find((item) => item.trim() === requirement);
      if (!original) continue;
      const coverage = isRequired ? required : preferred;
      const weight = pair.relation === "equivalent" ? 1 : 0.5;
      if ((coverage.get(original) ?? 0) >= weight) continue;
      coverage.set(original, weight);
      evidence.push({ requirement: original, skill, relation: pair.relation });
    }
    const sum = (values: Map<string, number>) => [...values.values()].reduce((a, b) => a + b, 0);
    const semanticSkills = Math.round(Math.min(100,
      sum(required) / Math.max(base.required.length, 1) * 90 +
      sum(preferred) / Math.max(base.preferred.length, 1) * 15,
    ));
    const score = analysis && evidence.length
      ? Math.max(base.total, Math.min(100, Math.round(
          Math.max(base.skills, semanticSkills) * 0.45 + base.experience * 0.2 +
          base.career * 0.2 + base.workPreference * 0.15,
        ) + base.educationBonus))
      : base.total;
    return { job, score, evidence, missing: base.required.filter((skill) => (required.get(skill) ?? 0) < 1) };
  }).sort((a, b) => b.score - a.score || a.job - b.job);
}
