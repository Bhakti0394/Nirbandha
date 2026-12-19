import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export const searchWebJobs = createServerFn({ method: "POST" })
  .validator((data: unknown) => z.object({ q: z.string().trim().max(120) }).parse(data))
  .handler(async ({ data }) => {
    const { searchWebJobsHandler } = await import("./web-search.server");
    return searchWebJobsHandler(data.q);
  });
