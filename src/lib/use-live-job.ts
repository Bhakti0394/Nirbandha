import { useEffect, useRef, useState } from "react";
import { getPublicJob } from "./jobs.functions";
import { isOpenEmployerJob } from "./job-availability";
import type { Job } from "./jobs-data";
import { usePolling } from "./use-polling";

type Availability = { id: string; state: "loading" | "open" | "closed" | "error"; job: Job | null };
export function useLiveJob(id: string, initial?: Job | null) {
  const [result, setResult] = useState<Availability>(() => ({
    id, state: initial && isOpenEmployerJob(initial) ? "open" : "loading", job: initial ?? null,
  }));
  const generation = useRef(0);
  useEffect(() => {
    const version = ++generation.current;
    setResult({ id, state: initial && isOpenEmployerJob(initial) ? "open" : "loading", job: initial ?? null });
    return () => { if (generation.current === version) ++generation.current; };
  }, [id, initial]);
  usePolling(async () => {
    const version = generation.current;
    try {
      const response = await getPublicJob({ data: { jobId: id } });
      if (generation.current !== version) return;
      const job = response.ok && response.job && isOpenEmployerJob(response.job) ? response.job : null;
      setResult({ id, state: job ? "open" : "closed", job });
    } catch {
      if (generation.current === version) setResult(previous => ({ id, state: "error", job: previous.id === id ? previous.job : null }));
    }
  });
  return result.id === id ? result : { id, state: "loading" as const, job: null };
}
