import { createFileRoute } from "@tanstack/react-router";
import { ResumeBuilder } from "@/components/resume-builder";

export type ResumeBuilderSearch = {
  start?: "speak" | "type" | "upload" | undefined;
};

export const Route = createFileRoute("/resume-builder")({
  validateSearch: (search: Record<string, unknown>): ResumeBuilderSearch => ({
    start:
      search["start"] === "speak" || search["start"] === "type" || search["start"] === "upload"
        ? search["start"]
        : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Resume Builder — Nirbandha" },
      {
        name: "description",
        content:
          "Build an ATS-friendly resume by uploading an existing file or answering guided questions.",
      },
    ],
  }),
  component: ResumeBuilderRoute,
});

function ResumeBuilderRoute() {
  const { start } = Route.useSearch();
  return <ResumeBuilder initialMode={start} />;
}
