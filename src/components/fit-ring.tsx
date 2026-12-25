import type { Job } from "@/lib/jobs-data";
import { buildPassport } from "@/lib/passport";
import { cn } from "@/lib/utils";

/**
 * The fit ring. Every value comes from buildPassport, so the ring always
 * agrees with the Passport card and the verdict bar. The inner disc keeps the
 * number in foreground-on-card colours in every theme.
 */
export function FitRing({
  job,
  needs,
  size = 80,
  className,
}: {
  job: Job;
  needs: string[];
  size?: number;
  className?: string;
}) {
  const passport = buildPassport(needs, job);
  const met = passport.met;
  const total = passport.total;
  const percent = total > 0 ? Math.round((met / total) * 100) : 0;
  const inner = Math.round(size * 0.8);
  const big = size >= 110;

  return (
    <div
      data-fit-ring="true"
      data-fit-value={`${met}/${total}`}
      role="img"
      aria-label={`${met} of ${total} needs confirmed`}
      className={cn("relative shrink-0 rounded-full", className)}
      style={{
        width: size,
        height: size,
        background: `conic-gradient(var(--brand) 0 ${percent}%, var(--ring-track) 0)`,
      }}
    >
      <div
        aria-hidden="true"
        className="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center rounded-full bg-card text-center"
        style={{ width: inner, height: inner }}
      >
        <strong
          className={cn(
            "font-semibold leading-none text-foreground",
            big ? "text-[34px]" : "text-[21px]",
          )}
        >
          {met}/{total}
        </strong>
        <span className={cn("text-muted-foreground", big ? "mt-1 text-[11px]" : "text-[11px]")}>
          confirmed
        </span>
      </div>
    </div>
  );
}
