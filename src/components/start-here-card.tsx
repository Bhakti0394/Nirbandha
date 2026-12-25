import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Check } from "lucide-react";
import { useAppState } from "@/lib/app-state";
import { normalisePrefs } from "@/lib/prefs";
import { nextStartHereStep, readProgress, startHereSteps } from "@/lib/first-run";

/**
 * "Start here" card for the dashboard. It shows the four steps of the
 * Nirbandha story, ticks the steps done from real progress, highlights the
 * current step, and gives one button for the next step. It always stays on the
 * dashboard, so the page layout does not change as progress is made.
 */
export function StartHereCard() {
  const { profile, applications } = useAppState();
  const [progress, setProgress] = useState(() => readProgress());

  useEffect(() => {
    const refresh = () => setProgress(readProgress());
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, []);

  const hasNeeds = normalisePrefs(profile.accessibilityPreferences).length > 0;
  const steps = startHereSteps({
    hasNeeds,
    sawJobs: progress.sawJobs,
    askedEmployer: progress.askedEmployer,
    applied: applications.length > 0,
  });
  const current = nextStartHereStep(steps);

  return (
    <section
      aria-labelledby="start-here-heading"
      data-start-here="true"
      className="mx-auto w-full max-w-7xl px-5 pt-6 sm:px-8"
    >
      <div className="nb-card nb-mint-panel p-5 sm:p-6">
        <p className="text-base font-semibold uppercase tracking-[0.12em] text-brand-ink">
          Start here
        </p>
        <h2
          id="start-here-heading"
          className="mt-1 font-serif text-2xl font-normal text-foreground sm:text-3xl"
        >
          {current ? "Your next step" : "You did all four steps"}
        </h2>
        <ol className="mt-4 grid gap-[8px] sm:grid-cols-2">
          {steps.map((step) => {
            const isCurrent = current?.id === step.id;
            return (
              <li
                key={step.id}
                aria-current={isCurrent ? "step" : undefined}
                className={`flex items-center gap-[8px] rounded-2xl border px-3 py-2 text-base ${
                  isCurrent
                    ? "border-brand bg-card font-semibold text-foreground"
                    : "border-border/70 bg-card/60 text-foreground"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`flex size-6 shrink-0 items-center justify-center rounded-full ${
                    step.done
                      ? "bg-brand text-brand-foreground"
                      : "border border-brand bg-card text-brand-ink"
                  }`}
                >
                  {step.done ? <Check className="size-4" strokeWidth={2.4} /> : null}
                </span>
                <span>{step.title}</span>
                <span className="sr-only">{step.done ? "Done" : "Not done yet"}</span>
              </li>
            );
          })}
        </ol>
        <div className="mt-4">
          {current ? (
            current.to === "/jobs" ? (
              <Link
                to="/jobs"
                search={{ q: "" }}
                className="nb-btn-primary inline-flex min-h-[48px] items-center gap-[8px] rounded-full px-5 text-base font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {current.cta}
                <ArrowRight aria-hidden="true" className="size-4" strokeWidth={1.8} />
              </Link>
            ) : (
              <Link
                to="/profile"
                className="nb-btn-primary inline-flex min-h-[48px] items-center gap-[8px] rounded-full px-5 text-base font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {current.cta}
                <ArrowRight aria-hidden="true" className="size-4" strokeWidth={1.8} />
              </Link>
            )
          ) : (
            <Link
              to="/jobs"
              search={{ q: "" }}
              className="nb-btn-primary inline-flex min-h-[48px] items-center gap-[8px] rounded-full px-5 text-base font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Browse jobs
              <ArrowRight aria-hidden="true" className="size-4" strokeWidth={1.8} />
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}
