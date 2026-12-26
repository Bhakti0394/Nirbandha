import { createFileRoute, redirect } from "@tanstack/react-router";
import { readSession } from "@/lib/auth.functions";

export const Route = createFileRoute("/")({
  loader: async () => {
    try {
      const res = await readSession({ data: {} });
      if (res?.user) {
        throw redirect({ to: res.user.role === "employer" ? "/employer" : "/dashboard" });
      }
    } catch (error) {
      if (error && typeof error === "object" && "to" in (error as object)) throw error;
    }
    throw redirect({ to: "/login" });
  },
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
  component: () => null,
});