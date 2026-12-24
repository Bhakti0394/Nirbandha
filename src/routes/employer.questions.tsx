import { createFileRoute } from "@tanstack/react-router";
import { PortalGate } from "@/components/portal-gate";

export const Route = createFileRoute("/employer/questions")({
  head: () => ({ meta: [{ title: "Candidate questions — Nirbandha Employer" }] }),
  component: () => (
    <PortalGate role="employer">
      <main id="main" className="nb-page-bg min-h-screen">
        <div className="mx-auto max-w-[1240px] px-4 py-8 sm:px-6 lg:px-8">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-ink">
            Employer inbox
          </p>
          <h1 className="mt-1 font-serif text-4xl font-semibold text-foreground sm:text-5xl">
            Candidate questions
          </h1>
          <p className="mt-2 text-base text-muted-foreground">
            Your answer is public to every candidate and updates the job&apos;s Accessibility
            Passport.
          </p>
        </div>
      </main>
    </PortalGate>
  ),
});
