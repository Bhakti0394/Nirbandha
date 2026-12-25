import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { answerInputSchema, askQuestionSchema, answerOutcomeSchema } from "./loop";

/**
 * Server function wrappers for the employer-to-candidate loop. The browser
 * never decides who asked, what the Passport shows or whether an answer is
 * allowed: every call goes to loop.server.ts with the session cookie.
 */

export const askQuestion = createServerFn({ method: "POST" })
  .validator((data: unknown) => askQuestionSchema.parse(data))
  .handler(async ({ data }) => {
    const { askQuestionHandler } = await import("./loop.server");
    return askQuestionHandler(data);
  });

export const getJobQuestions = createServerFn({ method: "POST" })
  .validator((data: unknown) => z.object({ jobId: z.string().min(1).max(200) }).parse(data))
  .handler(async ({ data }) => {
    const { getJobQuestionsHandler } = await import("./loop.server");
    return getJobQuestionsHandler(data.jobId);
  });

export const reportQuestion = createServerFn({ method: "POST" })
  .validator((data: unknown) => z.object({ questionId: z.string().min(1).max(200) }).parse(data))
  .handler(async ({ data }) => {
    const { reportQuestionHandler } = await import("./loop.server");
    return reportQuestionHandler(data);
  });

export const getEmployerQuestions = createServerFn({ method: "POST" })
  .validator(() => ({}))
  .handler(async () => {
    const { getEmployerQuestionsHandler } = await import("./loop.server");
    return getEmployerQuestionsHandler();
  });

export const getOpenQuestionCount = createServerFn({ method: "POST" })
  .validator(() => ({}))
  .handler(async () => {
    const { getOpenQuestionCountHandler } = await import("./loop.server");
    return getOpenQuestionCountHandler();
  });

export const getLatestAnswerForMe = createServerFn({ method: "POST" })
  .validator(() => ({}))
  .handler(async () => {
    const { getLatestAnswerForMeHandler } = await import("./loop.server");
    return getLatestAnswerForMeHandler();
  });

export const saveAnswerDraft = createServerFn({ method: "POST" })
  .validator((data: unknown) =>
    z
      .object({
        questionId: z.string().min(1).max(200),
        text: z.string().max(2400),
        outcome: answerOutcomeSchema,
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { saveAnswerDraftHandler } = await import("./loop.server");
    return saveAnswerDraftHandler(data);
  });

export const publishAnswer = createServerFn({ method: "POST" })
  .validator((data: unknown) => answerInputSchema.parse(data))
  .handler(async ({ data }) => {
    const { publishAnswerHandler } = await import("./loop.server");
    return publishAnswerHandler({
      questionId: data.questionId,
      text: data.text,
      outcome: data.outcome,
      confirmedAccurate: data.confirmedAccurate ?? false,
    });
  });
