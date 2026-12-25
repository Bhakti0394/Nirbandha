import { createFileRoute } from "@tanstack/react-router";
import { HomeDashboard } from "@/components/home-dashboard";

export const Route = createFileRoute("/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard — Nirbandha" },
      {
        name: "description",
        content:
          "Your home dashboard: latest employer answers, new roles that fit your needs, resume progress, and hands-free control.",
      },
    ],
  }),
  component: HomeDashboard,
});
