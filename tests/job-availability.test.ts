import { describe, expect, it } from "vitest";
import { publishedJobSnapshot, isOpenEmployerJob } from "../src/lib/job-availability";
import type { Job } from "../src/lib/jobs-data";
const listing = (id: string, status: Job["jobStatus"], source: Job["source"] = "employer") =>
  ({ id, source, jobStatus: status }) as Job;
describe("candidate job visibility", () => {
  it("shows only approved-by-server published employer job snapshots", () => {
    expect(publishedJobSnapshot([listing("open", "published"), listing("closed", "closed"), listing("draft", "draft"), listing("sample", undefined, "static"), listing("unknown", undefined), listing("open", "published")]).map(j=>j.id)).toEqual(["open"]);
  });
  it("drops a formerly visible job when it disappears from the server snapshot", () => {
    const before = publishedJobSnapshot([listing("open", "published"), listing("closing", "published")]);
    const after = publishedJobSnapshot([listing("open", "published")]);
    expect(before.map(j=>j.id)).toEqual(["open", "closing"]);
    expect(after.map(j=>j.id)).toEqual(["open"]);
    expect(publishedJobSnapshot([])).toEqual([]);
    expect(isOpenEmployerJob(listing("closing", "closed"))).toBe(false);
  });
});
