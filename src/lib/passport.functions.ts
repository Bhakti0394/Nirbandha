import { createServerFn } from "@tanstack/react-start";
import { answerNeedSchema, requestNeedSchema, scanSchema, voteSchema } from "./passport.server";
import { z } from "zod";

/**
 * Server functions for the Accessibility Passport, trust evidence and the
 * application-page scan. The browser never decides whether an answer is stored
 * or what an audit found.
 */

export const requestAccessNeed = createServerFn({ method: "POST" })
  .validator((data: unknown) => requestNeedSchema.parse(data))
  .handler(async ({ data }) => {
    const { requestAccessNeedHandler } = await import("./passport.server");
    return requestAccessNeedHandler(data);
  });

export const answerAccessNeed = createServerFn({ method: "POST" })
  .validator((data: unknown) => answerNeedSchema.parse(data))
  .handler(async ({ data }) => {
    const { answerAccessNeedHandler } = await import("./passport.server");
    return answerAccessNeedHandler(data);
  });

export const voteAccessAnswer = createServerFn({ method: "POST" })
  .validator((data: unknown) => voteSchema.parse(data))
  .handler(async ({ data }) => {
    const { voteAccessAnswerHandler } = await import("./passport.server");
    return voteAccessAnswerHandler(data);
  });

export const getJobAccessDetail = createServerFn({ method: "GET" })
  .validator((data: unknown) => z.object({ jobId: z.string().min(1).max(200) }).parse(data))
  .handler(async ({ data }) => {
    const { getJobAccessDetailHandler } = await import("./passport.server");
    return getJobAccessDetailHandler(data.jobId);
  });

export const getEmployerAccessInsights = createServerFn({ method: "POST" })
  .validator(() => ({}))
  .handler(async () => {
    const { getEmployerAccessInsightsHandler } = await import("./passport.server");
    return getEmployerAccessInsightsHandler();
  });

export const scanApplicationPage = createServerFn({ method: "POST" })
  .validator((data: unknown) => scanSchema.parse(data))
  .handler(async ({ data }) => {
    const { scanApplicationPageHandler } = await import("./passport.server");
    return scanApplicationPageHandler(data);
  });
