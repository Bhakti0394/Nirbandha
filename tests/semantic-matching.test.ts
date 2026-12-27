import { describe, expect, it } from "vitest";
import { buildSemanticRequest, parseSemanticResponse, rankSemanticMatches, type BaselineMatch, type SemanticResult } from "@/lib/semantic-matching";

const request = buildSemanticRequest(["Vue", "SQL"], [
  { requiredSkills: ["React", "SQL"], preferredSkills: [] },
  { requiredSkills: ["Python", "SQL"], preferredSkills: [] },
]);
const baseline: BaselineMatch[] = [
  { total: 58, skills: 45, experience: 100, career: 60, workPreference: 40, educationBonus: 0, required: ["React", "SQL"], preferred: [], matchedRequired: ["SQL"], matchedPreferred: [] },
  { total: 66, skills: 45, experience: 100, career: 60, workPreference: 90, educationBonus: 0, required: ["Python", "SQL"], preferred: [], matchedRequired: ["SQL"], matchedPreferred: [] },
];
const response = {
  jobs: [
    { job: 0, pairs: [{ requirement: 0, skill: 0, relation: "transferable" }] },
    { job: 1, pairs: [] },
  ],
};

describe("candidate-side semantic matching", () => {
  it("only submits bounded skill labels and job requirements, not private identity or access needs", () => {
    const job = { requiredSkills: ["React"], preferredSkills: [], title: "Developer", privateAccess: "screen reader" };
    const input = buildSemanticRequest(["Vue", "person@example.com", "https://example.com", "", ...Array.from({ length: 80 }, (_, i) => "Skill " + i)], [job]);
    expect(input.skills).toHaveLength(40);
    expect(input.skills).not.toContain("person@example.com");
    expect(input.jobs).toEqual([{ required: ["React"], preferred: [] }]);
    expect(Object.keys(input)).toEqual(["skills", "jobs"]);
  });

  it("accepts complete evidence batches and gives partial credit for transferable skills", () => {
    const jobs = parseSemanticResponse(JSON.stringify(response), request)!;
    expect(jobs).not.toBeNull();
    const ranked = rankSemanticMatches(request, { source: "gemini", jobs }, baseline);
    const first = ranked.find((row) => row.job === 0)!;
    expect(first.score).toBeGreaterThan(baseline[0]!.total);
    expect(first.evidence).toEqual([{ requirement: "React", skill: "Vue", relation: "transferable" }]);
    expect(first.missing).toEqual(["React"]);
    expect(ranked[0]!.job).toBe(0);
  });

  it("preserves direct matching and never counts partial credit as full coverage", () => {
    const jobs = parseSemanticResponse(JSON.stringify({ jobs: [
      { job: 0, pairs: [{ requirement: 0, skill: 0, relation: "equivalent" }, { requirement: 1, skill: 1, relation: "equivalent" }] },
      { job: 1, pairs: [] },
    ] }), request)!;
    const first = rankSemanticMatches(request, { source: "gemini", jobs }, baseline).find((row) => row.job === 0)!;
    expect(first.missing).toEqual([]);
    expect(first.evidence).toHaveLength(1);
    expect(first.score).toBeGreaterThan(58);
  });

  it("rejects incomplete, invented, duplicate or malformed model output", () => {
    for (const payload of [
      "not JSON",
      JSON.stringify({ jobs: [] }),
      JSON.stringify({ jobs: [response.jobs[0], response.jobs[0]] }),
      JSON.stringify({ jobs: [{ job: 0, pairs: [{ requirement: 0, skill: 99, relation: "equivalent" }] }, response.jobs[1]] }),
      JSON.stringify({ jobs: [{ job: 0, pairs: [{ requirement: 0, skill: 0, relation: "expert" }] }, response.jobs[1]] }),
      JSON.stringify({ jobs: [{ job: 0, pairs: [response.jobs[0]!.pairs[0], response.jobs[0]!.pairs[0]] }, response.jobs[1]] }),
    ]) expect(parseSemanticResponse(payload, request)).toBeNull();
  });

  it("rejects Java versus JavaScript hallucinations", () => {
    const input = buildSemanticRequest(["Java"], [{ requiredSkills: ["JavaScript"], preferredSkills: [] }]);
    expect(parseSemanticResponse(JSON.stringify({ jobs: [{ job: 0, pairs: [{ requirement: 0, skill: 0, relation: "equivalent" }] }] }), input)).toBeNull();
  });

  it("uses the original deterministic scores on every API failure and preserves all jobs", () => {
    const unavailable: SemanticResult = { source: "rules", reason: "Missing API key" };
    expect(rankSemanticMatches(request, unavailable, baseline)).toEqual([
      { job: 1, score: 66, evidence: [], missing: ["Python"] },
      { job: 0, score: 58, evidence: [], missing: ["React"] },
    ]);
  });
});
