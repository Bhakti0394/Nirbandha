import { describe, expect, it } from "vitest";
import { EMPTY_PROFILE } from "@/lib/app-state";
import { detectBiasInText, findBiasDetails, removeBiasDetail } from "@/lib/resume-bias-check";

describe("Fair resume check detectors", () => {
  it("finds date of birth and age details", () => {
    expect(detectBiasInText("DOB: 12/04/1998")[0]?.category).toBe("birth");
    expect(detectBiasInText("Date of Birth: 1 Jan 1998")[0]?.category).toBe("birth");
    expect(detectBiasInText("Age: 24")[0]?.category).toBe("birth");
    expect(detectBiasInText("24 years old")[0]?.category).toBe("birth");
  });

  it("finds marital status, religion, caste, family names and health details", () => {
    expect(detectBiasInText("Married")[0]?.category).toBe("marital");
    expect(detectBiasInText("Religion: Hindu")[0]?.category).toBe("religion");
    expect(detectBiasInText("Caste: OBC")[0]?.category).toBe("caste");
    expect(detectBiasInText("Father's Name: Ramesh Rao")[0]?.category).toBe("family");
    expect(detectBiasInText("D/o Suresh Kumar")[0]?.category).toBe("family");
    expect(detectBiasInText("Blood group: B+")[0]?.category).toBe("health");
    expect(detectBiasInText("I have a disability")[0]?.category).toBe("health");
  });

  it("does not flag normal job text", () => {
    expect(detectBiasInText("Built a single-page application in React")).toEqual([]);
    expect(detectBiasInText("Built an age verification system for payments")).toEqual([]);
    expect(detectBiasInText("Managed a team of 5 engineers")).toEqual([]);
    expect(detectBiasInText("Community engagement volunteer")).toEqual([]);
    expect(detectBiasInText("Accessibility audit for a healthcare app")).toEqual([]);
    expect(detectBiasInText("Disability inclusion workshop facilitator")).toEqual([]);
    expect(detectBiasInText("Reduced page load time by 40%")).toEqual([]);
  });

  it("finds and removes two details from the resume draft", () => {
    const profile = { ...EMPTY_PROFILE, education: "DOB: 12/04/1998, Married" };
    const findings = findBiasDetails(profile);
    expect(findings).toHaveLength(2);
    expect(findings.map((f) => f.category).sort()).toEqual(["birth", "marital"]);

    let next = profile;
    for (const finding of findings) next = removeBiasDetail(next, finding);
    expect(next.education).toBe("");
    expect(findBiasDetails(next)).toEqual([]);
  });

  it("keeps other text when it removes a matching detail", () => {
    const profile = { ...EMPTY_PROFILE, experience: "Married\nBuilt accessible web apps" };
    const finding = findBiasDetails(profile)[0]!;
    const next = removeBiasDetail(profile, finding);
    expect(next.experience).toBe("Built accessible web apps");
  });
});
