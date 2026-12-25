import { useState } from "react";
import { CheckCircle2, ChevronDown, Circle, ListChecks, MessageCircleQuestion } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ACCESS_FEATURES, type Job } from "@/lib/jobs-data";
import { prepareApplyInfo, skillsMatchInfo, type PrepareApplyInfo } from "@/lib/job-detail-view";
import type { Passport } from "@/lib/passport";
import type { Profile } from "@/lib/app-state";
import { cn } from "@/lib/utils";

/** Right-column Skills match card. Shows only the skills score. */
export function SkillsMatchCard({ profile, job }: { profile: Profile; job: Job }) {
  const info = skillsMatchInfo(profile, job);
  return (
    <section
      aria-labelledby="skills-match-heading"
      data-skills-card="true"
      className="border border-border bg-card p-5 sm:p-6"
      style={{ borderRadius: 28 }}
    >
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
        Skills match
      </p>
      <h2
        id="skills-match-heading"
        className="mt-1.5 font-serif text-[24px] font-semibold leading-tight text-foreground sm:text-[26px]"
      >
        {info.met} of {info.total} required skills
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-foreground" data-skills-missing="true">
        {info.sentence}
      </p>
      <p className="mt-3 border-t border-border pt-3 text-[13px] leading-relaxed text-muted-foreground">
        The skills match score never uses disability. Access needs are used only to show how well
        each job supports them, and are not shared with employers unless you consent when applying.
      </p>
    </section>
  );
}

/**
 * Collapsed "Prepare to apply" section. Replaces Why this match, Your
 * Application Readiness, Accessibility checklist, Before you apply and Before
 * you decide. Three short steps: skills gaps, questions to ask, checklist.
 */
export function PrepareToApply({
  profile,
  job,
  passport,
  onAsk,
}: {
  profile: Profile;
  job: Job;
  passport: Passport;
  onAsk: () => void;
}) {
  const [open, setOpen] = useState(false);
  const info: PrepareApplyInfo = prepareApplyInfo(profile, job, passport);
  const unknown = passport.entries.filter((entry) => entry.outcome === "unknown");

  return (
    <section
      aria-labelledby="prepare-heading"
      data-section="prepare"
      data-expanded={open ? "true" : "false"}
      className="border border-border bg-card px-5 py-5 shadow-[0_12px_30px_-18px_rgba(20,35,31,0.28)] sm:px-8 sm:py-6"
      style={{ borderRadius: 28 }}
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <span
            aria-hidden="true"
            className="flex size-11 shrink-0 items-center justify-center rounded-[14px] border border-brand/30 bg-brand-soft text-brand-ink"
          >
            <ListChecks className="size-5" strokeWidth={1.8} />
          </span>
          <div className="min-w-0">
            <h2
              id="prepare-heading"
              className="font-serif text-2xl font-semibold leading-tight text-foreground sm:text-[28px]"
            >
              Prepare to apply
            </h2>
            <div className="mt-2 flex flex-wrap gap-2">
              <span className="inline-flex items-center rounded-full bg-secondary px-3.5 py-1.5 text-sm font-semibold text-foreground">
                Skills: {info.skills.met} of {info.skills.total} required
              </span>
              <span className="inline-flex items-center rounded-full bg-secondary px-3.5 py-1.5 text-sm font-semibold text-foreground">
                {info.questions} question{info.questions === 1 ? "" : "s"} to ask
              </span>
              <span className="inline-flex items-center rounded-full bg-secondary px-3.5 py-1.5 text-sm font-semibold text-foreground">
                Checklist {info.checklist.done} of {info.checklist.total}
              </span>
            </div>
          </div>
        </div>
        <button
          type="button"
          aria-expanded={open}
          aria-controls="prepare-panel"
          aria-label={open ? "Hide prepare to apply" : "Show prepare to apply"}
          onClick={() => setOpen((value) => !value)}
          className="flex size-12 shrink-0 items-center justify-center rounded-full border border-border bg-card text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronDown
            aria-hidden="true"
            className={cn("size-[22px] transition-transform", open && "rotate-180")}
          />
        </button>
      </div>

      <div id="prepare-panel" hidden={!open} className="mt-6 space-y-6">
        <div>
          <h3 className="text-[13px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            1. Skills match
          </h3>
          <p className="mt-1.5 text-base text-foreground">
            {info.skills.met} of {info.skills.total} required skills on your profile.{" "}
            {info.skills.sentence}
          </p>
        </div>

        <div>
          <h3 className="text-[13px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            2. Questions to ask
          </h3>
          {unknown.length ? (
            <>
              <ul className="mt-1.5 list-disc space-y-1 pl-5 text-base text-foreground">
                {unknown.map((entry) => (
                  <li key={entry.key}>{ACCESS_FEATURES[entry.key]}</li>
                ))}
              </ul>
              <Button
                type="button"
                variant="outline"
                className="mt-3 min-h-[48px] rounded-full border-foreground px-5 text-[15px] font-semibold"
                data-ask-employer-open="prepare"
                onClick={onAsk}
              >
                <MessageCircleQuestion aria-hidden="true" className="size-[18px]" />
                Ask the employer
              </Button>
            </>
          ) : (
            <p className="mt-1.5 text-base text-foreground">
              No unknown access needs for this job right now.
            </p>
          )}
        </div>

        <div>
          <h3 className="text-[13px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            3. Final checklist
          </h3>
          <ul className="mt-2 space-y-1.5">
            {info.checklist.items.map((item) => (
              <li key={item.label} className="flex items-center gap-2.5 text-base text-foreground">
                {item.done ? (
                  <CheckCircle2 aria-hidden="true" className="size-[18px] shrink-0 text-success" />
                ) : (
                  <Circle
                    aria-hidden="true"
                    className="size-[18px] shrink-0 text-muted-foreground"
                  />
                )}
                <span>{item.label}</span>
                <span className="sr-only">{item.done ? " — done" : " — not done yet"}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
