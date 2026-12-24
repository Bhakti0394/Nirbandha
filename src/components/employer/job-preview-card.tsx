import { Link } from "@tanstack/react-router";
import {
  CANONICAL_NEEDS,
  JOBS,
  type AccessStatement,
  type AccessFeature,
  type StatementState,
  type WorkMode,
} from "@/lib/jobs-data";
import { NEED_ICONS } from "@/lib/need-icons";
import { buildPassport, STATUS_LABELS } from "@/lib/passport";
import { companyInitials, monogramTint } from "@/lib/job-card-view";
import { formatShortDate } from "@/lib/loop";
import { StatusChip } from "@/components/passport-status";
import { cn } from "@/lib/utils";

export type PreviewStatement = {
  needKey: AccessFeature;
  state: StatementState;
  note: string;
};

/**
 * "How candidates will see it" preview from the Post a job page. It builds a
 * real Job and uses buildPassport, StatusChip, the monogram tile and the fit
 * ring, so the employer preview matches the candidate Job detail.
 */
export function JobPreviewCard({
  title,
  company,
  city,
  workMode,
  statements,
  contactEmail,
}: {
  title: string;
  company: string;
  city: string;
  workMode: WorkMode;
  statements: PreviewStatement[];
  contactEmail?: string | undefined;
}) {
  const now = new Date().toISOString();
  const accessStatements: AccessStatement[] = statements.map((item) => ({
    jobId: "preview",
    needKey: item.needKey,
    state: item.state,
    ...(item.note ? { note: item.note } : {}),
    statedBy: "preview",
    statedAt: now,
    origin: "employer_form",
  }));
  const previewJob = {
    ...JOBS[0]!,
    id: "preview",
    title: title || "Job title",
    company: company || "Your company",
    city: city || "City not set",
    workMode,
    access: [] as AccessFeature[],
    accessAnswers: [],
    accessStatements,
    sample: false,
    source: "employer" as const,
  };
  const passport = buildPassport(CANONICAL_NEEDS, previewJob);
  const statedCount = statements.filter((item) => item.state !== "not_sure").length;
  const total = CANONICAL_NEEDS.length;
  const fraction = total > 0 ? statedCount / total : 0;
  const circumference = 2 * Math.PI * 24;
  const rows = CANONICAL_NEEDS.slice(0, 6).map((key) => ({
    key,
    entry: passport.entries.find((entry) => entry.key === key)!,
  }));

  return (
    <aside
      aria-labelledby="preview-heading"
      data-job-preview="true"
      className="rounded-[24px] border-2 border-brand bg-card p-5 shadow-[0_18px_44px_-24px_rgba(15,118,110,0.45)]"
    >
      <p
        id="preview-heading"
        className="text-[11px] font-semibold uppercase tracking-[0.14em] text-brand-ink"
      >
        How candidates will see it
      </p>
      <div className="mt-4 flex items-start gap-3">
        <span
          aria-hidden="true"
          className={cn(
            "flex size-12 shrink-0 items-center justify-center rounded-xl font-serif text-lg font-semibold",
            monogramTint(company || "Your company"),
          )}
        >
          {companyInitials(company || "Your company")}
        </span>
        <div className="min-w-0">
          <p className="font-serif text-xl font-semibold leading-tight text-foreground">
            {title || "Job title"}
          </p>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {company || "Your company"} · {city || "City not set"} · {workMode}
          </p>
        </div>
      </div>

      <div className="mt-4 flex items-center gap-4 rounded-2xl border border-border bg-secondary/50 p-4">
        <div
          className="relative inline-flex size-[68px] shrink-0 items-center justify-center"
          data-fit-ring="true"
          data-fit-value={`${statedCount}/${total}`}
          role="img"
          aria-label={`${statedCount} of ${total} items stated`}
        >
          <svg viewBox="0 0 60 60" aria-hidden="true" className="size-full -rotate-90">
            <circle
              cx="30"
              cy="30"
              r="24"
              fill="none"
              strokeWidth="5"
              className="stroke-ring-track"
            />
            <circle
              cx="30"
              cy="30"
              r="24"
              fill="none"
              strokeWidth="5"
              strokeLinecap="round"
              className="stroke-brand"
              strokeDasharray={circumference}
              strokeDashoffset={circumference * (1 - fraction)}
            />
          </svg>
          <span
            aria-hidden="true"
            className="absolute inset-0 flex flex-col items-center justify-center leading-none"
          >
            <strong className="text-base font-bold text-foreground" data-stated-count="true">
              {statedCount}/{total}
            </strong>
            <span className="mt-0.5 text-[10px] text-muted-foreground">stated</span>
          </span>
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground">
            {statedCount} of {total} items stated.
          </p>
          <p className="mt-0.5 text-sm text-muted-foreground">Candidates can ask about the rest.</p>
        </div>
      </div>

      <ul className="mt-4" aria-label="Preview of stated needs">
        {rows.map(({ key, entry }) => {
          const NeedIcon = NEED_ICONS[key];
          return (
            <li
              key={key}
              data-preview-row={key}
              className="flex items-center gap-2.5 border-t border-border py-2.5 first:border-t-0"
            >
              <span
                aria-hidden="true"
                className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-border bg-secondary text-foreground"
              >
                <NeedIcon className="size-4" strokeWidth={1.8} />
              </span>
              <span className="min-w-0 flex-1 text-sm font-medium text-foreground">
                {entry.label}
              </span>
              <StatusChip
                outcome={entry.outcome}
                label={
                  entry.outcome === "unknown" ? "Not stated yet" : STATUS_LABELS[entry.outcome]
                }
                className="shrink-0 gap-1 px-2 py-0.5 text-xs"
              />
            </li>
          );
        })}
      </ul>

      <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
        Source shown to candidates: &ldquo;Employer statement, {formatShortDate(now)}&rdquo;.
      </p>
      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
        Nirbandha does not verify employer claims. Candidates can ask follow-up questions, and your
        answers become public.
      </p>
      {contactEmail ? (
        <p className="mt-2 text-xs text-muted-foreground">Access contact: {contactEmail}</p>
      ) : null}
      <Link
        to="/jobs"
        className="mt-3 inline-flex min-h-[48px] items-center text-sm font-semibold text-brand underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        See how jobs appear on the Jobs page
      </Link>
    </aside>
  );
}
