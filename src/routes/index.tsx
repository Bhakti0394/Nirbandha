import { createFileRoute } from "@tanstack/react-router";
import { HomeDashboard } from "@/components/home-dashboard";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Nirbandha — Work, without barriers." },
      {
        name: "description",
        content:
          "Know before you apply. Every job shows which of your access needs it meets, who said so, and when. Ask the employer, and the answer is public.",
      },
      { property: "og:title", content: "Nirbandha — Work, without barriers." },
      {
        property: "og:description",
        content:
          "The job platform built from the ground up for People with Disabilities. Know your accommodations before you apply.",
      },
    ],
  }),
  component: HomeDashboard,
});
