import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { AccessStrip } from "@/components/access-strip";
import { StatusChip } from "@/components/passport-status";
import { JOBS } from "@/lib/jobs-data";

const day = 24 * 60 * 60 * 1000;
const recent = new Date(Date.now() - 3 * day).toISOString();

const job = {
  ...JOBS[0]!,
  source: "employer" as const,
  postedAt: recent,
  access: ["screen_reader" as const],
  accessAnswers: [
    {
      key: "captioned_meetings" as const,
      status: "not_met" as const,
      source: "Calls run without captions",
      answeredAt: recent,
    },
  ],
};

describe("Passport status components", () => {
  it("shows met, not met and unknown with a word and an icon, not colour alone", () => {
    for (const [outcome, word] of [
      ["met", "Met"],
      ["not_met", "Not met"],
      ["unknown", "Unknown"],
    ] as const) {
      const html = renderToStaticMarkup(<StatusChip outcome={outcome} />);
      expect(html).toContain(word);
      expect(html).toContain("<svg");
      expect(html).toContain('aria-hidden="true"');
    }
  });

  it("renders the shared summary line for all three statuses", () => {
    const html = renderToStaticMarkup(
      <AccessStrip job={job} needs={["screen_reader", "captioned_meetings", "quiet_workspace"]} />,
    );
    expect(html).toContain("1 of 3 confirmed · 1 not met · 1 unknown");
    expect(html).toContain('data-passport-summary="true"');
  });

  it("shows an honest empty state when no needs are chosen", () => {
    const html = renderToStaticMarkup(<AccessStrip job={job} needs={[]} />);
    expect(html).toContain("Set your access needs to see what this role meets.");
  });

  it("shows the same summary for the same job and needs on every render path", () => {
    const needs = ["captioned_meetings", "screen_reader", "quiet_workspace"];
    const a = renderToStaticMarkup(<AccessStrip job={job} needs={needs} />);
    const b = renderToStaticMarkup(<AccessStrip job={{ ...job }} needs={needs} />);
    expect(a).toBe(b);
  });
});
