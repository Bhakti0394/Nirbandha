import type { Job } from "@/lib/jobs-data";
import { buildPassport } from "@/lib/passport";
import { STATUS_VIEW } from "@/lib/passport-view";
import { cn } from "@/lib/utils";

/**
 * Shared access strip: the one summary of how a job fits the candidate's
 * needs. Used on job cards, the dashboard and the structured job view so the
 * numbers and words always match the Accessibility Passport on the job page.
 */
export function AccessStrip({
  job,
  needs,
  showBar = true,
  className,
}: {
  job: Job;
  needs: string[];
  showBar?: boolean;
  className?: string;
}) {
  const passport = buildPassport(needs, job);

  if (!passport.hasNeeds) {
    return (
      <p className={cn("text-base text-muted-foreground", className)}>
        Set your access needs to see what this role meets.
      </p>
    );
  }

  // Bar segments in the same order as the summary: confirmed, not met, unknown.
  const segments: ("met" | "not_met" | "unknown")[] = [
    ...Array<"met">(passport.met).fill("met"),
    ...Array<"not_met">(passport.notMet).fill("not_met"),
    ...Array<"unknown">(passport.unknown).fill("unknown"),
  ];

  return (
    <div className={cn("min-w-0 max-sm:flex max-sm:items-center max-sm:gap-[8px]", className)}>
      <p
        className="text-base font-semibold text-foreground max-sm:flex-1 max-sm:text-sm max-sm:leading-5"
        data-passport-summary="true"
      >
        {passport.summary}
      </p>
      {showBar ? (
        <div
          className="mt-1 flex gap-[4px] max-sm:mt-0 max-sm:w-12 max-sm:flex-none max-sm:shrink-0"
          aria-hidden="true"
          data-passport-bar="true"
        >
          {segments.map((outcome, index) => (
            <span
              key={`${outcome}-${index}`}
              className={cn("nb-fill h-[10px] flex-1 rounded-full", STATUS_VIEW[outcome].dotClass)}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}
