import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const searchMock = vi.fn();

vi.mock("@tiny-fish/sdk", () => ({
  TinyFish: class {
    search = { query: searchMock };
  },
}));

async function load() {
  vi.resetModules();
  return import("../src/lib/live-jobs.server");
}

const hit = (
  over: Partial<{ title: string; url: string; snippet: string; site_name: string; date: string }>,
) => ({
  position: 1,
  title: "Accessibility QA Engineer",
  url: "https://careers.example.com/jobs/1",
  snippet: "Join our team in Mumbai.",
  site_name: "Example Careers",
  ...over,
});

describe("live jobs (Found online)", () => {
  const originalKey = process.env["TINYFISH_API_KEY"];

  beforeEach(() => {
    searchMock.mockReset();
    process.env["TINYFISH_API_KEY"] = "test-key-not-real";
  });

  afterEach(() => {
    if (originalKey === undefined) delete process.env["TINYFISH_API_KEY"];
    else process.env["TINYFISH_API_KEY"] = originalKey;
  });

  it("returns not_configured (and never calls TinyFish) when the key is missing", async () => {
    delete process.env["TINYFISH_API_KEY"];
    const { searchLiveJobsHandler } = await load();
    const res = await searchLiveJobsHandler("developer");
    expect(res.status).toBe("not_configured");
    expect(res.results).toEqual([]);
    expect(searchMock).not.toHaveBeenCalled();
  });

  it("maps results with their source links and no verified/open claims", async () => {
    searchMock.mockResolvedValue({ results: [hit({ date: "2026-11-28" })] });
    const { searchLiveJobsHandler } = await load();
    const res = await searchLiveJobsHandler("  accessibility   qa ");
    expect(res.status).toBe("ok");
    expect(res.query).toBe("accessibility qa");
    expect(res.results).toHaveLength(1);
    const [r] = res.results;
    expect(r).toMatchObject({
      title: "Accessibility QA Engineer",
      url: "https://careers.example.com/jobs/1",
      source: "Example Careers",
      host: "careers.example.com",
    });
    expect(Object.keys(r!).sort()).toEqual(["host", "id", "snippet", "source", "title", "url"]);
    expect(JSON.stringify(res)).not.toContain("test-key-not-real");
  });

  it("drops non-http(s) links, strips credentials and removes duplicates", async () => {
    searchMock.mockResolvedValue({
      results: [
        hit({ url: "javascript:alert(1)" }),
        hit({ url: "not a url" }),
        hit({ url: "ftp://files.example.com/job" }),
        hit({ url: "https://user:pass@jobs.example.com/jobs/1", title: "Support Associate" }),
        hit({ url: "https://jobs.example.com/jobs/1/", title: "Support Associate duplicate" }),
        hit({ url: "https://jobs.example.com/jobs/2", title: "Support Engineer" }),
      ],
    });
    const { searchLiveJobsHandler } = await load();
    const res = await searchLiveJobsHandler("support");
    expect(res.results.map((r) => r.title)).toEqual(["Support Associate", "Support Engineer"]);
    expect(res.results[0]!.url).toBe("https://jobs.example.com/jobs/1");
    expect(res.results[0]!.url).not.toContain("pass");
  });

  it("caps results and trims long text", async () => {
    searchMock.mockResolvedValue({
      results: Array.from({ length: 25 }, (_, i) =>
        hit({
          url: `https://jobs.example.com/jobs/${i}`,
          title: "Data Analyst",
          snippet: "x".repeat(900),
        }),
      ),
    });
    const { searchLiveJobsHandler, MAX_LIVE_RESULTS } = await load();
    const res = await searchLiveJobsHandler("data");
    expect(res.results).toHaveLength(MAX_LIVE_RESULTS);
    expect(res.results[0]!.snippet.length).toBeLessThanOrEqual(300);
  });

  it("returns an error status (not a throw) when TinyFish fails", async () => {
    searchMock.mockRejectedValue(new Error("boom"));
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { searchLiveJobsHandler } = await load();
    const res = await searchLiveJobsHandler("data");
    expect(res.status).toBe("error");
    expect(res.results).toEqual([]);
    spy.mockRestore();
  });

  it("caches successful searches briefly", async () => {
    searchMock.mockResolvedValue({ results: [hit({})] });
    const { searchLiveJobsHandler } = await load();
    await searchLiveJobsHandler("accessibility qa");
    await searchLiveJobsHandler("Accessibility  QA");
    expect(searchMock).toHaveBeenCalledTimes(1);
  });

  it("uses a general job query when the search box is empty", async () => {
    searchMock.mockResolvedValue({ results: [] });
    const { searchLiveJobsHandler } = await load();
    await searchLiveJobsHandler("");
    expect(searchMock.mock.calls[0]![0].query).toBe("India jobs apply");
    expect(searchMock.mock.calls[1]![0].include_domains).toContain("jobs.smartrecruiters.com");
  });

  it("skips resources, general job lists, and explicitly closed postings", async () => {
    searchMock.mockResolvedValue({
      results: [
        hit({ url: "https://example.com/careers", title: "Careers at Example" }),
        hit({
          url: "https://example.com/jobs/disability-resources-2026",
          title: "Disability resources for job seekers",
        }),
        hit({
          url: "https://example.com/jobs/software-engineer-jobs-in-mumbai",
          title: "Software engineer jobs in Mumbai",
        }),
        hit({ snippet: "This job has expired." }),
      ],
    });
    const { searchLiveJobsHandler } = await load();
    expect(await searchLiveJobsHandler("")).toMatchObject({ status: "ok", results: [] });
  });

  it("ranks ordinary roles by skills and city and sends cities to the provider", async () => {
    searchMock.mockResolvedValue({
      results: [
        hit({ url: "https://example.com/jobs/2", title: "Python Developer", snippet: "Delhi" }),
        hit({ url: "https://example.com/jobs/3", title: "Python Developer", snippet: "Pune" }),
        hit({ url: "https://example.com/jobs/4", title: "Support Agent", snippet: "Pune" }),
      ],
    });
    const { searchLiveJobsHandler } = await load();
    const result = await searchLiveJobsHandler("Python", ["Pune"]);
    expect(searchMock.mock.calls[0]![0].query).toContain('"Pune"');
    expect(result.results.map((r) => r.snippet)).toEqual(["Pune", "Delhi"]);
    await searchLiveJobsHandler("Python", ["Delhi"]);
    expect(searchMock).toHaveBeenCalledTimes(2);
  });

  it("keeps distinct Indeed postings and quotes only explicit accommodation wording", async () => {
    searchMock.mockResolvedValue({
      results: [
        hit({
          url: "https://in.indeed.com/viewjob?jk=1",
          title: "Python Developer",
          snippet: "We welcome applicants with disabilities.",
        }),
        hit({
          url: "https://in.indeed.com/viewjob?jk=2",
          title: "Python Engineer",
          snippet: "Reasonable accommodations are available upon request.",
        }),
        hit({
          url: "https://in.indeed.com/viewjob?jk=2&tracking=example",
          title: "Python Engineer",
        }),
      ],
    });
    const { searchLiveJobsHandler } = await load();
    const result = await searchLiveJobsHandler("Python");
    expect(result.results).toHaveLength(2);
    expect(result.results[1]?.accommodationExcerpt).toBeUndefined();
    expect(result.results[0]?.accommodationExcerpt).toBe(
      "Reasonable accommodations are available upon request.",
    );
  });

  it("uses selected support needs as search hints and prioritizes an explicit match", async () => {
    searchMock.mockResolvedValue({
      results: [
        hit({
          title: "Python Engineer",
          snippet: "Reasonable accommodations are available upon request.",
        }),
        hit({
          title: "Python Engineer",
          url: "https://careers.example.com/jobs/2",
          snippet: "We offer captioned meetings.",
        }),
      ],
    });
    const { searchLiveJobsHandler } = await load();
    await searchLiveJobsHandler("Python");
    expect(searchMock.mock.calls[0]?.[0].purpose).not.toContain("Captioned meetings");
    const result = await searchLiveJobsHandler(
      "Python",
      [],
      ["captioned_meetings", "unknown"],
      true,
    );
    expect(searchMock.mock.calls[1]?.[0].purpose).toContain("Captioned meetings");
    expect(searchMock.mock.calls[1]?.[0].purpose).not.toContain("unknown");
    expect(result.results[0]?.accommodationExcerpt).toBe("We offer captioned meetings.");
  });

  it("retries generic hits on posting sites and preserves explicit details from a direct posting", async () => {
    searchMock
      .mockResolvedValueOnce({
        results: [hit({ url: "https://example.com/careers", title: "Careers at Example" })],
      })
      .mockResolvedValueOnce({
        results: [
          hit({
            title: "Software Engineer | SmartRecruiters",
            url: "https://jobs.smartrecruiters.com/Example/744000155962366-software-engineer",
            snippet:
              "Company: Example. Location: Pune, India. Work mode: Hybrid. Posted on 2026-11-28. Candidates may request reasonable accommodations for the interview.",
          }),
          hit({
            title: "Support Agent | SmartRecruiters",
            url: "https://jobs.smartrecruiters.com/Example/744000155962367",
            snippet: "Location: Pune, India.",
          }),
        ],
      });

    const { searchLiveJobsHandler } = await load();
    const result = await searchLiveJobsHandler("software engineer Pune");
    expect(searchMock.mock.calls[1]?.[0].include_domains).toContain("jobs.smartrecruiters.com");
    expect(result.results).toHaveLength(1);
    expect(result.results[0]).toMatchObject({
      url: "https://jobs.smartrecruiters.com/Example/744000155962366-software-engineer",
      company: "Example",
      location: "Pune, India",
      workMode: "Hybrid",
      postedDate: "2026-11-28",
      accommodationExcerpt: "Candidates may request reasonable accommodations for the interview.",
    });
  });

  it("ranks selected support needs without sharing them with TinyFish by default", async () => {
    searchMock.mockResolvedValue({
      results: [
        hit({ title: "QA Engineer", snippet: "We offer flexible hours." }),
        hit({
          title: "QA Engineer",
          url: "https://careers.example.com/jobs/2",
          snippet: "We offer captioned meetings.",
        }),
      ],
    });
    const { searchLiveJobsHandler } = await load();
    const result = await searchLiveJobsHandler("QA", [], ["captioned_meetings"]);
    expect(searchMock.mock.calls[0]?.[0].purpose).not.toContain("Captioned meetings");
    expect(result.results[0]?.accommodationExcerpt).toBe("We offer captioned meetings.");
  });

  it("searches Pune or remote and shares work-support terms only on opt-in", async () => {
    searchMock.mockResolvedValue({
      results: [
        hit({
          title: "Customer Support Associate",
          snippet: "Work mode: Remote. We support voice dictation.",
        }),
      ],
    });
    const { searchLiveJobsHandler } = await load();
    const query = "customer support, Pune or remote";
    const first = await searchLiveJobsHandler(query, [], ["voice_dictation"]);
    expect(searchMock.mock.calls[0]?.[0].query).toContain('("Pune" OR remote)');
    expect(searchMock.mock.calls[0]?.[0].purpose).not.toContain("Voice dictation");
    expect(first.results[0]?.accommodationExcerpt).toBe("We support voice dictation.");
    await searchLiveJobsHandler(query, [], ["voice_dictation"], true);
    expect(searchMock.mock.calls[1]?.[0].purpose).toContain("Voice dictation");
  });
});
