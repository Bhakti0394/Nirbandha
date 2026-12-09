import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const ratingSchema = z
  .object({
    application: z.number().min(1).max(5).optional(),
    interview: z.number().min(1).max(5).optional(),
    communication: z.number().min(1).max(5).optional(),
    assessment: z.number().min(1).max(5).optional(),
  })
  .default({});

export const submitAccessibilityFeedback = createServerFn({ method: "POST" })
  .validator((data: unknown) =>
    z
      .object({
        jobId: z.string().min(1),
        company: z.string().trim().min(1).max(200),
        ratings: ratingSchema,
        barriers: z.array(z.string().trim().max(120)).max(20).default([]),
        note: z.string().trim().max(2000).default(""),
        anonymous: z.boolean().default(true),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { submitFeedbackHandler } = await import("./feedback.server");
    return submitFeedbackHandler(data as Parameters<typeof submitFeedbackHandler>[0]);
  });

export const getCompanyFeedbackSummary = createServerFn({ method: "GET" })
  .validator((data: unknown) =>
    z.object({ company: z.string().trim().min(1).max(200) }).parse(data),
  )
  .handler(async ({ data }) => {
    const { getCompanyFeedbackSummaryHandler } = await import("./feedback.server");
    return getCompanyFeedbackSummaryHandler(data.company);
  });
