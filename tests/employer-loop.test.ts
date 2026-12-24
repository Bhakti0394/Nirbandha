import { describe, it, expect } from "vitest";
import { buildPassport, SOURCE_LABELS } from "@/lib/passport";
import { JOBS, type AccessStatement, type Job } from "@/lib/jobs-data";
import {
  answerPassportSentence,
  containsProfanity,
  containsLink,
  isOverQuestionRateLimit,
  outcomeToStatement,
  relativeTime,
  stripHtml,
  validateAnswerText,
  validateQuestionText,
  validateStatementNote,
} from "@/lib/loop";

const baseJob = (): Job => ({ ...JOBS[0]!, access: [] });

function statement(overrides: Partial<AccessStatement>): AccessStatement {
  return {
    jobId: "job-1",
    needKey: "keyboard_friendly",
    state: "yes",
    statedBy: "employer-1",
    statedAt: "2026-12-22T10:00:00.000Z",
    origin: "employer_form",
    ...overrides,
  };
}

describe("buildPassport with AccessStatement", () => {
  it("maps yes from the employer form to Met with Employer statement and the stated date", () => {
    const passport = buildPassport(["keyboard_friendly"], {
      ...baseJob(),
      accessStatements: [statement({ state: "yes" })],
    });
    const entry = passport.entries[0]!;
    expect(entry.outcome).toBe("met");
    expect(entry.source).toBe("employer_statement");
    expect(entry.sourceLabel).toBe("Employer statement");
    expect(entry.dateLabel).toBe("22 December 2026");
    expect(entry.date).toBe("2026-12-22T10:00:00.000Z");
    expect(entry.sourceLabel.toLowerCase()).not.toContain("verified");
    expect(passport.met).toBe(1);
    expect(passport.met).toBe(1);
  });

  it("maps no from the employer form to Not met", () => {
    const passport = buildPassport(["keyboard_friendly"], {
      ...baseJob(),
      accessStatements: [statement({ state: "no", statedAt: "2026-12-20T10:00:00.000Z" })],
    });
    const entry = passport.entries[0]!;
    expect(entry.outcome).toBe("not_met");
    expect(entry.sourceLabel).toBe("Employer statement");
    expect(entry.dateLabel).toBe("20 December 2026");
    expect(passport.notMet).toBe(1);
    expect(passport.met).toBe(0);
  });

  it("maps not_sure to Unknown and keeps the source and date", () => {
    const passport = buildPassport(["quiet_workspace"], {
      ...baseJob(),
      accessStatements: [
        statement({
          needKey: "quiet_workspace",
          state: "not_sure",
          note: "Checking with facilities",
        }),
      ],
    });
    const entry = passport.entries[0]!;
    expect(entry.outcome).toBe("unknown");
    expect(entry.source).toBe("employer_statement");
    expect(entry.sourceLabel).toBe("Employer statement");
    expect(entry.dateLabel).toBe("22 December 2026");
    expect(entry.sourceNote).toBe("Checking with facilities");
    expect(passport.unknown).toBe(1);
  });

  it("treats a missing statement as Unknown with source not stated", () => {
    const passport = buildPassport(["keyboard_friendly"], baseJob());
    expect(passport.entries[0]!.outcome).toBe("unknown");
    expect(passport.entries[0]!.source).toBe("not_stated");
    expect(passport.met).toBe(0);
  });

  it("maps an employer answer with outcome met to Met, source Employer answered", () => {
    const passport = buildPassport(["keyboard_friendly"], {
      ...baseJob(),
      accessStatements: [
        statement({
          state: "yes",
          origin: "employer_answer",
          questionId: "q-1",
          statedAt: "2026-12-24T09:00:00.000Z",
        }),
      ],
    });
    const entry = passport.entries[0]!;
    expect(entry.outcome).toBe("met");
    expect(entry.source).toBe("employer_answered");
    expect(entry.sourceLabel).toBe("Employer answered");
    expect(SOURCE_LABELS.employer_answered).toBe("Employer answered");
    expect(entry.dateLabel).toBe("24 December 2026");
    expect(entry.statement?.questionId).toBe("q-1");
  });

  it("maps an employer answer with outcome not_met to Not met, source Employer answered", () => {
    const passport = buildPassport(["keyboard_friendly"], {
      ...baseJob(),
      accessStatements: [statement({ state: "no", origin: "employer_answer", questionId: "q-2" })],
    });
    const entry = passport.entries[0]!;
    expect(entry.outcome).toBe("not_met");
    expect(entry.sourceLabel).toBe("Employer answered");
    expect(passport.notMet).toBe(1);
  });

  it("leaves the statement unchanged for outcome no_change", () => {
    // outcomeToStatement returns null for no_change, so the stored statement stays.
    expect(outcomeToStatement("no_change")).toBeNull();
    const existing = statement({ state: "not_sure", origin: "employer_form" });
    const passport = buildPassport(["keyboard_friendly"], {
      ...baseJob(),
      accessStatements: [existing],
    });
    expect(passport.entries[0]!.outcome).toBe("unknown");
    expect(passport.entries[0]!.source).toBe("employer_statement");
    expect(passport.entries[0]!.statement).toEqual(existing);
  });

  it("increases the confirmed count by exactly one when one need turns Met", () => {
    const needs = ["keyboard_friendly", "captioned_meetings", "remote_work"] as const;
    const before = buildPassport(needs, {
      ...baseJob(),
      workMode: "On-site",
      access: [],
      accessStatements: [
        statement({ needKey: "captioned_meetings", state: "yes" }),
        statement({ needKey: "keyboard_friendly", state: "not_sure" }),
      ],
    });
    const after = buildPassport(needs, {
      ...baseJob(),
      workMode: "On-site",
      access: [],
      accessStatements: [
        statement({ needKey: "captioned_meetings", state: "yes" }),
        statement({
          needKey: "keyboard_friendly",
          state: "yes",
          origin: "employer_answer",
          questionId: "q-1",
        }),
      ],
    });
    expect(before.met).toBe(1);
    expect(after.met).toBe(2);
    expect(after.met - before.met).toBe(1);
    expect(after.met).toBe(2);
  });

  it("never uses the word verified in any source label", () => {
    for (const label of Object.values(SOURCE_LABELS)) {
      expect(label.toLowerCase()).not.toContain("verified");
    }
  });
});

describe("question and answer validation", () => {
  it("strips HTML and accepts a normal question", () => {
    const result = validateQuestionText("<b>Do you</b> offer captions?");
    expect(result).toEqual({ ok: true, value: "Do you offer captions?" });
    expect(stripHtml("<script>alert(1)</script>Hello")).toBe("alert(1) Hello");
  });

  it("rejects empty, short and too long questions", () => {
    expect(validateQuestionText("").ok).toBe(false);
    expect(validateQuestionText("Hi").ok).toBe(false);
    expect(validateQuestionText("a".repeat(501)).ok).toBe(false);
    expect(validateQuestionText("a".repeat(500)).ok).toBe(true);
  });

  it("blocks links with a short reason", () => {
    const result = validateQuestionText("See https://example.com/job for details");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("Links are not allowed in questions.");
    expect(containsLink("check example.com")).toBe(true);
    expect(containsLink("captions in meetings")).toBe(false);
  });

  it("filters basic profanity in questions and answers", () => {
    expect(containsProfanity("this is shit")).toBe(true);
    expect(containsProfanity("classic shift pattern")).toBe(false);
    expect(validateQuestionText("What a shit process").ok).toBe(false);
    expect(validateAnswerText("fuck off").ok).toBe(false);
  });

  it("validates answers as plain text up to 600 characters", () => {
    expect(validateAnswerText("<p>Yes, we do.</p>")).toEqual({ ok: true, value: "Yes, we do." });
    expect(validateAnswerText("").ok).toBe(false);
    expect(validateAnswerText("x".repeat(601)).ok).toBe(false);
    expect(validateAnswerText("x".repeat(600)).ok).toBe(true);
  });

  it("truncates statement notes to 200 characters", () => {
    expect(validateStatementNote("a".repeat(250)).length).toBe(200);
    expect(validateStatementNote(undefined)).toBe("");
  });

  it("applies the asking rate limits (5 per job per day, 20 per day total)", () => {
    expect(isOverQuestionRateLimit({ jobToday: 4, today: 4 })).toBe(false);
    expect(isOverQuestionRateLimit({ jobToday: 5, today: 5 })).toBe(true);
    expect(isOverQuestionRateLimit({ jobToday: 2, today: 20 })).toBe(true);
  });

  it("builds the live inbox sentence", () => {
    expect(
      answerPassportSentence({
        needKey: "keyboard_friendly",
        outcome: "met",
        dateLabel: "22 Dec 2026",
      }),
    ).toBe(
      'Keyboard-friendly application will show Met to every candidate, with source "Employer answered, 22 Dec 2026".',
    );
    expect(
      answerPassportSentence({
        needKey: "keyboard_friendly",
        outcome: "no_change",
        dateLabel: "22 Dec 2026",
      }),
    ).toContain("does not change");
  });

  it("formats relative time", () => {
    const now = Date.parse("2026-12-24T12:00:00.000Z");
    expect(relativeTime("2026-12-24T11:55:00.000Z", now)).toBe("5 minutes ago");
    expect(relativeTime("2026-12-24T07:00:00.000Z", now)).toBe("5 hours ago");
    expect(relativeTime("2026-12-22T12:00:00.000Z", now)).toBe("2 days ago");
  });
});
